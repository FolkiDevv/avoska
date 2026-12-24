import { expect, setSystemTime, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDatabase } from "./database";
import { Families } from "./families";
import { readImageHeader } from "./image-header";
import { KEEP_UNUSED, Photos } from "./photos";
import { Phone, testServer } from "./testing";

const ID = "0123456789abcdef0123456789abcdef";

/** The first bytes of a WebP picture of this size, which is all the server looks at. */
function picture(width: number, height: number, length = 64): Uint8Array {
  const bytes = new Uint8Array(length);
  bytes.set(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "));
  bytes.set([0x9d, 0x01, 0x2a], 23);
  const view = new DataView(bytes.buffer);
  view.setUint16(26, width, true);
  view.setUint16(28, height, true);
  return bytes;
}

test("knows the size of WebP and JPEG pictures and nothing else", async () => {
  expect(readImageHeader(picture(200, 150))).toEqual({
    type: "image/webp",
    width: 200,
    height: 150,
  });
  const png =
    "iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAADElEQVR4nGNgQAcAABIAAfAAnR4AAAAASUVORK5C";
  expect(readImageHeader(Uint8Array.fromBase64(png))).toBeNull();
  const jpeg = [0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 90, 0, 120, 1];
  expect(readImageHeader(new Uint8Array(jpeg))).toEqual({
    type: "image/jpeg",
    width: 120,
    height: 90,
  });
  expect(readImageHeader(new Uint8Array(jpeg.slice(0, 14)))).toBeNull();
  // A decoder skips the extra FF and sees a frame, so this code must not look for another one.
  expect(readImageHeader(new Uint8Array(jpeg.toSpliced(8, 0, 0xff)))).toBeNull();
  expect(readImageHeader(new TextEncoder().encode("<svg onload='alert(1)'/>"))).toBeNull();
  // A size of 24 bits must not turn into a negative one.
  const extended = picture(0, 0);
  extended.set(new TextEncoder().encode("VP8X"), 12);
  extended.set([0, 0, 0, 0xff, 0xff, 0xff], 24);
  expect(readImageHeader(extended)?.height).toBe(0x1000000);
});

test("only the devices of the family see its photos", async () => {
  await using server = testServer();
  const home = server.families.create("Дом");
  const other = server.families.create("Дача");
  const [anna, misha, stranger] = [new Phone(server), new Phone(server), new Phone(server)];
  await anna.enter(home.id, "Аня");
  await misha.enter(home.id, "Миша");
  await stranger.enter(other.id, "Олег");
  const small = picture(200, 150);

  expect((await anna.call("PUT", `/api/photos/${ID}/small`, small)).status).toBe(200);
  expect((await misha.call("GET", `/api/photos/${ID}/small`)).status).toBe(200);
  expect((await misha.call("GET", `/api/photos/${ID}/full`)).status).toBe(404);
  expect((await stranger.call("GET", `/api/photos/${ID}/small`)).status).toBe(404);
  expect((await new Phone(server).call("GET", `/api/photos/${ID}/small`)).status).toBe(401);
  expect((await new Phone(server).call("PUT", `/api/photos/${ID}/full`, small)).status).toBe(401);

  const { devices } = await anna.session();
  const phone = (devices as { id: string; member: string }[])[1]?.id;
  await anna.call("DELETE", `/api/devices/${phone}`);
  expect((await misha.call("GET", `/api/photos/${ID}/small`)).status).toBe(401);
});

test("a photo never changes and has to look like a photo", async () => {
  await using server = testServer();
  const { id } = server.families.create("Дом");
  const phone = new Phone(server);
  await phone.enter(id, "Аня");
  const put = async (path: string, bytes: Uint8Array, headers = {}) =>
    (await phone.call("PUT", `/api/photos/${path}`, bytes, headers)).status;

  expect(await put(`${ID}/small`, picture(200, 200))).toBe(200);
  expect(await put(`${ID}/small`, picture(100, 100))).toBe(200);
  const photo = await fetch(new URL(`/api/photos/${ID}/small`, server.url), {
    headers: { cookie: phone.cookie },
  });
  expect(readImageHeader(await photo.bytes())?.width).toBe(200);
  expect(photo.headers.get("content-type")).toBe("image/webp");

  expect(await put(`${ID}/full`, picture(1281, 10))).toBe(400);
  expect(await put(`${ID}/full`, new Uint8Array(100))).toBe(400);
  expect(await put(`${ID}/full`, picture(1280, 960, 600_000))).toBe(413);
  expect(await put(`${ID}/original`, picture(10, 10))).toBe(404);
  expect(await put("..%2F..%2Favoska/small", picture(10, 10))).toBe(404);
  expect(await put(`${ID}/full`, picture(10, 10), { origin: "https://evil.example" })).toBe(403);
});

test("erases a photo a month after the last product stopped using it", () => {
  const dir = mkdtempSync(join(tmpdir(), "avoska-"));
  const db = openDatabase(dir);
  try {
    const { id: family } = new Families(db).create("Дом");
    const photos = new Photos(db, dir);
    const start = Date.now();
    const exists = () => photos.read(family, ID, "small") !== null;
    photos.save(family, ID, "small", picture(200, 200));

    photos.clean(family, new Set());
    setSystemTime(start + KEEP_UNUSED - 1000);
    photos.clean(family, new Set());
    expect(exists()).toBe(true);
    // Somebody put the photo back, so the month starts again.
    photos.clean(family, new Set([ID]));
    setSystemTime(start + KEEP_UNUSED + 1000);
    photos.clean(family, new Set());
    expect(exists()).toBe(true);
    setSystemTime(start + 2 * KEEP_UNUSED + 2000);
    photos.clean(family, new Set());
    expect(exists()).toBe(false);
  } finally {
    setSystemTime();
    db.close();
    rmSync(dir, { recursive: true });
  }
});
