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

const ANDROID =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/161.0.0.0 Mobile Safari/537.36";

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
  const misha = await enter(server, await inviteFrom(anna), "Миша");

  await add(anna, "Соль", "Молоко 2 л");
  await cartBecomes(misha, "Молоко", "Соль");

  await anna.context().setOffline(true);
  await misha.context().setOffline(true);
  await add(anna, "Сахар", "Хлеб");
  await add(misha, "сахар 2 уп", "Чай");
  await buy(anna, "Молоко");
  await buy(misha, "Молоко");
  await anna.getByText(/Нет связи · в очереди \d/).waitFor();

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
  const misha = await enter(server, await inviteFrom(anna), "Миша");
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

test("the line under the title tells how fresh the list is and what waits for the network", async () => {
  await using server = await startServer();
  const anna = await enter(server, await server.command("family", "create", "Дом"), "Аня");
  const status = (text: string | RegExp) => anna.locator(".sync", { hasText: text }).waitFor();
  const clock = /^Нет связи · список на \d\d:\d\d$/;
  await status("Всё обновлено");

  await server.stop();
  await status("Обновляю список…");
  await status(clock);
  // The time outlives a restart of the app.
  await anna.reload();
  await status(clock);

  await add(anna, "Кофе");
  await status("Нет связи · в очереди 1");
  await anna.locator(".cart-row-open").tap();
  await anna.getByRole("button", { name: "Сменить картинку" }).tap();
  await anna.locator("input[type=file]").first().setInputFiles(PHOTO);
  await anna.getByRole("button", { name: "Открыть фото", exact: true }).waitFor();
  await anna.locator(".round[aria-label=Закрыть]").last().tap();
  await allSheetsClosed(anna);
  await status("Нет связи · в очереди 3");
  await anna.reload();
  await status("Нет связи · в очереди 3");
  await anna.locator(".sync").tap();
  await anna.getByRole("heading", { name: "Сервер не отвечает" }).waitFor();
  await anna.getByText("2 изменения, 1\u00a0фото").waitFor();
  await anna.getByText(/^сегодня в \d\d:\d\d$/).waitFor();

  // The photo takes its time, and the status does not call the work done before it is.
  await anna.context().route(/\/api\/photos\//, async (route) => {
    if (route.request().method() === "PUT") await Bun.sleep(1000);
    await route.continue();
  });
  await server.start();
  await status("Отправляю фото…");
  await status("Всё обновлено");
  await anna.getByText("ничего").waitFor();
});

test("a photo asked for before it reached the server shows up when it does", async () => {
  await using server = await startServer();
  const anna = await enter(server, await server.command("family", "create", "Дом"), "Аня");
  const misha = await enter(server, await inviteFrom(anna), "Миша");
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
  await stayInBrowser(page);
  await page.getByRole("button", { name: "Войти" }).waitFor();
  await page.goto(`${server.url}/#${code}`);
  await page.getByRole("button", { name: "Войти" }).tap();
  await page.getByLabel("Имя").waitFor();
});

test("the copied link lets in another person and, from its own sheet, one more device of the head", async () => {
  await using server = await startServer();
  const anna = await enter(server, await server.command("family", "create", "Дом"), "Аня");
  await anna.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  for (const [sheet, name] of [
    ["Пригласить", "Миша"],
    ["Подключить своё устройство", null],
  ] as const) {
    await anna.getByRole("button", { name: /^Семья/ }).tap();
    await anna.getByRole("button", { name: sheet }).tap();
    await anna.getByRole("button", { name: "Скопировать ссылку" }).tap();
    await anna.getByRole("button", { name: "Скопировано" }).waitFor();
    const link = await anna.evaluate(() => navigator.clipboard.readText());
    const code = (await anna.locator("output").innerText()).replace(/\D/g, "");
    expect(link).toBe(`${server.url}/#${code}`);

    const other = await (await browser.newContext(PHONE)).newPage();
    await other.goto(link);
    await stayInBrowser(other);
    await other.getByRole("button", { name: "Войти" }).tap();
    if (name) {
      await other.getByLabel("Имя").fill(name);
      await other.getByRole("button", { name: "Готово" }).tap();
    }
    await other.getByText("Корзина пуста").waitFor();
    await anna.getByText(name ? `Готово, ${name} теперь в семье.` : "Готово, устройство").waitFor();
    await anna.locator(".round[aria-label=Закрыть]").last().tap();
    await allSheetsClosed(anna);
  }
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
  expect(kept.filter((path) => /^\/(screenshots|install)\//.test(path))).toEqual([]);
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

test("a browser tab installs the app with a button and shows the code to type there", async () => {
  await using server = await startServer();
  const page = await (await browser.newContext({ ...PHONE, userAgent: ANDROID })).newPage();
  await page.goto(`${server.url}/#123456`);
  await page.getByRole("heading", { name: "Как установить" }).waitFor();
  const button = page.getByRole("button", { name: "Установить", exact: true });
  expect(await button.count()).toBe(0);
  await picturesAreShown(page, 2);

  // What Chrome sends when the app can be installed. The first time the person says no.
  const offer = (outcome: string) =>
    page.evaluate((outcome) => {
      const prompt = async () => ({ outcome });
      window.dispatchEvent(Object.assign(new Event("beforeinstallprompt"), { prompt }));
    }, outcome);
  await offer("dismissed");
  await button.tap();
  await button.waitFor({ state: "detached" });
  await offer("accepted");
  await button.tap();
  await page.getByRole("heading", { name: "Готово" }).waitFor();
  await page.getByText("введите там код 123 456").waitFor();
  await page.reload();
  await page.getByRole("button", { name: "Войти" }).waitFor();
});

test("a browser that cannot install the app asks for the one that can", async () => {
  await using server = await startServer();
  const iPhone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15";
  const open = async (userAgent: string, prepare = () => {}) => {
    const page = await (await browser.newContext({ ...PHONE, userAgent })).newPage();
    await page.addInitScript(prepare);
    await page.goto(`${server.url}/#123456`);
    return page;
  };
  const titleOf = (page: Page) => page.getByRole("heading", { level: 1 }).innerText();

  const safari = await open(
    `${iPhone} (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1`,
  );
  expect(await titleOf(safari)).toBe("Установите Авоську");
  await picturesAreShown(safari, 5);

  const others = await Promise.all([
    open(`${iPhone} (KHTML, like Gecko) CriOS/161.0.8219.4 Mobile/15E148 Safari/604.1`),
    open(`${iPhone} (KHTML, like Gecko) Version/27.0 EdgiOS/161.0 Mobile/15E148 Safari/604.1`),
    // A page inside a messenger.
    open(`${iPhone} (KHTML, like Gecko) Mobile/15E148`),
    open(ANDROID.replace("; K)", "; K; wv)")),
    open("Mozilla/5.0 (Android 17; Mobile; rv:150.0) Gecko/150.0 Firefox/150.0", () => {
      Reflect.deleteProperty(window, "onbeforeinstallprompt");
    }),
  ]);
  expect(await Promise.all(others.map(titleOf))).toEqual([
    "Откройте Авоську в Safari",
    "Откройте Авоську в Safari",
    "Откройте Авоську в Safari",
    "Откройте Авоську в Chrome",
    "Откройте Авоську в Chrome",
  ]);

  // The link takes the code along.
  const [chrome] = others;
  if (!chrome) throw new Error("No page");
  await chrome.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await chrome.getByRole("button", { name: "Скопировать ссылку" }).tap();
  await chrome.getByRole("button", { name: "Ссылка скопирована" }).waitFor();
  expect(await chrome.evaluate(() => navigator.clipboard.readText())).toBe(`${server.url}/#123456`);
});

test("the offer to install stays away after a refusal and from the installed app", async () => {
  await using server = await startServer();
  const page = await (await browser.newContext(PHONE)).newPage();
  await page.goto(server.url);
  await stayInBrowser(page);
  await page.reload();
  await page.getByRole("button", { name: "Войти" }).waitFor();
  // There is a way back to it.
  await page.getByRole("button", { name: "Как установить приложение" }).tap();
  await page.getByRole("heading", { name: "Установите Авоську" }).waitFor();

  const installed = await (await browser.newContext(PHONE)).newPage();
  // Headless Chromium has no windows of installed apps.
  await installed.addInitScript(() => {
    const ask = window.matchMedia.bind(window);
    window.matchMedia = (query) =>
      ask(query === "(display-mode: browser)" ? "(display-mode: standalone)" : query);
  });
  await installed.goto(server.url);
  await installed.getByRole("button", { name: "Войти" }).waitFor();
  expect(await installed.getByRole("button", { name: /установить/i }).count()).toBe(0);
});

test("the app opens when its font cannot be loaded", async () => {
  await using server = await startServer();
  const context = await browser.newContext({ ...PHONE, serviceWorkers: "block" });
  await context.route(/\.woff2$/, (route) => route.abort());
  const page = await context.newPage();
  await page.goto(server.url);
  await page.getByRole("button", { name: "Продолжить в браузере" }).waitFor({ timeout: 5000 });
});

// What a person does

async function enter(server: Server, code: string, name: string): Promise<Page> {
  const context = await browser.newContext(PHONE);
  const page = await context.newPage();
  await page.goto(`${server.url}/#${code}`);
  await stayInBrowser(page);
  await page.getByRole("button", { name: "Войти" }).tap();
  await page.getByLabel("Имя").fill(name);
  await page.getByRole("button", { name: "Готово" }).tap();
  await page.getByText("Корзина пуста").waitFor();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  return page;
}

const stayInBrowser = (page: Page) =>
  page.getByRole("button", { name: "Продолжить в браузере" }).tap();

async function inviteFrom(page: Page): Promise<string> {
  await page.getByRole("button", { name: /^Семья/ }).tap();
  await page.getByRole("button", { name: "Пригласить" }).tap();
  const code = (await page.locator("output").innerText()).replace(/\D/g, "");
  await page.locator(".round[aria-label=Закрыть]").last().tap();
  await allSheetsClosed(page);
  return code;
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

/** The pictures of the steps are here, in the sizes that the page leaves for them. */
async function picturesAreShown(page: Page, count: number) {
  await page.waitForFunction((count) => {
    const pictures = [...document.querySelectorAll<HTMLImageElement>("li img")];
    const areRight = pictures.every(
      ({ naturalWidth, naturalHeight, attributes }) =>
        naturalWidth === Number(attributes.getNamedItem("width")?.value) &&
        naturalHeight === Number(attributes.getNamedItem("height")?.value),
    );
    return pictures.length === count && areRight;
  }, count);
}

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
