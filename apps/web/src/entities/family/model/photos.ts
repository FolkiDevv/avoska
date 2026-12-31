import type { FamilyList, PhotoSize } from "@avoska/domain";
import { Refused, request } from "@/shared/api";
import { compressPhoto } from "../lib/compress-photo";

/** The service worker answers from these caches and puts there what it has loaded. */
const KEPT = "avoska-photos";
/** Photos made here that the server has not got yet. Nothing removes them but a sent copy. */
const UNSENT = "avoska-photos-unsent";
const LIMIT = 50_000_000;
const AT_ONCE = 6;
const TRY_AGAIN = 30_000;

/**
 * Where a photo lies. A picture passes `Photos.revision`: a browser gives a new picture the answer to
 * a request for the same address that is still on its way, a late "not yet" included. The service
 * worker and the server look only at the path.
 */
export function photoUrl(id: string, size: PhotoSize, revision?: number): string {
  const path = `/api/photos/${id}/${size}`;
  return revision === undefined ? path : `${path}?${revision}`;
}

/** Photos of products. A small copy of each and big ones for the shop always lie on the phone. */
export class Photos {
  /** Grows when photos that were missing may have appeared, so pictures try to load again. */
  revision = 0;
  /** How many photos the server has not got yet. */
  unsent = 0;
  readonly #listeners = new Set<() => void>();
  readonly #stored = new Set<string>();
  #working: Promise<void> | undefined;
  #next: FamilyList | undefined;
  #timer = 0;
  #ending = new AbortController();

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** Keeps a photo on the phone and returns its id. The next exchange sends it to the family. */
  async add(file: Blob): Promise<string> {
    const copies = await compressPhoto(file);
    const id = crypto.randomUUID().replaceAll("-", "");
    const cache = await caches.open(UNSENT);
    await cache.put(photoUrl(id, "full"), answer(copies.full));
    await cache.put(photoUrl(id, "small"), answer(copies.small));
    await this.count();
    return id;
  }

  /** Others may have sent a photo that was not on the server a moment ago. */
  renew() {
    this.revision += 1;
    this.#tell();
  }

  /** Looks how many photos wait on the phone: those of the last start too. */
  async count() {
    // Opening a cache creates it, and an excluded phone keeps nothing.
    const keys = (await caches.has(UNSENT)) ? await (await caches.open(UNSENT)).keys() : [];
    // A photo is two copies: /api/photos/<id>/<size>.
    const unsent = new Set(keys.map(({ url }) => url.split("/").at(-2))).size;
    if (unsent === this.unsent) return;
    this.unsent = unsent;
    this.#tell();
  }

  /** Sends new photos, loads the ones that will be needed without a network, drops the old ones. */
  exchange(list: FamilyList) {
    this.#next = list;
    this.#working ??= this.#work().finally(() => {
      this.#working = undefined;
    });
  }

  async erase() {
    this.#next = undefined;
    clearTimeout(this.#timer);
    // An exchange that is not over yet must not touch the photos of the next family.
    this.#ending.abort();
    await this.#working;
    this.#ending = new AbortController();
    this.#stored.clear();
    await Promise.all([caches.delete(KEPT), caches.delete(UNSENT)]);
    await this.count();
  }

  #tell() {
    for (const listener of this.#listeners) listener();
  }

  async #work() {
    clearTimeout(this.#timer);
    while (this.#next) {
      const list = this.#next;
      this.#next = undefined;
      try {
        await this.#send();
        const needed = neededPhotos(list);
        if (await this.#load(needed)) await this.#trim(needed);
      } catch (error) {
        if (error instanceof Refused || this.#ending.signal.aborted) return;
        // Most likely the network is gone. The next edit or connection starts it earlier.
        this.#timer = window.setTimeout(() => this.exchange(list), TRY_AGAIN);
      }
    }
  }

  async #send() {
    const unsent = await caches.open(UNSENT);
    const kept = await caches.open(KEPT);
    for (const { url } of await unsent.keys()) {
      const { pathname } = new URL(url);
      const copy = await unsent.match(pathname);
      if (!copy) continue;
      const blob = await copy.blob();
      try {
        await request("PUT", pathname, blob, this.#ending.signal);
      } catch (error) {
        // The server will never take this one, so there is no reason to try again.
        if (!(error instanceof Refused) || error.reason === "no-access") throw error;
        console.error(error);
      }
      await kept.put(pathname, answer(blob));
      this.#stored.add(pathname);
      await unsent.delete(pathname);
      await this.count();
    }
  }

  /** Returns true when something new has been stored. */
  async #load(needed: ReadonlySet<string>): Promise<boolean> {
    const cache = await caches.open(KEPT);
    if (this.#stored.size === 0) {
      for (const { url } of await cache.keys()) this.#stored.add(new URL(url).pathname);
    }
    const missing = [...needed].filter((url) => !this.#stored.has(url));
    for (let i = 0; i < missing.length; i += AT_ONCE) {
      await Promise.all(missing.slice(i, i + AT_ONCE).map((url) => this.#loadOne(cache, url)));
    }
    return missing.length > 0;
  }

  async #loadOne(cache: Cache, url: string) {
    const response = await fetch(url, { signal: this.#ending.signal });
    // Its author may be still sending it. A message comes when it is ready.
    if (!isPhoto(response)) return;
    await cache.put(url, response);
    this.#stored.add(url);
  }

  /** The cache keeps the order of use: the service worker moves a viewed photo to the end. */
  async #trim(needed: ReadonlySet<string>) {
    const cache = await caches.open(KEPT);
    const photos = await Promise.all(
      (await cache.keys()).map(async (key) => {
        const response = await cache.match(key);
        const size = Number(response?.headers.get("content-length") ?? 0);
        return { url: new URL(key.url).pathname, size };
      }),
    );
    let total = photos.reduce((sum, { size }) => sum + size, 0);
    for (const { url, size } of photos) {
      if (total <= LIMIT) return;
      if (needed.has(url)) continue;
      await cache.delete(url);
      this.#stored.delete(url);
      total -= size;
    }
  }
}

function neededPhotos(list: FamilyList): Set<string> {
  const urls = new Set(Array.from(list.photos(), (id) => photoUrl(id, "small")));
  for (const { product } of [...list.cart(), ...list.suggestions(Date.now())]) {
    const { photo } = list.look(product);
    if (photo) urls.add(photoUrl(photo, "full"));
  }
  return urls;
}

/** A login page of a proxy is not a photo. */
function isPhoto(response: Response): boolean {
  const type = response.headers.get("content-type") ?? "";
  return response.ok && !response.redirected && type.startsWith("image/");
}

function answer(blob: Blob): Response {
  return new Response(blob, {
    headers: { "content-type": blob.type, "content-length": String(blob.size) },
  });
}
