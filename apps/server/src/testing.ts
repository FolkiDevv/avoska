import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FamilyList, SCHEMA_VERSION } from "@avoska/domain";
import { HocuspocusProvider } from "@hocuspocus/provider";
import * as Y from "yjs";
import { startServer } from "./server";

/** A real server on a free port, with a database and a page of its own. */
export function testServer() {
  const dir = mkdtempSync(join(tmpdir(), "avoska-"));
  const webDir = join(dir, "web");
  mkdirSync(webDir);
  writeFileSync(join(webDir, "index.html"), "<!doctype html><title>Авоська</title>");
  const config = { port: 0, dataDir: join(dir, "data"), webDir };
  let server = startServer(config);
  return {
    dataDir: config.dataDir,
    get url() {
      return server.url;
    },
    get families() {
      return server.families;
    },
    get sync() {
      return server.sync;
    },
    stop: () => server.stop(),
    /** Starts it again with the same data. */
    start: () => {
      server = startServer(config);
    },
    restart: async () => {
      await server.stop();
      server = startServer(config);
    },
    [Symbol.asyncDispose]: async () => {
      await server.stop();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
export type TestServer = ReturnType<typeof testServer>;

type Reply = { status: number; body: Record<string, unknown> };

/** A phone: it keeps its cookie and its copy of the list. */
export class Phone {
  readonly #server: TestServer;
  cookie = "";
  /** The form of the data that the server named in its last answer. */
  version: unknown;
  readonly list = new FamilyList(new Y.Doc());
  #provider: HocuspocusProvider | undefined;
  closeCode = 0;

  constructor(server: TestServer) {
    this.#server = server;
  }

  async call(method: string, path: string, body?: unknown, headers = {}): Promise<Reply> {
    const origin = this.#server.url.origin;
    const response = await fetch(new URL(path, origin), {
      method,
      headers: { origin, cookie: this.cookie, ...headers },
      ...(body !== undefined && { body: body instanceof Uint8Array ? body : JSON.stringify(body) }),
    });
    const [cookie] = response.headers.getSetCookie();
    if (cookie) this.cookie = cookie.split(";")[0] ?? "";
    const text = await response.text();
    const { version, ...reply } = text.startsWith("{") ? JSON.parse(text) : { text };
    this.version = version;
    return { status: response.status, body: reply };
  }

  session() {
    return this.call("GET", "/api/session").then(({ body }) => body);
  }

  /** Enters a family with a code from the admin. */
  async enter(family: string, name: string, same?: boolean): Promise<Reply> {
    const { code } = this.#server.families.invite("admin", family);
    await this.call("POST", "/api/join", { code });
    return this.call("POST", "/api/join/name", { name, same });
  }

  /** Connects and resolves when everything has been exchanged, or when the server refuses. */
  async connect(family: string): Promise<boolean> {
    const { cookie } = this;
    const { origin, host } = this.#server.url;
    class SocketWithCookie extends WebSocket {
      constructor(url: string) {
        // Bun lets a client set headers, a browser sends these by itself.
        super(url, { headers: { cookie, origin } } as unknown as string[]);
      }
    }
    const { promise, resolve } = Promise.withResolvers<boolean>();
    this.#provider = new HocuspocusProvider({
      url: `ws://${host}/api/sync?v=${SCHEMA_VERSION}`,
      name: family,
      document: this.list.doc,
      token: "cookie",
      WebSocketPolyfill: SocketWithCookie,
      maxAttempts: 1,
      onSynced: () => resolve(true),
      onAuthenticationFailed: () => resolve(false),
      onClose: ({ event }) => {
        this.closeCode = event.code;
        resolve(false);
      },
    });
    return promise;
  }

  get unsent(): boolean {
    return this.#provider?.hasUnsyncedChanges ?? false;
  }

  disconnect() {
    this.#provider?.destroy();
    this.#provider = undefined;
  }
}

export async function until(done: () => boolean) {
  for (let i = 0; i < 200; i++) {
    if (done()) return;
    await Bun.sleep(10);
  }
  throw new Error("It did not happen in two seconds");
}
