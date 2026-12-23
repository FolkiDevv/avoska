import type { Database } from "bun:sqlite";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DAY, isPhotoId, isPhotoSize, PHOTO_SIZES } from "@avoska/domain";
import { Refusal } from "./families";
import { readImageHeader } from "./image-header";

export const PHOTOS_DIR = "photos";

/** Two hundred products with photos are a lot already, so this stops only a broken app. */
const MAX_PHOTOS = 2000;
/** A removed photo stays for a while: a phone without a network may still need it. */
export const KEEP_UNUSED = 30 * DAY;

/** Photos of products. They never change: a new photo of a product gets a new id. */
export class Photos {
  readonly #db: Database;
  readonly #dir: string;

  constructor(db: Database, dataDir: string) {
    this.#db = db;
    this.#dir = join(dataDir, PHOTOS_DIR);
  }

  save(family: string, id: string, size: string, bytes: Uint8Array) {
    if (!isPhotoId(id) || !isPhotoSize(size)) throw new Refusal("not-found", 404);
    const header = readImageHeader(bytes);
    const { side, bytes: limit } = PHOTO_SIZES[size];
    const isWrong =
      !header ||
      bytes.length > limit ||
      Math.min(header.width, header.height) < 1 ||
      Math.max(header.width, header.height) > side;
    if (isWrong) {
      throw new Refusal("wrong-photo", 400);
    }
    const count = this.#db
      .query<{ count: number }, [string, string]>(
        "SELECT count(*) AS count FROM photos WHERE family = ? AND id <> ?",
      )
      .get(family, id);
    if ((count?.count ?? 0) >= MAX_PHOTOS) throw new Refusal("too-many-photos", 409);
    const file = this.#file(family, id, size);
    // The answer to the first try may have been lost, so the second one changes nothing.
    if (existsSync(file)) return;
    // The row comes first: a file without a row would never be erased.
    this.#db
      .query("INSERT OR IGNORE INTO photos (family, id, created_at) VALUES (?, ?, ?)")
      .run(family, id, Date.now());
    mkdirSync(join(this.#dir, family), { recursive: true });
    writeFileSync(`${file}.part`, bytes, { flush: true });
    renameSync(`${file}.part`, file);
  }

  read(family: string, id: string, size: string) {
    if (!isPhotoId(id) || !isPhotoSize(size)) return null;
    const file = this.#file(family, id, size);
    if (!existsSync(file)) return null;
    const bytes = new Uint8Array(readFileSync(file));
    const header = readImageHeader(bytes);
    return header && { bytes, type: header.type };
  }

  /** Erases photos that no product of the family has used for a month. */
  clean(family: string, used: ReadonlySet<string>) {
    const now = Date.now();
    const known = this.#db
      .query<{ id: string; unused_since: number | null }, [string]>(
        "SELECT id, unused_since FROM photos WHERE family = ?",
      )
      .all(family);
    const mark = this.#db.query("UPDATE photos SET unused_since = ? WHERE family = ? AND id = ?");
    for (const { id, unused_since: since } of known) {
      if (used.has(id)) {
        if (since !== null) mark.run(null, family, id);
      } else if (since === null) {
        mark.run(now, family, id);
      } else if (now - since >= KEEP_UNUSED) {
        for (const size of Object.keys(PHOTO_SIZES)) {
          rmSync(this.#file(family, id, size), { force: true });
        }
        this.#db.query("DELETE FROM photos WHERE family = ? AND id = ?").run(family, id);
      }
    }
  }

  #file(family: string, id: string, size: string): string {
    return join(this.#dir, family, `${id}-${size}`);
  }
}
