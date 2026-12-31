import type { Session } from "../api/session";

/** Changes of the list lie one by one, and a start of the app joins them when there are many. */
const UPDATES = "updates";
/** Single values: the session, the family of the changes, how many were not sent, the last sync. */
const VALUES = "values";

type Update = Uint8Array<ArrayBuffer>;
type Saved = { session: Session | undefined; unsent: number; syncedAt: number | undefined };
type Loaded = { updates: Update[]; lastKey: number; isOwn: boolean };
type Stores = { updates: IDBObjectStore; values: IDBObjectStore };

/** The copy of the list on this phone. It has to survive a restart without a network. */
export class Storage {
  readonly #db: IDBDatabase;

  private constructor(db: IDBDatabase) {
    this.#db = db;
  }

  static async open(): Promise<Storage> {
    const opening = indexedDB.open("avoska", 1);
    opening.onupgradeneeded = () => {
      opening.result.createObjectStore(UPDATES, { autoIncrement: true });
      opening.result.createObjectStore(VALUES);
    };
    const db = await done(opening);
    // Another tab may bring a newer version of the app.
    db.onversionchange = () => db.close();
    return new Storage(db);
  }

  async load(): Promise<Saved> {
    const values = this.#db.transaction(VALUES).objectStore(VALUES);
    const [session, unsent, syncedAt] = await Promise.all([
      done(values.get("session")),
      done(values.get("unsent")),
      done(values.get("syncedAt")),
    ]);
    return { session, unsent: unsent ?? 0, syncedAt };
  }

  /** Changes of this family. What is left of another family goes away. */
  async updates(family: string): Promise<Loaded> {
    const { stores, finished } = this.#write();
    const [owner, updates, keys] = await Promise.all([
      done<string | undefined>(stores.values.get("family")),
      done<Update[]>(stores.updates.getAll()),
      done<IDBValidKey[]>(stores.updates.getAllKeys()),
    ]);
    const isOwn = owner === family;
    if (!isOwn) {
      stores.updates.clear();
      stores.values.put(family, "family");
      stores.values.put(0, "unsent");
      stores.values.delete("syncedAt");
    }
    await finished;
    return isOwn
      ? { updates, lastKey: Number(keys.at(-1) ?? 0), isOwn }
      : { updates: [], lastKey: 0, isOwn };
  }

  /** Another tab may have moved the device to another family: then the change is not kept. */
  async append(family: string, update: Uint8Array, unsent: number) {
    await this.#ofFamily(family, (stores) => {
      stores.updates.add(update);
      stores.values.put(unsent, "unsent");
    });
  }

  /** Replaces the changes up to `lastKey` with one. Another tab may have added more after them. */
  async compact(family: string, state: Uint8Array, lastKey: number) {
    await this.#ofFamily(family, (stores) => {
      stores.updates.delete(IDBKeyRange.upperBound(lastKey));
      stores.updates.add(state);
    });
  }

  async saveSession(session: Session) {
    const { stores, finished } = this.#write();
    stores.values.put(session, "session");
    await finished;
  }

  /** The list was the same as on the server at this time, but for the changes that are not sent. */
  async saveSynced(family: string, syncedAt: number, unsent: number) {
    await this.#ofFamily(family, (stores) => {
      stores.values.put(syncedAt, "syncedAt");
      stores.values.put(unsent, "unsent");
    });
  }

  async erase() {
    const { stores, finished } = this.#write();
    stores.updates.clear();
    stores.values.clear();
    await finished;
  }

  /** Writes only while the stored changes belong to `family`, checked in the same transaction. */
  async #ofFamily(family: string, work: (stores: Stores) => void) {
    const { stores, finished } = this.#write();
    if ((await done(stores.values.get("family"))) === family) work(stores);
    await finished;
  }

  #write() {
    // "strict" waits for the disk: an edit has to outlive a phone that switches off.
    const transaction = this.#db.transaction([UPDATES, VALUES], "readwrite", {
      durability: "strict",
    });
    const finished = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
    });
    const stores: Stores = {
      updates: transaction.objectStore(UPDATES),
      values: transaction.objectStore(VALUES),
    };
    return { stores, finished };
  }
}

function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
