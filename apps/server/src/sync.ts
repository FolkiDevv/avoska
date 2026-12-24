import type { Database } from "bun:sqlite";
import { FamilyList, normalizeName, SCHEMA_VERSION } from "@avoska/domain";
import { Hocuspocus } from "@hocuspocus/server";
import type { ServerWebSocket, WebSocketHandler } from "bun";
import * as Y from "yjs";
import type { ActiveDevice, Families } from "./families";

type Client = ReturnType<Hocuspocus["handleConnection"]>;
export type Socket = {
  device: ActiveDevice;
  request: Request;
  client?: Client;
};
type Context = { device: string };

/** The type of a message that asks what is new, as the sync protocol of Yjs numbers it. */
const SYNC_QUESTION = 0;

/** Close codes the app understands. Codes from 4000 on are free for applications. */
const REVOKED = 4401;

/** Five years of a family take about 2 MB. More than this is a mistake or an attack. */
export const MAX_DOCUMENT = 32 * 1024 * 1024;
const MAX_MESSAGE = 8 * 1024 * 1024;
/** Measuring a big document holds up everybody, so a crowd of messages must not cause it often. */
export const MEASURE_PAUSE = 10_000;

/**
 * Keeps one Yjs document per family and passes the edits between its devices. The key of a device
 * is checked when the socket opens, and again for every message: access may end at any moment.
 */
export class Sync {
  readonly #db: Database;
  readonly #families: Families;
  readonly #server: Hocuspocus<Context>;
  readonly #sockets = new Map<string, Set<ServerWebSocket<Socket>>>();
  /** Sizes of open documents. Every edit adds to `bytes`, so it is never less than the real size. */
  readonly #sizes = new Map<string, { bytes: number; measuredAt: number }>();

  constructor(db: Database, families: Families) {
    this.#db = db;
    this.#families = families;
    this.#server = new Hocuspocus<Context>({
      quiet: true,
      debounce: 1000,
      maxDebounce: 5000,
      onAuthenticate: async ({ context, documentName }) => {
        const device = families.device(context.device);
        if (device?.state !== "active" || device.family !== documentName) throw new Error("denied");
      },
      beforeHandleMessage: async ({ context }) => {
        if (families.device(context.device)?.state !== "active") {
          throw Object.assign(new Error("revoked"), { code: REVOKED, reason: "revoked" });
        }
      },
      beforeSync: async ({ type, payload, document, documentName }) => {
        // A phone that asks what is new adds nothing.
        if (type === SYNC_QUESTION) return;
        const added = payload.byteLength;
        let size = this.#sizes.get(documentName) ?? { bytes: 0, measuredAt: 0 };
        // Damaged and repeated edits were counted too, though they change nothing.
        if (size.bytes + added > MAX_DOCUMENT && Date.now() - size.measuredAt >= MEASURE_PAUSE) {
          size = this.#measured(documentName, Y.encodeStateAsUpdate(document));
        }
        if (size.bytes + added > MAX_DOCUMENT) {
          throw new Error("The document of the family is too big");
        }
        size.bytes += added;
      },
      onLoadDocument: async ({ documentName }) => {
        const state = this.#load(documentName);
        this.#measured(documentName, state);
        return state ?? undefined;
      },
      onStoreDocument: async ({ document, documentName }) => {
        const state = Y.encodeStateAsUpdate(document);
        this.#measured(documentName, state);
        db.query(
          `INSERT INTO documents (family, state, updated_at) VALUES (?1, ?2, ?3)
           ON CONFLICT (family) DO UPDATE SET state = ?2, updated_at = ?3`,
        ).run(documentName, state, Date.now());
      },
    });
  }

  /** An old app could damage data of a newer form, so it has to update before it may sync. */
  static supports(version: string | null): boolean {
    return version === String(SCHEMA_VERSION);
  }

  readonly websocket: WebSocketHandler<Socket> = {
    data: {} as Socket,
    maxPayloadLength: MAX_MESSAGE,
    perMessageDeflate: true,
    idleTimeout: 60,
    open: (socket) => {
      const { device, request } = socket.data;
      const sockets = this.#sockets.get(device.id) ?? new Set();
      this.#sockets.set(device.id, sockets.add(socket));
      socket.data.client = this.#server.handleConnection(socket, request, { device: device.id });
    },
    message: (socket, message) => {
      if (typeof message === "string") socket.close(1003, "binary only");
      else socket.data.client?.handleMessage(new Uint8Array(message));
    },
    pong: (socket) => socket.data.client?.touch(),
    close: (socket, code, reason) => {
      const { device, client } = socket.data;
      client?.handleClose({ code, reason });
      const sockets = this.#sockets.get(device.id);
      sockets?.delete(socket);
      if (sockets?.size === 0) this.#sockets.delete(device.id);
      this.#families.touch(device);
    },
  };

  isOnline(device: string): boolean {
    return this.#sockets.has(device);
  }

  /** Breaks the connections of a device that has just lost access. */
  disconnect(device: string) {
    for (const socket of this.#sockets.get(device) ?? []) socket.close(REVOKED, "revoked");
  }

  /** Tells the devices of a family what to ask again: about the access and people, or photos. */
  announce(family: string, what: "session" | "photos" = "session") {
    this.#server.documents.get(family)?.broadcastStateless(what);
  }

  /** Photos that the products of a family use now. */
  usedPhotos(family: string): Set<string> {
    // A list watches its document, so it gets a copy that goes away with it.
    const copy = new Y.Doc();
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(this.#current(family)));
    return new FamilyList(copy).photos();
  }

  /** Names people gave themselves, by member. They live in the shared document. */
  names(family: string): Map<string, string> {
    const doc = this.#current(family);
    const names = new Map<string, string>();
    for (const [member, name] of doc.getMap("people").entries()) {
      if (typeof name === "string") names.set(member, name);
    }
    return names;
  }

  /**
   * Members with this name, however it is written. Any member can change the names in the list, so
   * the ones given while joining come first.
   */
  namesakes(family: string, name: string): string[] {
    const key = normalizeName(name);
    if (!key) return [];
    const joined = this.#families.joinedNames(family).map((other) => [other.member, other.name]);
    const found = [...joined, ...this.names(family)].filter(
      ([, other = ""]) => normalizeName(other) === key,
    );
    return [...new Set(found.map(([member = ""]) => member))];
  }

  /** Writes everything down before the server stops. */
  async stop() {
    for (const sockets of this.#sockets.values()) {
      for (const socket of sockets) socket.close(1012, "restart");
    }
    this.#server.flushPendingStores();
    await this.#server.destroy();
  }

  #measured(family: string, state: Uint8Array | null) {
    const size = { bytes: state?.byteLength ?? 0, measuredAt: Date.now() };
    this.#sizes.set(family, size);
    return size;
  }

  #load(family: string): Uint8Array | null {
    return (
      this.#db
        .query<{ state: Uint8Array }, [string]>("SELECT state FROM documents WHERE family = ?")
        .get(family)?.state ?? null
    );
  }

  /** The document as it is now, open or not. It is only for reading. */
  #current(family: string): Y.Doc {
    const open = this.#server.documents.get(family);
    if (open) return open;
    const doc = new Y.Doc();
    const state = this.#load(family);
    if (state) Y.applyUpdate(doc, state);
    return doc;
  }
}
