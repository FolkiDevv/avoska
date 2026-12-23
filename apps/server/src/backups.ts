import { Database } from "bun:sqlite";
import {
  copyFileSync,
  cpSync,
  existsSync,
  linkSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { DATABASE_FILE } from "./database";
import { PHOTOS_DIR } from "./photos";

const BACKUPS_DIR = "backups";
/** The name of the backup that the next start has to bring back. */
const REQUEST_FILE = "restore-request";
const KEPT = 14;
const NAME = /^\d{4}-\d{2}-\d{2}$/;

/** Names of all backups, the newest first. A name is the day when the backup was made. */
export function backupsIn(dataDir: string): string[] {
  const dir = join(dataDir, BACKUPS_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => NAME.test(name))
    .sort()
    .reverse();
}

/** Makes the backup of a day, checks it and removes the oldest ones. */
export function makeBackup(db: Database, dataDir: string, now = Date.now()): string {
  const name = new Date(now).toISOString().slice(0, 10);
  const dir = join(dataDir, BACKUPS_DIR);
  // A backup gets its name only when it is complete.
  const part = join(dir, "part");
  rmSync(part, { recursive: true, force: true });
  mkdirSync(part, { recursive: true });
  db.query("VACUUM INTO ?").run(join(part, DATABASE_FILE));
  check(join(part, DATABASE_FILE));
  linkFiles(join(dataDir, PHOTOS_DIR), join(part, PHOTOS_DIR));
  rmSync(join(dir, name), { recursive: true, force: true });
  renameSync(part, join(dir, name));
  for (const old of backupsIn(dataDir).slice(KEPT)) {
    rmSync(join(dir, old), { recursive: true, force: true });
  }
  return name;
}

type RestoreRequest = {
  name: string;
  /** Names the folder for the present data, so a restart in the middle goes on with the same one. */
  at: number;
  /** The admin knows that nobody can tell which devices were revoked after the backup. */
  force: boolean;
};

/** The server keeps lists in memory, so it is the next start that brings the backup back. */
export function requestRestore(dataDir: string, name: string, force: boolean) {
  check(join(dataDir, BACKUPS_DIR, name, DATABASE_FILE));
  // After a restore that was cut short some of the real data already lies aside, in its folder.
  const at = readRequest(dataDir)?.at ?? Date.now();
  const request: RestoreRequest = { name, at, force };
  writeFileSync(join(dataDir, REQUEST_FILE), JSON.stringify(request));
}

/** Without the present database nobody knows who has lost access since the backup. */
export function canReadDatabase(dataDir: string): boolean {
  const request = readRequest(dataDir);
  const dir = request && isMoved(dataDir, request) ? asideOf(dataDir, request) : dataDir;
  try {
    check(join(dir, DATABASE_FILE));
    return true;
  } catch {
    return false;
  }
}

function readRequest(dataDir: string): RestoreRequest | undefined {
  const file = join(dataDir, REQUEST_FILE);
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as RestoreRequest) : undefined;
}

function asideOf(dataDir: string, { at }: RestoreRequest): string {
  return join(dataDir, `before-restore-${at}`);
}

/** The database moves last, so when it is there, everything is. */
function isMoved(dataDir: string, request: RestoreRequest): boolean {
  return existsSync(join(asideOf(dataDir, request), DATABASE_FILE));
}

/**
 * Brings a requested backup back. What was there before is not lost: it moves aside. The request
 * goes away last, so if the server stops in the middle, the next start does everything again.
 */
export function restoreRequested(dataDir: string): string | undefined {
  const request = readRequest(dataDir);
  if (!request) return undefined;
  const { name, force } = request;
  const aside = asideOf(dataDir, request);
  const isRepeated = isMoved(dataDir, request);
  if (canReadDatabase(dataDir)) {
    if (!isRepeated) foldJournal(join(dataDir, DATABASE_FILE));
  } else if (!force) {
    throw new Error("The database is damaged, only a forced restore can replace it");
  }
  mkdirSync(aside, { recursive: true });
  for (const file of [PHOTOS_DIR, `${DATABASE_FILE}-shm`, `${DATABASE_FILE}-wal`, DATABASE_FILE]) {
    const present = join(dataDir, file);
    if (!existsSync(present)) continue;
    const target = join(aside, file);
    // What lies here on a repeated try is an unfinished copy of the backup.
    if (isRepeated || existsSync(target)) rmSync(present, { recursive: true });
    else renameSync(present, target);
  }
  cpSync(join(dataDir, BACKUPS_DIR, name), dataDir, { recursive: true });
  keepAccess(join(dataDir, DATABASE_FILE), join(aside, DATABASE_FILE), force);
  rmSync(join(dataDir, REQUEST_FILE));
  return name;
}

/**
 * After a crash the last changes, a revoked device among them, may be only in the journal beside
 * the database. The files move one by one, so the database has to be whole without the journal.
 */
function foldJournal(file: string) {
  const db = new Database(file, { readwrite: true, create: false });
  try {
    const result = db.query<{ busy: number }, []>("PRAGMA wal_checkpoint(TRUNCATE)").get();
    if (result?.busy !== 0) throw new Error("Another program is using the database");
  } finally {
    db.close();
  }
}

/** The lists go back in time, but the access does not: who was excluded since stays outside. */
function keepAccess(restored: string, before: string, force: boolean) {
  const db = new Database(restored, { strict: true });
  try {
    db.run("DELETE FROM invites");
    db.run("DELETE FROM devices WHERE state IN ('entered', 'waiting')");
    db.query("ATTACH ? AS before").run(before);
    db.run(`UPDATE devices SET state = 'revoked'
      WHERE id IN (SELECT id FROM before.devices WHERE state = 'revoked')`);
    db.run(`UPDATE families SET head = later.head FROM before.families AS later
      WHERE later.id = families.id
        AND later.head IN (SELECT member FROM devices WHERE state = 'active')`);
  } catch (error) {
    if (!force) throw error;
    console.error("Devices revoked after the backup may have access again, check them", error);
  } finally {
    db.close();
  }
}

function check(file: string) {
  if (!existsSync(file)) throw new Error("There is no database");
  const copy = new Database(file, { readonly: true });
  try {
    const result = copy.query<{ integrity_check: string }, []>("PRAGMA integrity_check").get();
    if (result?.integrity_check !== "ok") throw new Error("The database is damaged");
  } finally {
    copy.close();
  }
}

/** Photos never change, so fourteen backups may share the same bytes on the disk. */
function linkFiles(from: string, to: string) {
  if (!existsSync(from)) return;
  for (const entry of readdirSync(from, { recursive: true, withFileTypes: true })) {
    // The server may be writing a photo right now.
    if (!entry.isFile() || entry.name.endsWith(".part")) continue;
    const source = join(entry.parentPath, entry.name);
    const target = join(to, source.slice(from.length));
    mkdirSync(dirname(target), { recursive: true });
    try {
      linkSync(source, target);
    } catch {
      // Not every disk can do it.
      copyFileSync(source, target);
    }
  }
}
