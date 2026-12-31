import { FamilyList, MAX_PERSON, SCHEMA_VERSION, setPerson } from "@avoska/domain";
import * as Y from "yjs";
import { Unreachable } from "@/shared/api";
import {
  type ActiveSession,
  introduce,
  type Session,
  type SessionReply,
  sessionApi,
} from "../api/session";
import type { Link } from "./link";
import { Photos } from "./photos";
import { Storage } from "./storage";

/** Why the person sees the entrance again. */
export type Notice = "revoked" | "invite-over" | "unknown-device";

/** "lost" comes after a while: until then a phone without an answer is still "connecting". */
export type Connection = "connecting" | "synced" | "lost";

export type FamilyState = {
  /** Undefined until the phone has looked into its storage. */
  session: Session | undefined;
  /** Undefined until there is something to show: a copy on the phone or the first sync. */
  list: FamilyList | undefined;
  online: boolean;
  /** Tells about a new try at once, while `online` waits for its success. */
  connection: Connection;
  /** The last time when the list was surely the same as on the server. */
  syncedAt: number | undefined;
  /** Changes that the server has not got yet. */
  unsent: number;
  notice: Notice | undefined;
  /** The server works with a newer form of the data than this version of the app. */
  outdated: boolean;
  /** False when the phone has no room for changes. */
  stored: boolean;
};

/** A short break of the connection is not worth a message. */
const PATIENCE = 4000;
/** After this time in the background the connection is probably dead, though it does not know. */
const STALE = 20_000;
const POLL = 2000;
const MANY_UPDATES = 50;
const NOTHING = { updates: [], lastKey: 0, isOwn: true };
const OTHER_TAB = Symbol("another tab of the app");

/** A change that one tab of the device tells the others. */
type TabNews = { family: string; update: Uint8Array };

/** The family of this device: the shared list, its copy on the phone, the sync and the access. */
export class FamilyClient {
  state: FamilyState = {
    session: undefined,
    list: undefined,
    online: true,
    connection: "connecting",
    syncedAt: undefined,
    unsent: 0,
    notice: undefined,
    outdated: false,
    stored: true,
  };

  readonly photos = new Photos();

  readonly #listeners = new Set<() => void>();
  readonly #tabs = new BroadcastChannel("avoska");
  #storage: Storage | undefined;
  #copy: { family: string; list: FamilyList } | undefined;
  #link: Link | undefined;
  /** Differs for every try to connect, so a late one gives way to a newer one. */
  #attempt: symbol | undefined;
  /** Differs for every refresh, so a late answer gives way to a fresher one. */
  #question = 0;
  /** How many actions wait for their answers. */
  #acting = 0;
  #patience = 0;
  #poll = 0;
  #hiddenAt = Date.now();

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** Resolves when there is something to show. With a copy on the phone it needs no network. */
  async start() {
    try {
      this.#storage = await Storage.open();
      const { session, unsent, syncedAt } = await this.#storage.load();
      if (session?.state === "active") {
        const list = await this.#open(session.family.id);
        this.#set({ list, ...(list && { unsent, syncedAt }) });
        askToKeep();
        void this.#connect();
      }
      this.#set({ session });
    } catch (error) {
      console.error(error);
      this.#set({ stored: false });
    }
    this.#listen();
    this.photos.count().catch(console.error);
    const asked = this.refresh();
    if (this.state.session) return;
    await asked;
    if (!this.state.session) this.#set({ session: { state: "none" } });
  }

  /** Asks the server about the access and people. Without a network nothing changes. */
  async refresh() {
    // An action refreshes everything itself when it is over.
    if (this.#acting > 0) return;
    this.#question += 1;
    const mine = this.#question;
    try {
      const reply = await sessionApi.get();
      if (mine === this.#question) await this.#accept(reply);
    } catch (error) {
      if (!(error instanceof Unreachable)) throw error;
    }
  }

  // Joining

  join = (code: string) => this.#act(() => sessionApi.join(code));

  /** Returns false when it has to be clear first if this is the member with the same name. */
  async introduce(name: string, same?: boolean): Promise<boolean> {
    let isClear = true;
    await this.#act(async () => {
      const reply = await introduce(name, same);
      isClear = reply !== null;
      return reply;
    });
    return isClear;
  }

  // Managing

  /** With `own` the code is for one more device of the head. */
  invite = (own: boolean) => this.#act(() => sessionApi.invite(own));
  revokeDevice = (id: string) => this.#act(() => sessionApi.revokeDevice(id));
  revokeMember = (member: string) => this.#act(() => sessionApi.revokeMember(member));
  setHead = (member: string) => this.#act(() => sessionApi.setHead(member));

  async leave() {
    const { session } = this.state;
    if (session?.state !== "active") return;
    await this.revokeDevice(session.device);
    this.#set({ notice: undefined });
  }

  // Insides

  #set(change: Partial<FamilyState>) {
    this.state = { ...this.state, ...change };
    for (const listener of this.#listeners) listener();
  }

  /** What a person does always gets its answer: a refresh on the way does not replace it. */
  async #act(action: () => Promise<SessionReply | null>) {
    this.#question += 1;
    this.#acting += 1;
    try {
      const reply = await action();
      if (reply) await this.#accept(reply);
    } finally {
      this.#acting -= 1;
      void this.refresh();
    }
  }

  async #accept({ version, ...session }: SessionReply) {
    if (version !== SCHEMA_VERSION) this.#set({ outdated: true });
    if (session.state === "active") await this.#enter(session);
    else await this.#stayOutside(session);
    clearInterval(this.#poll);
    if (session.state === "entered") {
      this.#poll = window.setInterval(() => {
        if (!document.hidden) void this.refresh();
      }, POLL);
    }
  }

  async #enter(session: ActiveSession) {
    if (this.#copy?.family !== session.family.id) {
      // Another tab may have moved this device to another family.
      this.#unlink();
      const list = await this.#open(session.family.id);
      this.#set({ list, unsent: list ? this.state.unsent : 0, syncedAt: undefined });
    }
    if (this.state.session?.state !== "active") askToKeep();
    this.#set({ session, notice: undefined });
    if (!this.#attempt) void this.#connect();
    // Codes are short-lived, a start without a network must not show them.
    await this.#store((storage) => storage.saveSession({ ...session, requests: [], invite: null }));
  }

  async #stayOutside({ state }: Exclude<Session, ActiveSession>) {
    const before = this.state.session?.state;
    const hadList = this.#copy !== undefined;
    this.#unlink();
    this.#copy = undefined;
    // Only a clear answer erases the list. A server that forgot the device is no reason to.
    if (state === "revoked") {
      await Promise.all([this.#store((storage) => storage.erase()), this.photos.erase()]);
      this.#set({
        session: { state: "none" },
        list: undefined,
        unsent: 0,
        syncedAt: undefined,
        ...(hadList && { notice: "revoked" }),
      });
      return;
    }
    let { notice } = this.state;
    if (state !== "none") notice = undefined;
    else if (hadList) notice = "unknown-device";
    else if (before === "entered") notice = "invite-over";
    const session = { state } as const;
    this.#set({ session, list: undefined, notice });
    await this.#store((storage) => storage.saveSession(session));
  }

  /** Reads the list from the phone. Returns nothing when the phone does not have it yet. */
  async #open(family: string): Promise<FamilyList | undefined> {
    const doc = new Y.Doc();
    const { updates, lastKey, isOwn } = (await this.#storage?.updates(family)) ?? NOTHING;
    if (!isOwn) await this.photos.erase();
    doc.transact(() => {
      for (const update of updates) Y.applyUpdate(doc, update);
    });
    const list = new FamilyList(doc);
    this.#copy = { family, list };
    doc.on("update", (update: Uint8Array, origin: unknown) => this.#keep(family, update, origin));
    if (updates.length > MANY_UPDATES) {
      void this.#store((storage) => storage.compact(family, Y.encodeStateAsUpdate(doc), lastKey));
    }
    return updates.length > 0 ? list : undefined;
  }

  #keep(family: string, update: Uint8Array, origin: unknown) {
    if (origin === OTHER_TAB) return;
    const own = !this.#link?.isOrigin(origin);
    if (own) {
      this.#tabs.postMessage({ family, update } satisfies TabNews);
      this.#set({ unsent: this.state.unsent + 1 });
    } else if (this.#copy) {
      this.photos.exchange(this.#copy.list);
    }
    void this.#store((storage) => storage.append(family, update, this.state.unsent));
  }

  async #store(work: (storage: Storage) => Promise<void>) {
    try {
      if (this.#storage) await work(this.#storage);
    } catch (error) {
      console.error(error);
      this.#set({ stored: false });
    }
  }

  // The network

  async #connect() {
    this.#unlink();
    const copy = this.#copy;
    if (!copy) return;
    const attempt = Symbol("attempt");
    this.#attempt = attempt;
    this.#set({ connection: "connecting" });
    this.#expectLink();
    // The list opens first, the code for the network comes after it.
    const { link } = await import("./link");
    if (attempt !== this.#attempt) return;
    this.#link = link(copy.family, copy.list.doc, {
      onSynced: () => this.#synced(copy),
      onLost: () => {
        this.#expectLink();
        void this.refresh();
      },
      onSession: () => void this.refresh(),
      onPhotos: () => {
        this.photos.renew();
        this.photos.exchange(copy.list);
      },
    });
  }

  #unlink() {
    this.#outOfSync();
    this.#attempt = undefined;
    this.#stopWaiting();
    this.#link?.close();
    this.#link = undefined;
  }

  /** Tells about a break when it lasts. Every failed try to connect calls it again. */
  #expectLink() {
    this.#outOfSync();
    if (!navigator.onLine) this.#lose();
    else this.#patience ||= window.setTimeout(() => this.#lose(), PATIENCE);
  }

  #lose() {
    this.#outOfSync();
    this.#set({ online: false, connection: "lost" });
  }

  /**
   * From now on others may change the list without this phone. One that slept learns about it only
   * when it wakes up, so its list is as old as the sleep is long.
   */
  #outOfSync(slept = document.hidden) {
    if (this.state.connection !== "synced") return;
    this.#set({ connection: "connecting", ...(!slept && { syncedAt: Date.now() }) });
    this.#keepSyncedAt();
  }

  /** The system may close a hidden app without a word. */
  #hide() {
    this.#hiddenAt = Date.now();
    if (this.state.connection !== "synced") return;
    this.#set({ syncedAt: this.#hiddenAt });
    this.#keepSyncedAt();
  }

  #keepSyncedAt() {
    const { syncedAt, unsent } = this.state;
    const family = this.#copy?.family;
    if (!family || !syncedAt) return;
    void this.#store((storage) => storage.saveSynced(family, syncedAt, unsent));
  }

  #stopWaiting() {
    clearTimeout(this.#patience);
    this.#patience = 0;
  }

  #synced({ list }: { list: FamilyList }) {
    this.#stopWaiting();
    const isNews = this.state.unsent > 0 || this.state.connection !== "synced";
    this.#set({ online: true, connection: "synced", syncedAt: Date.now(), unsent: 0, list });
    if (isNews) this.#keepSyncedAt();
    this.photos.exchange(list);
    const { session } = this.state;
    if (session?.state !== "active" || list.person(session.member) !== undefined) return;
    const name = session.name.slice(0, MAX_PERSON) || `Участник ${list.people().size + 1}`;
    setPerson(list, session.member, name);
  }

  #listen() {
    this.#tabs.onmessage = ({ data }: MessageEvent<TabNews>) => {
      // A tab that still holds another family must not mix its changes into this one.
      const copy = this.#copy;
      if (copy?.family === data.family) Y.applyUpdate(copy.list.doc, data.update, OTHER_TAB);
    };
    window.addEventListener("offline", () => this.#lose());
    window.addEventListener("online", () => this.#return(true));
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        this.#hide();
        return;
      }
      const slept = Date.now() - this.#hiddenAt > STALE;
      if (slept) this.#outOfSync(true);
      this.#return(slept || !this.state.online);
    });
  }

  /** The person or the network is back, so the list has to be fresh at once. */
  #return(reconnect: boolean) {
    if (reconnect && this.#copy) void this.#connect();
    void this.refresh();
  }
}

/** Without this a phone short of room may erase the list, changes made offline included. */
function askToKeep() {
  navigator.storage?.persist?.().catch(() => {});
}
