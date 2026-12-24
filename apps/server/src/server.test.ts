import { afterEach, describe, expect, setSystemTime, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { addDraft, buy, interpret, SCHEMA_VERSION, setPerson } from "@avoska/domain";
import { INVITE_LIFETIME, JOIN_LIFETIME, MAX_WRONG_CODES } from "./families";
import { MAX_DOCUMENT, MEASURE_PAUSE } from "./sync";
import { Phone, type TestServer, testServer, until } from "./testing";

afterEach(() => {
  setSystemTime();
});

const later = (ms: number) => setSystemTime(new Date(Date.now() + ms));

/** A family with a head who has just entered with the code of the admin. */
async function familyWithHead(server: TestServer) {
  const family = server.families.create("Дом").id;
  const anya = new Phone(server);
  const { body } = await anya.enter(family, "Аня");
  setPerson(anya.list, String(body["member"]), "Аня");
  await anya.connect(family);
  await until(() => !anya.unsent);
  return { family, anya };
}

/** The usual way in: a code from the head and a name. */
async function joinByHead(server: TestServer, head: Phone, name: string) {
  const code = await codeOf(head);
  const phone = new Phone(server);
  await phone.call("POST", "/api/join", { code });
  await phone.call("POST", "/api/join/name", { name });
  return phone;
}

async function codeOf(head: Phone, path = "/api/invite"): Promise<string> {
  const { body } = await head.call("POST", path);
  return (body["invite"] as { code: string }).code;
}

function add(phone: Phone, text: string) {
  const draft = interpret(phone.list, text);
  if (draft) addDraft(phone.list, draft, { member: "x", now: Date.now() });
}

const cart = (phone: Phone) =>
  phone.list.cart().map(({ product }) => phone.list.name(product).name);

test("serves the app, the health check and nothing else", async () => {
  await using server = testServer();
  const page = await fetch(server.url);
  expect(await page.text()).toContain("Авоська");
  expect(page.headers.get("content-security-policy")).toContain("default-src 'self'");
  const etag = page.headers.get("etag") ?? "";
  const again = await fetch(server.url, { headers: { "if-none-match": etag } });
  expect(again.status).toBe(304);
  expect((await fetch(new URL("/health", server.url))).status).toBe(200);
  for (const path of [
    "/../data/avoska.sqlite",
    "/data/avoska.sqlite",
    "/..%2f..%2fpackage.json",
    "/api/families",
  ]) {
    expect((await fetch(new URL(path, server.url))).status).toBe(404);
  }
});

describe("joining", () => {
  test("a code from the head lets in after a name, and tells the new phone nothing before", async () => {
    await using server = testServer();
    const { family, anya } = await familyWithHead(server);
    const code = await codeOf(anya);
    const misha = new Phone(server);
    expect((await misha.call("POST", "/api/join", { code })).body).toEqual({ state: "entered" });
    expect(await misha.connect(family)).toBe(false);
    expect(misha.list.people().size).toBe(0);
    expect((await anya.session())["requests"]).toEqual([{ id: expect.any(String), name: null }]);

    const { body } = await misha.call("POST", "/api/join/name", { name: " Миша " });
    expect(body).toMatchObject({ state: "active", name: "Миша", requests: [], invite: null });
    expect((await anya.session())["requests"]).toEqual([]);
    expect(await misha.connect(family)).toBe(true);
    expect([...misha.list.people().values()]).toEqual(["Аня"]);
  });

  test("a code for others lets in as a known member, but never as the head", async () => {
    await using server = testServer();
    const { family, anya } = await familyWithHead(server);
    const misha = await joinByHead(server, anya, "Миша");
    const { member: mishaId } = await misha.session();
    const laptop = await joinByHead(server, anya, "миша");
    expect(await laptop.session()).toEqual({ state: "entered" });
    const known = await laptop.call("POST", "/api/join/name", { name: "миша", same: true });
    expect(known.body).toMatchObject({ state: "active", member: mishaId });

    const { member: anyaId } = await anya.session();
    const guest = await joinByHead(server, anya, "Аня");
    const asHead = await guest.call("POST", "/api/join/name", { name: "Аня", same: true });
    expect(asHead).toEqual({ status: 403, body: { error: "head-name" } });
    expect(await guest.session()).toEqual({ state: "entered" });
    const other = await guest.call("POST", "/api/join/name", { name: "Аня", same: false });
    expect(other.body["member"]).not.toBe(anyaId);
    expect(server.families.get(family).head).toBe(String(anyaId));
  });

  test("the head adds an own device with a code for it", async () => {
    await using server = testServer();
    const { family, anya } = await familyWithHead(server);
    const { member } = await anya.session();
    const code = await codeOf(anya, "/api/invite/own");
    expect((await anya.session())["invite"]).toMatchObject({ code, own: true });
    const tablet = new Phone(server);
    const { body } = await tablet.call("POST", "/api/join", { code });
    expect(body).toMatchObject({ state: "active", member, name: "Аня" });
    expect(await tablet.connect(family)).toBe(true);
    expect((await tablet.call("POST", "/api/invite")).status).toBe(200);
  });

  test("a code works once, for ten minutes, and only the last one", async () => {
    await using server = testServer();
    const { anya } = await familyWithHead(server);
    const enter = (code: string) => new Phone(server).call("POST", "/api/join", { code });
    const first = await codeOf(anya);
    const second = await codeOf(anya);
    expect((await enter(first)).body).toEqual({ error: "wrong-code" });
    expect((await enter(second)).status).toBe(200);
    expect((await enter(second)).status).toBe(400);
    const third = await codeOf(anya);
    later(INVITE_LIFETIME);
    expect((await enter(third)).status).toBe(400);
  });

  test("guessing stops for everybody and starts again later", async () => {
    await using server = testServer();
    const { anya } = await familyWithHead(server);
    const phone = new Phone(server);
    const code = await codeOf(anya);
    const wrong = code === "000000" ? "000001" : "000000";
    for (let i = 0; i < MAX_WRONG_CODES; i++) {
      expect((await phone.call("POST", "/api/join", { code: wrong })).status).toBe(400);
    }
    const blocked = await new Phone(server).call("POST", "/api/join", { code });
    expect(blocked).toEqual({ status: 429, body: { error: "too-many-tries" } });
    later(INVITE_LIFETIME);
    const next = await codeOf(anya);
    expect((await phone.call("POST", "/api/join", { code: next })).status).toBe(200);
  });

  test("a spent code is not a pass for later", async () => {
    await using server = testServer();
    const family = server.families.create("Дом").id;
    const phone = new Phone(server);
    await phone.call("POST", "/api/join", { code: server.families.invite("admin", family).code });
    server.families.invite("admin", family);
    expect((await phone.call("POST", "/api/join/name", { name: "Ева" })).status).toBe(401);

    // The head, too, gives a new code when somebody else has entered the previous one.
    const anya = new Phone(server);
    await anya.enter(family, "Аня");
    await phone.call("POST", "/api/join", { code: await codeOf(anya) });
    await codeOf(anya);
    expect((await phone.call("POST", "/api/join/name", { name: "Ева" })).status).toBe(401);

    await phone.call("POST", "/api/join", { code: server.families.invite("admin", family).code });
    later(JOIN_LIFETIME);
    expect((await phone.call("POST", "/api/join/name", { name: "Ева" })).status).toBe(401);
    expect(await phone.session()).toEqual({ state: "none" });
  });

  test("the first person becomes the head, a known name asks who it is", async () => {
    await using server = testServer();
    const { family, anya } = await familyWithHead(server);
    const { family: info, member } = (await anya.session()) as Record<string, unknown>;
    expect(info).toMatchObject({ name: "Дом", head: member });

    const tablet = new Phone(server);
    expect((await tablet.enter(family, "аня")).body).toEqual({ state: "namesake" });
    const same = await tablet.call("POST", "/api/join/name", { name: "аня", same: true });
    expect(same.body).toMatchObject({ state: "active", member });
    const other = new Phone(server);
    expect((await other.enter(family, "Аня", false)).body["member"]).not.toBe(member);
  });
});

describe("rights", () => {
  test("only the head invites, excludes and hands the role over", async () => {
    await using server = testServer();
    const { anya } = await familyWithHead(server);
    const misha = await joinByHead(server, anya, "Миша");
    const { member: anyaId, device } = await anya.session();
    const { member: mishaId } = await misha.session();
    for (const [method, path, body] of [
      ["POST", "/api/invite", {}],
      ["POST", "/api/invite/own", {}],
      ["DELETE", `/api/members/${anyaId}`, undefined],
      ["DELETE", `/api/devices/${device}`, undefined],
      ["POST", "/api/head", { member: mishaId }],
    ] as const) {
      const reply = await misha.call(method, path, body);
      expect(reply).toEqual({ status: 403, body: { error: "head-only" } });
    }
  });

  test("a stranger does not reach another family", async () => {
    await using server = testServer();
    const { family, anya } = await familyWithHead(server);
    const other = server.families.create("Дача").id;
    const eva = new Phone(server);
    await eva.enter(other, "Ева");
    const { device, member } = await anya.session();
    expect(await eva.connect(family)).toBe(false);
    expect((await eva.call("DELETE", `/api/devices/${device}`)).status).toBe(404);
    expect((await eva.call("DELETE", `/api/members/${member}`)).status).toBe(404);
    expect((await eva.call("POST", "/api/head", { member })).status).toBe(404);
  });

  test("a device that is turned off while it asks for something gets nothing", async () => {
    await using server = testServer();
    const { family, anya } = await familyWithHead(server);
    const stolen = new Phone(server);
    await stolen.enter(family, "Аня", true);
    const misha = await joinByHead(server, anya, "Миша");
    const { member } = await misha.session();
    const body = JSON.stringify({ member });
    // The request comes in two parts, and the head turns the device off between them.
    const answer = Promise.withResolvers<string>();
    const { hostname, port, host, origin } = server.url;
    const socket = await Bun.connect({
      hostname,
      port: Number(port),
      socket: { data: (_, data) => answer.resolve(String(data)) },
    });
    socket.write(
      `POST /api/head HTTP/1.1\r\nHost: ${host}\r\nOrigin: ${origin}\r\n` +
        `Cookie: ${stolen.cookie}\r\nContent-Length: ${body.length}\r\n\r\n${body.slice(0, 5)}`,
    );
    await Bun.sleep(50);
    const { device } = await stolen.session();
    expect((await anya.call("DELETE", `/api/devices/${device}`)).status).toBe(200);
    socket.write(body.slice(5));
    expect(await answer.promise).toStartWith("HTTP/1.1 401");
    socket.end();
    expect(server.families.get(family).head).toBe(String((await anya.session())["member"]));

    const probe = await stolen.call("POST", "/api/join/name", { name: "Миша" });
    expect(probe).toEqual({ status: 404, body: { error: "not-found" } });
  });

  test("a family without devices gets a new head", async () => {
    await using server = testServer();
    const { family, anya } = await familyWithHead(server);
    const { device } = await anya.session();
    expect((await anya.call("DELETE", `/api/devices/${device}`)).status).toBe(200);
    const misha = new Phone(server);
    const { member } = (await misha.enter(family, "Миша")).body;
    expect(server.families.get(family).head).toBe(String(member));
  });

  test("invitations of the previous head stop working", async () => {
    await using server = testServer();
    const { anya } = await familyWithHead(server);
    const misha = await joinByHead(server, anya, "Миша");
    const { member } = await misha.session();
    const eva = new Phone(server);
    await eva.call("POST", "/api/join", { code: await codeOf(anya) });
    expect(
      (await anya.call("DELETE", `/api/devices/${(await anya.session())["device"]}`)).body,
    ).toEqual({ error: "hand-over-first" });
    expect((await anya.call("POST", "/api/head", { member })).status).toBe(200);
    expect(await eva.session()).toEqual({ state: "none" });
    expect((await anya.call("POST", "/api/invite")).status).toBe(403);
    const own = await codeOf(misha, "/api/invite/own");
    const { member: anyaId } = await anya.session();
    expect((await misha.call("POST", "/api/head", { member: anyaId })).status).toBe(200);
    expect((await eva.call("POST", "/api/join", { code: own })).status).toBe(400);
  });

  test("another site cannot act for a person", async () => {
    await using server = testServer();
    const { anya } = await familyWithHead(server);
    for (const origin of ["https://evil.example", "null", ""]) {
      const reply = await anya.call("POST", "/api/invite", {}, { origin });
      expect(reply).toEqual({ status: 403, body: { error: "wrong-origin" } });
    }
    const socket = await fetch(new URL("/api/sync?v=1", server.url), {
      headers: { cookie: anya.cookie, origin: "https://evil.example", upgrade: "websocket" },
    });
    expect(socket.status).toBe(401);
  });

  test("the database does not hold keys that open a family", async () => {
    await using server = testServer();
    const { anya } = await familyWithHead(server);
    const [, key = ""] = anya.cookie.split("=");
    expect(key).toHaveLength(43);
    expect(server.families.byKey(key)?.state).toBe("active");
    expect(JSON.stringify(server.families.byKey(key))).not.toContain(key);
  });
});

describe("sync", () => {
  test("edits of two offline phones meet on the server and survive its restart", async () => {
    await using server = testServer();
    const { family, anya } = await familyWithHead(server);
    const misha = await joinByHead(server, anya, "Миша");
    await misha.connect(family);
    anya.disconnect();
    misha.disconnect();
    add(anya, "соль");
    add(misha, "Соль");
    add(misha, "вишня 2 кг");
    await anya.connect(family);
    await misha.connect(family);
    await until(() => cart(anya).length === 2 && cart(misha).length === 2);
    const [salt] = anya.list.cart();
    if (salt) buy(anya.list, salt, { member: "x", now: Date.now() });
    await until(() => cart(misha).length === 1 && !anya.unsent);
    anya.disconnect();
    misha.disconnect();

    await server.restart();
    const tablet = new Phone(server);
    await tablet.enter(family, "Планшет");
    await tablet.connect(family);
    expect(cart(tablet)).toEqual(cart(misha));
    expect(tablet.list.shelf()).toHaveLength(1);
  });

  test("a turned off phone loses the connection, its late edits stay out", async () => {
    await using server = testServer();
    const { family, anya } = await familyWithHead(server);
    const misha = await joinByHead(server, anya, "Миша");
    await misha.connect(family);
    const { member } = await misha.session();
    expect((await anya.call("DELETE", `/api/members/${member}`)).status).toBe(200);
    await until(() => misha.closeCode === 4401);
    expect(await misha.session()).toEqual({ state: "revoked" });
    misha.disconnect();
    add(misha, "чужое");
    expect(await misha.connect(family)).toBe(false);
    await Bun.sleep(50);
    expect(cart(anya)).toEqual([]);
  });

  test("a flood of edits does not outgrow the limit, and the list stays readable", async () => {
    await using server = testServer();
    const { family, anya } = await familyWithHead(server);
    const misha = await joinByHead(server, anya, "Миша");
    await misha.connect(family);
    const junk = misha.list.doc.getMap("junk");
    // Random text, so that the socket does not press it into nothing.
    for (let i = 0; i < 6; i++) junk.set(String(i), randomBytes(3_500_000).toString("hex"));
    await until(() => misha.closeCode !== 0);
    misha.disconnect();
    anya.disconnect();

    const tablet = new Phone(server);
    await tablet.enter(family, "Планшет");
    expect(await tablet.connect(family)).toBe(true);
    const { size } = tablet.list.doc.getMap("junk");
    expect(size).toBeGreaterThan(0);
    expect(size).toBeLessThan(5);
  });

  test("a flood of damaged edits does not close the list for others", async () => {
    await using server = testServer();
    const { family, anya } = await familyWithHead(server);
    const misha = await joinByHead(server, anya, "Миша");
    const socket = new WebSocket(`ws://${server.url.host}/api/sync?v=${SCHEMA_VERSION}`, {
      headers: { cookie: misha.cookie, origin: server.url.origin },
    } as unknown as string[]);
    await new Promise((resolve) => socket.addEventListener("open", resolve));
    socket.binaryType = "arraybuffer";
    const refused = new Promise<void>((resolve) => {
      socket.addEventListener("message", ({ data }) => {
        const CLOSE = 7;
        if (new Uint8Array(data)[family.length + 1] === CLOSE) resolve();
      });
    });
    const long = (bytes: Uint8Array) => {
      const { length } = bytes;
      const size = [length, length >> 7, length >> 14, length >> 21].map((part) => part & 127);
      return [new Uint8Array(size.map((part, i) => (i < 3 ? part | 128 : part))), bytes];
    };
    const send = (...parts: Uint8Array[]) =>
      socket.send(Buffer.concat([...long(Buffer.from(family)), ...parts]));
    send(new Uint8Array([2, 0, 1, 120]));
    const sendDamaged = (size: number) =>
      send(new Uint8Array([0, 2]), ...long(new Uint8Array(size).fill(255)));
    // Five big ones and then small ones, so that not a single edit fits in the rest.
    for (let i = 0; i < 5; i++) sendDamaged(Math.floor((MAX_DOCUMENT - 1000) / 5));
    for (let i = 0; i < 20; i++) sendDamaged(60);
    await refused;
    socket.close();

    later(MEASURE_PAUSE);
    add(anya, "соль");
    await until(() => !anya.unsent);
    expect(anya.closeCode).toBe(0);
    await misha.connect(family);
    expect(cart(misha)).toEqual(["Соль"]);
  });

  test("an app of another version has to update first", async () => {
    await using server = testServer();
    const { anya } = await familyWithHead(server);
    const reply = await fetch(new URL("/api/sync?v=0", server.url), {
      headers: { cookie: anya.cookie, origin: server.url.origin },
    });
    expect(reply.status).toBe(426);
    await anya.session();
    expect(anya.version).toBe(SCHEMA_VERSION);
  });

  test("rubbish in the socket does not stop the server", async () => {
    await using server = testServer();
    const { family, anya } = await familyWithHead(server);
    for (const data of ["text", new Uint8Array([255, 255, 255]), new Uint8Array(0)]) {
      const socket = new WebSocket(`ws://${server.url.host}/api/sync?v=1`, {
        headers: { cookie: anya.cookie, origin: server.url.origin },
      } as unknown as string[]);
      await new Promise((resolve) => socket.addEventListener("open", resolve));
      socket.send(data);
      await new Promise((resolve) => setTimeout(resolve, 30));
      socket.close();
    }
    const tablet = new Phone(server);
    await tablet.enter(family, "Планшет");
    expect(await tablet.connect(family)).toBe(true);
  });
});
