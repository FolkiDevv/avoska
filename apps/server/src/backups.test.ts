import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DAY } from "@avoska/domain";
import { backupCommand } from "./backup-command";
import { backupsIn, makeBackup, requestRestore, restoreRequested } from "./backups";
import { DATABASE_FILE, openDatabase } from "./database";
import { Phone, testServer, until } from "./testing";

const ID = "0123456789abcdef0123456789abcdef";
const PHOTO = Uint8Array.fromBase64("UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAUAmJaQAA3AA/vz0AAA=");

test("a backup brings back the list, the photos and the access", async () => {
  await using server = testServer();
  const { id } = server.families.create("Дом");
  const phone = new Phone(server);
  await phone.enter(id, "Аня");
  const misha = new Phone(server);
  await misha.enter(id, "Миша");
  await phone.connect(id);
  phone.list.shared.people.set("test", "До копии");
  await phone.call("PUT", `/api/photos/${ID}/small`, PHOTO);
  await until(() => !phone.unsent);
  phone.disconnect();
  await server.restart();

  const today = new Date().toISOString().slice(0, 10);
  expect(backupCommand(server.dataDir, ["now"])).toContain(today);
  await misha.call("DELETE", `/api/devices/${(await misha.session())["device"]}`);
  server.families.create("После копии");
  rmSync(join(server.dataDir, "photos"), { recursive: true });
  expect((await phone.call("GET", `/api/photos/${ID}/small`)).status).toBe(404);

  expect(backupCommand(server.dataDir, ["restore", today])).toContain("restart");
  await server.restart();

  expect(server.families.all().map(({ name }) => name)).toEqual(["Дом"]);
  expect((await phone.session())["state"]).toBe("active");
  // Миша left after the backup, and the backup must not let this phone in again.
  expect((await misha.session())["state"]).toBe("revoked");
  expect((await phone.call("GET", `/api/photos/${ID}/small`)).status).toBe(200);
  expect(server.sync.names(id).get("test")).toBe("До копии");
  const [aside = ""] = readdirSync(server.dataDir).filter((name) => name.startsWith("before-"));
  const before = openDatabase(join(server.dataDir, aside));
  expect(before.query("SELECT count(*) AS count FROM families").get()).toEqual({ count: 2 });
  before.close();
});

test("keeps the last fourteen days and never a damaged copy", () => {
  const dir = mkdtempSync(join(tmpdir(), "avoska-"));
  const db = openDatabase(dir);
  try {
    expect(backupCommand(dir, ["list"])).toContain("Копий пока нет");
    const start = Date.UTC(2026, 0, 1);
    for (let day = 0; day < 20; day++) makeBackup(db, dir, start + day * DAY);
    expect(backupsIn(dir)).toHaveLength(14);
    expect(backupsIn(dir)[0]).toBe("2026-01-20");
    expect(backupsIn(dir).at(-1)).toBe("2026-01-07");

    expect(() => backupCommand(dir, ["restore", "../.."])).toThrow("нет");
    writeFileSync(join(dir, "backups", "2026-01-20", DATABASE_FILE), "damaged");
    expect(() => backupCommand(dir, ["restore", "2026-01-20"])).toThrow();
  } finally {
    db.close();
    rmSync(dir, { recursive: true });
  }
});

test("a damaged database gives way only when the admin insists", async () => {
  await using server = testServer();
  server.families.create("Дом");
  backupCommand(server.dataDir, ["now"]);
  await server.stop();
  writeFileSync(join(server.dataDir, DATABASE_FILE), "damaged");
  const [today = ""] = backupsIn(server.dataDir);

  expect(() => backupCommand(server.dataDir, ["restore", today])).toThrow("--force");
  backupCommand(server.dataDir, ["restore", today, "--force"]);
  server.start();
  expect(server.families.all()).toHaveLength(1);
});

test("a restore that was cut short starts again from the same data", async () => {
  await using server = testServer();
  const { id } = server.families.create("Дом");
  const phone = new Phone(server);
  await phone.enter(id, "Аня");
  const { device } = await phone.session();
  backupCommand(server.dataDir, ["now"]);
  await phone.call("DELETE", `/api/devices/${device}`);
  await server.stop();
  const [today = ""] = backupsIn(server.dataDir);
  requestRestore(server.dataDir, today, false);
  const request = readFileSync(join(server.dataDir, "restore-request"));
  restoreRequested(server.dataDir);
  // As if the power went off before the request was erased, and then the admin asked again.
  writeFileSync(join(server.dataDir, "restore-request"), request);
  // An open file cannot be deleted on Windows, so the database is closed at once.
  const database = new Database(join(server.dataDir, DATABASE_FILE));
  database.run("UPDATE devices SET state = 'active'");
  database.close();
  backupCommand(server.dataDir, ["restore", today]);

  server.start();
  expect((await phone.session())["state"]).toBe("revoked");
});

test("a device revoked right before a crash stays outside after an interrupted restore", async () => {
  await using server = testServer();
  const { id } = server.families.create("Дом");
  const phone = new Phone(server);
  await phone.enter(id, "Аня");
  await phone.call("PUT", `/api/photos/${ID}/small`, PHOTO);
  const { device } = await phone.session();
  backupCommand(server.dataDir, ["now"]);
  const [today = ""] = backupsIn(server.dataDir);
  await phone.call("DELETE", `/api/devices/${device}`);
  // The files as a crash leaves them: the last changes are only in the journal.
  const dir = mkdtempSync(join(tmpdir(), "avoska-"));
  cpSync(server.dataDir, dir, { recursive: true });
  try {
    expect(statSync(join(dir, `${DATABASE_FILE}-wal`)).size).toBeGreaterThan(0);
    backupCommand(dir, ["restore", today]);
    const { at } = JSON.parse(readFileSync(join(dir, "restore-request"), "utf8"));
    const aside = `before-restore-${at}`;
    mkdirSync(join(dir, aside));
    renameSync(join(dir, "photos"), join(dir, aside, "photos"));
    backupCommand(dir, ["restore", today]);
    restoreRequested(dir);

    expect(readdirSync(dir).filter((name) => name.startsWith("before-"))).toEqual([aside]);
    expect(readdirSync(join(dir, aside, "photos"))).toHaveLength(1);
    const db = openDatabase(dir);
    expect(db.query("SELECT state FROM devices").all()).toEqual([{ state: "revoked" }]);
    db.close();
  } finally {
    rmSync(dir, { recursive: true });
  }
});
