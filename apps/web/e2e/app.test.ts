// biome-ignore-all lint/style/noRestrictedImports: this code drives a browser from outside
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Browser, chromium, type Locator, type Page } from "playwright-core";
import { build, type Plugin } from "vite";

/** What only a browser can prove: the built app opens, works and loses nothing without a network. */

const ROOT = join(import.meta.dir, "../../..");
const PHOTO = join(ROOT, "apps/web/public/icon-512.png");
const PHONE = {
  viewport: { width: 412, height: 860 },
  hasTouch: true,
  isMobile: true,
  locale: "ru-RU",
  reducedMotion: "reduce",
} as const;

setDefaultTimeout(60_000);

let browser: Browser;
let web: string;
/** The same app built again later: only a mark in the page tells it from `web`. */
let newerWeb: string;

beforeAll(async () => {
  web = mkdtempSync(join(tmpdir(), "avoska-web-"));
  await buildApp(web);
  newerWeb = mkdtempSync(join(tmpdir(), "avoska-newer-web-"));
  await buildApp(newerWeb, [
    {
      name: "newer-version",
      transformIndexHtml: () => [{ tag: "meta", attrs: { name: "newer-version" } }],
    },
  ]);
  // GitHub's runners have Chrome. Elsewhere: bunx playwright-core install chromium
  browser = await chromium.launch(process.env["CI"] ? { channel: "chrome" } : {});
});

afterAll(async () => {
  await browser.close();
  rmSync(web, { recursive: true });
  rmSync(newerWeb, { recursive: true });
});

test("two phones work without a network and then agree", async () => {
  await using server = await startServer();
  const anna = await enter(server, await server.command("family", "create", "Дом"), "Аня");
  const misha = await enter(server, await inviteFrom(anna), "Миша", anna);

  await add(anna, "Соль", "Молоко 2 л");
  await cartBecomes(misha, "Молоко", "Соль");

  await anna.context().setOffline(true);
  await misha.context().setOffline(true);
  await add(anna, "Сахар", "Хлеб");
  await add(misha, "сахар 2 уп", "Чай");
  await buy(anna, "Молоко");
  await buy(misha, "Молоко");
  await anna.getByText("изменения отправятся").or(anna.getByText("изменений отправятся")).waitFor();

  // The phone restarts far from the network, and the server is gone too.
  await server.stop();
  await anna.reload();
  await cartBecomes(anna, "Сахар", "Соль", "Хлеб");

  await server.start();
  await anna.context().setOffline(false);
  await misha.context().setOffline(false);
  await cartBecomes(anna, "Сахар", "Соль", "Хлеб", "Чай");
  await cartBecomes(misha, "Сахар", "Соль", "Хлеб", "Чай");

  // The shelf is built in the background after the cart, so its tab opens in one frame.
  await anna
    .locator('[data-pane="shelf"] .card-open', { hasText: "Молоко" })
    .waitFor({ state: "attached" });
  // Both bought the same line, so it is one purchase.
  await anna.getByRole("button", { name: "Полка" }).tap();
  await anna.locator(".card-open", { hasText: "Молоко" }).tap();
  await anna.getByRole("heading", { name: "Покупки" }).waitFor();
  expect(await anna.getByRole("button", { name: /^Удалить покупку/ }).count()).toBe(1);
});

test("a shelf longer than its first piece shows every card once, in either order", async () => {
  await using server = await startServer();
  const anna = await enter(server, await server.command("family", "create", "Дом"), "Аня");
  // More than one piece of the shelf, from many departments.
  const products = [
    "Молоко",
    "Хлеб",
    "Яйца",
    "Сыр",
    "Кефир",
    "Творог",
    "Бананы",
    "Яблоки",
    "Лимон",
    "Картофель",
    "Морковь",
    "Лук",
    "Курица",
    "Фарш",
    "Рыба",
    "Рис",
    "Гречка",
    "Макароны",
    "Мука",
    "Сахар",
    "Соль",
    "Чай",
    "Кофе",
    "Печенье",
    "Сок",
    "Вода",
    "Мыло",
    "Шампунь",
    "Губки",
    "Салфетки",
  ];
  await add(anna, ...products);
  await cartBecomes(anna, ...products);
  for (const product of products) await buy(anna, product);
  await cartBecomes(anna);

  await anna.getByRole("button", { name: "Полка" }).tap();
  await shelfBecomes(anna, ...products);
  await anna.getByRole("button", { name: "Недавние" }).tap();
  await shelfBecomes(anna, ...products);
});

test("a photo taken without a network gets to the family, an excluded phone keeps nothing", async () => {
  await using server = await startServer();
  const anna = await enter(server, await server.command("family", "create", "Дом"), "Аня");
  const misha = await enter(server, await inviteFrom(anna), "Миша", anna);
  await add(anna, "Кофе");
  await cartBecomes(misha, "Кофе");

  await anna.context().setOffline(true);
  await anna.locator(".cart-row-open").tap();
  await anna.getByRole("button", { name: "Сменить картинку" }).tap();
  await anna.locator("input[type=file]").first().setInputFiles(PHOTO);
  await anna.getByRole("button", { name: "Открыть фото", exact: true }).waitFor();
  await anna.reload();
  await photoIsShown(anna);

  await anna.context().setOffline(false);
  await photoIsShown(misha);

  await anna.getByRole("button", { name: /^Семья/ }).tap();
  await anna.getByRole("button", { name: "Исключить: Миша" }).tap();
  await anna.getByRole("button", { name: "Исключить", exact: true }).tap();
  await misha.getByText("Это устройство отключили от семьи").waitFor();
  await misha.waitForFunction(async () => {
    const names = await caches.keys();
    return !names.some((name) => name.startsWith("avoska-photos"));
  });
});

test("a photo asked for before it reached the server shows up when it does", async () => {
  await using server = await startServer();
  const anna = await enter(server, await server.command("family", "create", "Дом"), "Аня");
  const misha = await enter(server, await inviteFrom(anna), "Миша", anna);
  await add(anna, "Кофе");
  await cartBecomes(misha, "Кофе");
  // A slow network: the answer that there is no photo yet comes after the photo itself.
  const late: Promise<void>[] = [];
  await misha.context().route(/\/api\/photos\/\w+\/small(\?|$)/, async (route) => {
    const response = await route.fetch();
    if (response.ok()) return route.fulfill({ response });
    const answer = Bun.sleep(2000).then(() => route.fulfill({ response }));
    late.push(answer);
    await answer;
  });
  // The list reaches the family before the photo does.
  await anna.context().route(/\/api\/photos\//, async (route) => {
    if (route.request().method() === "PUT") await Bun.sleep(1000);
    await route.continue();
  });

  await anna.context().setOffline(true);
  await anna.locator(".cart-row-open").tap();
  await anna.getByRole("button", { name: "Сменить картинку" }).tap();
  await anna.locator("input[type=file]").first().setInputFiles(PHOTO);
  await anna.getByRole("button", { name: "Открыть фото", exact: true }).waitFor();
  await anna.context().setOffline(false);
  await photoIsShown(misha);

  // The late answers do not hide it again.
  await Promise.all(late);
  await Bun.sleep(500);
  await photoIsShown(misha);
});

test("the first screen shows the photo it got ready ahead, without asking again", async () => {
  await using server = await startServer();
  const anna = await enter(server, await server.command("family", "create", "Дом"), "Аня");
  await add(anna, "Кофе");
  await anna.locator(".cart-row-open").tap();
  await anna.getByRole("button", { name: "Сменить картинку" }).tap();
  await anna.locator("input[type=file]").first().setInputFiles(PHOTO);
  // Sent and kept: no news about photos comes after this.
  await anna.waitForFunction(async () => {
    const kept = await (await caches.open("avoska-photos")).keys();
    return kept.some(({ url }) => url.endsWith("/small"));
  });

  // The app opens again in a new tab.
  const tab = await anna.context().newPage();
  const pictures: string[] = [];
  tab.on("request", (request) => {
    if (request.resourceType() === "image" && request.url().includes("/api/photos/")) {
      pictures.push(request.url());
    }
  });
  await tab.goto(anna.url());
  await photoIsShown(tab);
  expect(pictures).toHaveLength(1);
});

test("a cold start opens the app from its cache without waking the service worker up", async () => {
  await using server = await startServer();
  const anna = await enter(server, await server.command("family", "create", "Дом"), "Аня");
  // The worker is asleep, as after a while without the app, and there is no network.
  const devtools = await anna.context().newCDPSession(anna);
  await devtools.send("ServiceWorker.enable");
  await devtools.send("ServiceWorker.stopAllWorkers");
  await anna.context().setOffline(true);

  await anna.reload();
  await anna.getByText("Корзина пуста").waitFor();
  const sources = await anna.evaluate(() =>
    [
      ...performance.getEntriesByType("navigation"),
      ...performance.getEntriesByType("resource").filter(({ name }) => name.includes("/assets/")),
    ].map(
      (entry) =>
        (entry as PerformanceEntry & { workerMatchedSourceType?: string }).workerMatchedSourceType,
    ),
  );
  expect(new Set(sources)).toEqual(new Set(["cache"]));
});

// Both start from the first launch: its page is older than any service worker.

test("an app open since its first launch takes a new version when hidden, but not over a sheet", async () => {
  await using server = await startServer();
  const anna = await enter(server, await server.command("family", "create", "Дом"), "Аня");
  await server.stop();
  await server.start(newerWeb);

  // The app looks for a new version when the person comes back to it later.
  await anna.evaluate(() => {
    const later = Date.now() + 2 * 60 * 60_000;
    Date.now = () => later;
  });
  await setHidden(anna, true);
  await setHidden(anna, false);
  await anna.waitForFunction(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    return registration?.waiting?.state === "installed";
  });

  await anna.getByRole("button", { name: "Добавить в Корзину", exact: true }).tap();
  const field = anna.getByRole("textbox", { name: "Что купить" });
  await field.fill("Моло");
  await setHidden(anna, true);
  await Bun.sleep(500);
  expect(await field.inputValue()).toBe("Моло");
  expect(await newerVersion(anna).count()).toBe(0);

  await setHidden(anna, false);
  await anna.getByRole("button", { name: "Готово" }).tap();
  await allSheetsClosed(anna);
  await setHidden(anna, true);
  await newerVersion(anna).waitFor({ state: "attached" });
  await anna.getByText("Корзина пуста").waitFor();
});

test("an app open since its first launch updates at once when the server needs newer data", async () => {
  await using server = await startServer();
  const anna = await enter(server, await server.command("family", "create", "Дом"), "Аня");
  await server.stop();
  await server.start(newerWeb);
  await anna.context().route("**/api/session", async (route) => {
    const response = await route.fetch();
    const session = await response.json();
    await route.fulfill({ response, json: { ...session, version: session.version + 1 } });
  });

  // The app asks the server when the person comes back, and too early for its own check.
  await setHidden(anna, true);
  await setHidden(anna, false);
  await newerVersion(anna).waitFor({ state: "attached" });
  await anna.getByText("Корзина пуста").waitFor();
});

test("a tab left in another family does not leak its changes into this one", async () => {
  await using server = await startServer();
  const anna = await enter(server, await server.command("family", "create", "Дом"), "Аня");
  const boris = await enter(server, await server.command("family", "create", "Дача"), "Боря");

  // A tab that has just opened starts its changes anew, so they do not wait for earlier ones.
  await anna.reload();
  await anna.getByText("Корзина пуста").waitFor();
  // What a tab of the family "Дом" tells the other tabs of its device.
  await anna.evaluate(() => {
    const said: unknown[] = [];
    Object.assign(window, { said });
    new BroadcastChannel("avoska").onmessage = ({ data }) => said.push(data);
  });
  await add(anna, "Кофе");
  const said = await anna.evaluate(() =>
    JSON.stringify((window as unknown as { said: unknown[] }).said, (_, value) =>
      value instanceof Uint8Array ? { bytes: [...value] } : value,
    ),
  );
  expect(said).toContain("bytes");

  // The same words reach a tab that is already in "Дача".
  await boris.evaluate((said) => {
    const tabs = new BroadcastChannel("avoska");
    const messages = JSON.parse(said, (_, value) =>
      value?.bytes ? new Uint8Array(value.bytes) : value,
    );
    for (const message of messages) tabs.postMessage(message);
  }, said);
  await add(boris, "Чай");
  await cartBecomes(boris, "Чай");
  await boris.reload();
  await cartBecomes(boris, "Чай");
});

test("a newer link opens in the tab that still shows an old code", async () => {
  await using server = await startServer();
  const code = await server.command("family", "create", "Дом");
  const page = await (await browser.newContext(PHONE)).newPage();
  await page.goto(`${server.url}/#000000`);
  await page.getByRole("button", { name: "Войти" }).waitFor();
  await page.goto(`${server.url}/#${code}`);
  await page.getByRole("button", { name: "Войти" }).tap();
  await page.getByLabel("Имя").waitFor();
});

test("the shortcuts on the icon open adding and the shelf, in a new window and in an open one", async () => {
  await using server = await startServer();
  const anna = await enter(server, await server.command("family", "create", "Дом"), "Аня");
  const started = await anna.context().newPage();
  await started.goto(`${server.url}/#add`);
  await started.getByRole("textbox", { name: "Что купить" }).waitFor();
  expect(started.url()).toBe(`${server.url}/`);

  // An open app gets only the new part after "#", and the back gesture does not stop at it.
  const step = () => anna.evaluate(() => navigation.currentEntry?.index ?? -1);
  const before = await step();
  const follow = (shortcut: string) =>
    anna.evaluate((hash) => {
      location.hash = hash;
    }, shortcut);
  const forgotten = () =>
    anna.waitForFunction((index) => navigation.currentEntry?.index === index, before);
  await follow("shelf");
  await anna.getByRole("heading", { level: 1, name: "Полка" }).waitFor();
  await forgotten();
  expect(anna.url()).toBe(`${server.url}/`);
  await follow("add");
  await anna.getByRole("textbox", { name: "Что купить" }).waitFor();
  await forgotten();
  await follow("add");
  await forgotten();
  expect(await anna.locator("dialog").count()).toBe(1);
});

test("the screenshots of the install prompt are pictures that the app does not keep", async () => {
  await using server = await startServer();
  const anna = await enter(server, await server.command("family", "create", "Дом"), "Аня");
  const { screenshots, kept } = await anna.evaluate(async () => {
    const manifest: { screenshots: { src: string }[] } = await (
      await fetch("/manifest.webmanifest")
    ).json();
    const screenshots = await Promise.all(
      manifest.screenshots.map(async ({ src }) => (await fetch(src)).headers.get("content-type")),
    );
    const kept: string[] = [];
    for (const name of await caches.keys()) {
      for (const request of await (await caches.open(name)).keys()) {
        kept.push(new URL(request.url).pathname);
      }
    }
    return { screenshots, kept };
  });
  expect(screenshots.length).toBeGreaterThan(0);
  expect(new Set(screenshots)).toEqual(new Set(["image/jpeg"]));
  expect(kept).toContain("/manifest.webmanifest");
  expect(kept.filter((path) => path.startsWith("/screenshots/"))).toEqual([]);
});

test("every picture the manifest names comes in its type and size", async () => {
  await using server = await startServer();
  const context = await browser.newContext({ ...PHONE, serviceWorkers: "block" });
  const page = await context.newPage();
  await page.goto(server.url);
  const pictures = await page.evaluate(async () => {
    type Picture = { src: string; sizes: string; type: string };
    const manifest: {
      icons: Picture[];
      screenshots: Picture[];
      shortcuts: { icons: Picture[] }[];
    } = await (await fetch("/manifest.webmanifest")).json();
    const named = [
      ...manifest.icons,
      ...manifest.screenshots,
      ...manifest.shortcuts.flatMap(({ icons }) => icons),
    ];
    return Promise.all(
      named.map(async ({ src, sizes, type }) => {
        const response = await fetch(src);
        const { width, height } = await createImageBitmap(await response.blob());
        const served = `${response.headers.get("content-type")} ${width}x${height}`;
        return { src, declared: `${type} ${sizes}`, served };
      }),
    );
  });
  expect(pictures.filter(({ src }) => src.startsWith("/shortcut-")).length).toBeGreaterThan(0);
  for (const { src, declared, served } of pictures) {
    expect({ src, served }).toEqual({ src, served: declared });
  }
});

test("the app opens when its font cannot be loaded", async () => {
  await using server = await startServer();
  const context = await browser.newContext({ ...PHONE, serviceWorkers: "block" });
  await context.route(/\.woff2$/, (route) => route.abort());
  const page = await context.newPage();
  await page.goto(server.url);
  await page.getByRole("button", { name: "Войти" }).waitFor({ timeout: 5000 });
});

// What a person does

async function enter(server: Server, code: string, name: string, head?: Page): Promise<Page> {
  const context = await browser.newContext(PHONE);
  const page = await context.newPage();
  await page.goto(`${server.url}/#${code}`);
  await page.getByRole("button", { name: "Войти" }).tap();
  await page.getByLabel("Имя").fill(name);
  await page.getByRole("button", { name: "Готово" }).tap();
  if (head) {
    await head.getByRole("button", { name: "Впустить" }).tap();
    await head.locator(".round[aria-label=Закрыть]").last().tap();
    await allSheetsClosed(head);
  }
  await page.getByText("Корзина пуста").waitFor();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  return page;
}

async function inviteFrom(page: Page): Promise<string> {
  await page.getByRole("button", { name: /^Семья/ }).tap();
  await page.getByRole("button", { name: "Пригласить" }).tap();
  return (await page.locator("output").innerText()).replace(/\D/g, "");
}

async function add(page: Page, ...products: string[]) {
  await page.getByRole("button", { name: "Добавить в Корзину", exact: true }).tap();
  const field = page.getByRole("textbox", { name: "Что купить" });
  for (const product of products) {
    await field.fill(product);
    await field.press("Enter");
  }
  await page.getByRole("button", { name: "Готово" }).tap();
  await allSheetsClosed(page);
}

/** A headless page never hides by itself. */
const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate((hidden) => {
    Object.defineProperty(document, "hidden", { value: hidden, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);

const newerVersion = (page: Page) => page.locator("meta[name=newer-version]");

/** Sheets over each other close together, and for a moment several are still on their way out. */
const allSheetsClosed = (page: Page) =>
  page.locator("dialog").first().waitFor({ state: "detached" });

const buy = (page: Page, product: string) => page.getByLabel(`Куплено: ${product}`).tap();

const cartBecomes = (page: Page, ...products: string[]) =>
  namesBecome(page.locator('[data-pane="cart"] .cart-row:not([data-leaving]) .name'), products);

const shelfBecomes = (page: Page, ...products: string[]) =>
  namesBecome(page.locator('[data-pane="shelf"] .card .name'), products);

async function namesBecome(names: Locator, products: string[]) {
  const expected = products.sort().join();
  const deadline = Date.now() + 15_000;
  let found = "";
  while (Date.now() < deadline) {
    found = (await names.allTextContents()).sort().join();
    if (found === expected) return;
    await Bun.sleep(50);
  }
  expect(found).toBe(expected);
}

const photoIsShown = (page: Page) =>
  page.waitForFunction(() => {
    const photo = document.querySelector<HTMLImageElement>(".cart-row .photo");
    return photo?.complete && photo.naturalWidth > 0;
  });

// The real app and the real server with its commands

async function buildApp(outDir: string, plugins: Plugin[] = []) {
  const { NODE_ENV } = process.env;
  // A test build would have no service worker.
  process.env.NODE_ENV = "production";
  try {
    const root = join(ROOT, "apps/web");
    await build({ root, logLevel: "error", plugins, build: { outDir, emptyOutDir: true } });
  } finally {
    process.env.NODE_ENV = NODE_ENV ?? "test";
  }
}

type Server = Awaited<ReturnType<typeof startServer>>;

async function startServer() {
  const dir = mkdtempSync(join(tmpdir(), "avoska-e2e-"));
  const probe = Bun.serve({ port: 0, fetch: () => new Response() });
  const { port } = probe;
  await probe.stop();
  const url = `http://localhost:${port}`;
  const env = {
    ...process.env,
    PORT: String(port),
    DATA_DIR: dir,
    PUBLIC_URL: url,
  };
  const spawn = (dir: string) =>
    Bun.spawn(["bun", "apps/server/src/main.ts"], {
      cwd: ROOT,
      env: { ...env, WEB_DIR: dir },
      stdout: "ignore",
    });
  const answers = async () => {
    for (let i = 0; i < 100; i++) {
      const isUp = await fetch(`${url}/health`).then(
        ({ ok }) => ok,
        () => false,
      );
      if (isUp) return;
      await Bun.sleep(50);
    }
    throw new Error("The server did not start");
  };
  let process_ = spawn(web);
  const server = {
    url,
    start: (dir = web) => {
      process_ = spawn(dir);
      return answers();
    },
    stop: async () => {
      process_.kill();
      await process_.exited;
    },
    /** Runs a command of the admin and returns the code that it shows. */
    command: async (...args: string[]) => {
      const command = ["bun", "apps/server/src/cli.ts", ...args];
      const output = await new Response(Bun.spawn(command, { cwd: ROOT, env }).stdout).text();
      return output.match(/\d{3} \d{3}/)?.[0].replace(" ", "") ?? "";
    },
    [Symbol.asyncDispose]: async () => {
      for (const context of browser.contexts()) await context.close();
      await server.stop();
      rmSync(dir, { recursive: true, force: true });
    },
  };
  await answers();
  return server;
}
