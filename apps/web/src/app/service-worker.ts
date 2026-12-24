/// <reference lib="webworker" />

declare const self: ServiceWorkerGlobalScope;
/** The build puts here the address and the checksum of every file of the app. */
declare const __PRECACHE__: Record<string, string>;

const FILES = __PRECACHE__;
const PREFIX = "avoska-app-";
/** Photos outlive versions of the app. The page fills and cleans this cache too, see `Photos`. */
const PHOTOS = "avoska-photos";

/** The app opens from this cache, with or without a network. Every version has a cache of its own. */
const cacheName = digest(JSON.stringify(FILES)).then((hash) => PREFIX + hash);

self.addEventListener("install", (event) => {
  event.waitUntil(Promise.all([route(event), install()]));
});

type RouterRule = {
  condition: { requestMode?: RequestMode; urlPattern: URLPatternInit };
  source: { cacheName: string };
};
type Router = { addRoutes?: (rules: RouterRule[]) => Promise<void> };

/**
 * A browser that knows static routes (Chrome 123 and later) opens the page and the files of the app
 * straight from the cache of this version, without waking the worker up first: on a phone that is a
 * good part of a cold start. The fetch handler below answers the same requests the same way.
 */
async function route(event: ExtendableEvent) {
  if (routesCrashBrowser()) return;
  const own = (pathname: string): URLPatternInit => ({
    pathname,
    search: "",
    baseURL: self.location.origin,
  });
  try {
    const source = { cacheName: await cacheName };
    await (event as ExtendableEvent & Router).addRoutes?.([
      { condition: { requestMode: "navigate", urlPattern: own("/") }, source },
      { condition: { urlPattern: own("/assets/*") }, source },
    ]);
  } catch (error) {
    // The fetch handler answers then, as in other browsers.
    console.error(error);
  }
}

type Brands = {
  userAgentData?: { platform: string; brands: { brand: string; version: string }[] };
};

/**
 * Chrome for Android 145 crashes as a whole when the app opens from its icon on the home screen and
 * the page comes by a static route, on every start; Chrome 159 opens it. The versions between were
 * not tried, so an older Chromium on Android keeps only the fetch handler.
 */
function routesCrashBrowser(): boolean {
  const agent = (self.navigator as WorkerNavigator & Brands).userAgentData;
  if (agent?.platform !== "Android") return false;
  const chromium = agent.brands.find(({ brand }) => brand === "Chromium");
  return chromium !== undefined && Number(chromium.version) < 159;
}

self.addEventListener("activate", (event) => {
  event.waitUntil(activate());
});

// A new version waits until the page finds a moment when nobody looks at the app.
self.addEventListener("message", ({ data }) => {
  if (data === "activate") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== "GET" || origin !== self.location.origin) return;
  if (pathname.startsWith("/api/photos/")) event.respondWith(photo(event));
  const file = request.mode === "navigate" && !pathname.startsWith("/api/") ? "/" : pathname;
  if (file in FILES) event.respondWith(fromCache(file, request));
});

async function install() {
  const cache = await caches.open(await cacheName);
  const entries = Object.entries(FILES);
  await Promise.all(
    entries.map(async ([path, integrity]) => {
      // Names in /assets/ contain a hash, so a file with the same name is the same file.
      const known = path.startsWith("/assets/") ? await caches.match(path) : undefined;
      // The checksum rejects a login page of a proxy and files of a version that has just arrived.
      const response = known ?? (await fetch(path, { integrity, cache: "no-cache" }));
      if (!response.ok) throw new Error(`${path}: ${response.status}`);
      await cache.put(path, response);
    }),
  );
}

async function activate() {
  const current = await cacheName;
  const names = await caches.keys();
  const old = names.filter((name) => name.startsWith(PREFIX) && name !== current);
  await Promise.all(old.map((name) => caches.delete(name)));
  await self.clients.claim();
}

async function fromCache(file: string, request: Request): Promise<Response> {
  const cache = await caches.open(await cacheName);
  return (await cache.match(file)) ?? fetch(request);
}

async function photo(event: FetchEvent): Promise<Response> {
  const { request } = event;
  const { pathname } = new URL(request.url);
  const known = await caches.match(pathname);
  if (known) {
    // The oldest photos leave first when there are too many, so a viewed one moves to the end.
    if (pathname.endsWith("/full")) event.waitUntil(touch(pathname));
    return known;
  }
  const response = await fetch(request);
  const type = response.headers.get("content-type") ?? "";
  if (response.ok && !response.redirected && type.startsWith("image/")) {
    const copy = response.clone();
    event.waitUntil(caches.open(PHOTOS).then((cache) => cache.put(pathname, copy)));
  }
  return response;
}

async function touch(pathname: string) {
  const cache = await caches.open(PHOTOS);
  const copy = await cache.match(pathname);
  if (copy) await cache.put(pathname, copy);
}

async function digest(text: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash).slice(0, 8), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
