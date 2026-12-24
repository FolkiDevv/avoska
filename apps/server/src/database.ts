import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

export const DATABASE_FILE = "avoska.sqlite";

/** Each step runs once, in order. Never change a step that has been released, add a new one. */
const MIGRATIONS = [
  `
  CREATE TABLE families (
    id TEXT PRIMARY KEY,
    number INTEGER NOT NULL UNIQUE,
    name TEXT NOT NULL,
    head TEXT,
    created_at INTEGER NOT NULL
  ) STRICT;

  -- A phone or a browser. It gets a member only when it is let in.
  -- A revoked device stays here, so it learns that it must erase its copy of the list.
  CREATE TABLE devices (
    id TEXT PRIMARY KEY,
    family TEXT NOT NULL REFERENCES families (id),
    key_hash TEXT NOT NULL UNIQUE,
    state TEXT NOT NULL CHECK (state IN ('entered', 'waiting', 'active', 'revoked')),
    label TEXT NOT NULL,
    member TEXT,
    asked_name TEXT,
    -- The device that showed the code, or null when the code came from the admin.
    invited_by TEXT REFERENCES devices (id),
    created_at INTEGER NOT NULL,
    seen_at INTEGER NOT NULL,
    CHECK (state <> 'active' OR member IS NOT NULL)
  ) STRICT;
  CREATE INDEX devices_by_family ON devices (family, state);

  CREATE TABLE invites (
    code TEXT PRIMARY KEY,
    family TEXT NOT NULL UNIQUE REFERENCES families (id),
    created_by TEXT REFERENCES devices (id),
    expires_at INTEGER NOT NULL
  ) STRICT;

  CREATE TABLE documents (
    family TEXT PRIMARY KEY REFERENCES families (id),
    state BLOB NOT NULL,
    updated_at INTEGER NOT NULL
  ) STRICT;
  `,
  `
  -- The files lie in a folder. Photos that no product uses are erased after a while.
  CREATE TABLE photos (
    family TEXT NOT NULL REFERENCES families (id),
    id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    unused_since INTEGER,
    PRIMARY KEY (family, id)
  ) STRICT;
  `,
  `
  -- A code for one more device of the head who shows it. All other codes are for other people.
  ALTER TABLE invites ADD COLUMN own INTEGER NOT NULL DEFAULT 0;
  -- Nobody waits for the head any more. The head has not agreed to these, so they start over.
  DELETE FROM devices WHERE state = 'waiting';
  `,
];

export function openDatabase(dataDir: string): Database {
  mkdirSync(dataDir, { recursive: true });
  const db = new Database(join(dataDir, DATABASE_FILE), { create: true, strict: true });
  // The admin's command works with the same file while the server runs.
  db.run("PRAGMA busy_timeout = 5000");
  db.run("PRAGMA journal_mode = WAL");
  db.run("PRAGMA synchronous = FULL");
  db.run("PRAGMA foreign_keys = ON");
  db.transaction(() => {
    const row = db.query<{ user_version: number }, []>("PRAGMA user_version").get();
    const done = row?.user_version ?? 0;
    if (done > MIGRATIONS.length) throw new Error("The database is newer than this server");
    for (const step of MIGRATIONS.slice(done)) db.run(step);
    db.run(`PRAGMA user_version = ${MIGRATIONS.length}`);
  }).immediate();
  return db;
}
