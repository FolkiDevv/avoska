import type { Database } from "bun:sqlite";

export type Device = {
  id: string;
  family: string;
  state: "entered" | "waiting" | "active" | "revoked";
  label: string;
  member: string | null;
  asked_name: string | null;
  invited_by: string | null;
  seen_at: number;
};
export type ActiveDevice = Device & { state: "active"; member: string };
export type Family = { id: string; number: number; name: string; head: string | null };
export type Invite = { code: string; expires_at: number };

/** An expected refusal. The app shows its own text for every reason. */
export class Refusal extends Error {
  readonly reason: string;
  readonly status: number;
  constructor(reason: string, status = 403) {
    super(reason);
    this.reason = reason;
    this.status = status;
  }
}

export const INVITE_LIFETIME = 10 * 60_000;
export const MAX_WRONG_CODES = 10;
/** A spent code is not a pass for later: joining has to be finished within this time. */
export const JOIN_LIFETIME = 60 * 60_000;
/** Seen times are only for people, so they are not written on every request. */
const SEEN_STEP = 60_000;

const DEVICE = "id, family, state, label, member, asked_name, invited_by, seen_at";

/** Families, their devices and invitations. All rights are checked here, never in the app alone. */
export class Families {
  readonly #db: Database;
  /** When wrong codes were entered. Guessing has to stop for everybody, whoever sends them. */
  #wrongCodes: number[] = [];

  constructor(db: Database) {
    this.#db = db;
  }

  // Families

  create(name: string): Family {
    return this.#db
      .transaction(() => {
        const last = this.#db
          .query<{ number: number | null }, []>("SELECT max(number) AS number FROM families")
          .get();
        const family = {
          id: crypto.randomUUID(),
          number: (last?.number ?? 0) + 1,
          name,
          head: null,
        };
        this.#db
          .query("INSERT INTO families (id, number, name, created_at) VALUES (?, ?, ?, ?)")
          .run(family.id, family.number, name, Date.now());
        return family;
      })
      .immediate();
  }

  all(): Family[] {
    return this.#db
      .query<Family, []>("SELECT id, number, name, head FROM families ORDER BY number")
      .all();
  }

  get(id: string): Family {
    const family = this.#db
      .query<Family, [string]>("SELECT id, number, name, head FROM families WHERE id = ?")
      .get(id);
    if (!family) throw new Error("A device belongs to an unknown family");
    return family;
  }

  isHead(device: Device): device is ActiveDevice {
    return isActive(device) && this.get(device.family).head === device.member;
  }

  /** Names that members gave when they joined. Unlike the shared list, nobody can change them. */
  joinedNames(family: string): { member: string; name: string }[] {
    return this.#db
      .query<{ member: string; name: string }, [string]>(
        `SELECT DISTINCT member, asked_name AS name FROM devices
         WHERE family = ? AND member IS NOT NULL AND asked_name IS NOT NULL ORDER BY created_at, id`,
      )
      .all(family);
  }

  // Devices

  /** The device that holds this key. The database keeps only the hash of the key. */
  byKey(key: string): Device | null {
    this.#dropAbandoned();
    return this.#db
      .query<Device, [string]>(`SELECT ${DEVICE} FROM devices WHERE key_hash = ?`)
      .get(hash(key));
  }

  device(id: string): Device | null {
    return this.#db.query<Device, [string]>(`SELECT ${DEVICE} FROM devices WHERE id = ?`).get(id);
  }

  activeDevices(family: string): ActiveDevice[] {
    return this.#db
      .query<ActiveDevice, [string]>(
        `SELECT ${DEVICE} FROM devices WHERE family = ? AND state = 'active' ORDER BY created_at, id`,
      )
      .all(family);
  }

  /** Devices that entered a code of the head and wait for an answer. */
  requests(family: string): Device[] {
    this.#dropAbandoned();
    return this.#db
      .query<Device, [string]>(
        `SELECT ${DEVICE} FROM devices WHERE family = ? AND invited_by IS NOT NULL
         AND state IN ('entered', 'waiting') ORDER BY created_at, id`,
      )
      .all(family);
  }

  touch(device: Device) {
    const now = Date.now();
    if (now - device.seen_at < SEEN_STEP) return;
    this.#db.query("UPDATE devices SET seen_at = ? WHERE id = ?").run(now, device.id);
  }

  /** Turns one device off. People turn off their own devices, the head turns off any. */
  revokeDevice(by: Device, id: string): Device {
    return this.#change(() => {
      const target = this.device(id);
      if (!target || target.family !== by.family || !isActive(target)) {
        throw new Refusal("not-found", 404);
      }
      if (!isActive(by) || (target.member !== by.member && !this.isHead(by))) {
        throw new Refusal("head-only");
      }
      this.#leavesHead(target);
      this.#revoke([target]);
      return target;
    });
  }

  /** Excludes a person with all devices. */
  revokeMember(by: Device, member: string): Device[] {
    return this.#change(() => {
      if (!this.isHead(by)) throw new Refusal("head-only");
      if (member === by.member) throw new Refusal("own-member", 409);
      const devices = this.activeDevices(by.family).filter((device) => device.member === member);
      if (devices.length === 0) throw new Refusal("not-found", 404);
      this.#revoke(devices);
      return devices;
    });
  }

  /** Hands the role over. Invitations of the previous head stop working. */
  setHead(by: Device | "admin", family: string, member: string) {
    this.#change(() => {
      if (by !== "admin" && !(by.family === family && this.isHead(by))) {
        throw new Refusal("head-only");
      }
      if (!this.activeDevices(family).some((device) => device.member === member)) {
        throw new Refusal("not-found", 404);
      }
      this.#db.query("UPDATE families SET head = ? WHERE id = ?").run(member, family);
      this.#withdrawInvites(family, (device) => device?.member !== member);
    });
  }

  /** Without a head nobody could invite or exclude, so the last device of the head stays. */
  #leavesHead(target: ActiveDevice) {
    if (!this.isHead(target)) return;
    const others = this.activeDevices(target.family).filter(({ id }) => id !== target.id);
    const headStays = others.some(({ member }) => member === target.member);
    if (others.length > 0 && !headStays) throw new Refusal("hand-over-first", 409);
  }

  #revoke(devices: Device[]) {
    for (const { id, family } of devices) {
      this.#db.query("UPDATE devices SET state = 'revoked' WHERE id = ?").run(id);
      this.#withdrawInvites(family, (device) => device?.id === id);
    }
  }

  /** Cancels codes and unanswered requests that came from the matching devices. */
  #withdrawInvites(family: string, matches: (creator: Device | null) => boolean) {
    const invite = this.#db
      .query<{ created_by: string | null }, [string]>(
        "SELECT created_by FROM invites WHERE family = ?",
      )
      .get(family);
    if (invite?.created_by && matches(this.device(invite.created_by))) {
      this.#db.query("DELETE FROM invites WHERE family = ?").run(family);
    }
    for (const request of this.requests(family)) {
      if (request.invited_by && matches(this.device(request.invited_by))) {
        this.#db.query("DELETE FROM devices WHERE id = ?").run(request.id);
      }
    }
  }

  // Invitations

  /** A new code of a family replaces the previous one. */
  invite(by: Device | "admin", family: string): Invite {
    return this.#change(() => {
      if (by !== "admin" && !(by.family === family && this.isHead(by))) {
        throw new Refusal("head-only");
      }
      const now = Date.now();
      this.#db.query("DELETE FROM invites WHERE family = ? OR expires_at <= ?").run(family, now);
      // The admin gives a new code when the previous one got into the wrong hands or was lost.
      if (by === "admin") {
        this.#db
          .query(
            "DELETE FROM devices WHERE family = ? AND state = 'entered' AND invited_by IS NULL",
          )
          .run(family);
      }
      const taken = this.#db.query("SELECT 1 FROM invites WHERE code = ?");
      let code = randomCode();
      while (taken.get(code)) code = randomCode();
      const invite = { code, expires_at: now + INVITE_LIFETIME };
      this.#db
        .query("INSERT INTO invites (code, family, created_by, expires_at) VALUES (?, ?, ?, ?)")
        .run(code, family, by === "admin" ? null : by.id, invite.expires_at);
      return invite;
    });
  }

  currentInvite(by: Device): Invite | null {
    return this.#db
      .query<Invite, [string, number]>(
        "SELECT code, expires_at FROM invites WHERE created_by = ? AND expires_at > ?",
      )
      .get(by.id, Date.now());
  }

  /** Spends a code and gives the new device its own long key. */
  enter(code: string, label: string): string {
    const now = Date.now();
    this.#wrongCodes = this.#wrongCodes.filter((at) => now - at < INVITE_LIFETIME);
    if (this.#wrongCodes.length >= MAX_WRONG_CODES) throw new Refusal("too-many-tries", 429);
    const key = this.#change(() => {
      const invite = this.#db
        .query<{ family: string; created_by: string | null }, [string, number]>(
          "DELETE FROM invites WHERE code = ? AND expires_at > ? RETURNING family, created_by",
        )
        .get(code, now);
      if (!invite) return null;
      const secret = randomKey();
      this.#db
        .query(
          `INSERT INTO devices (id, family, key_hash, state, label, invited_by, created_at, seen_at)
           VALUES (?, ?, ?, 'entered', ?, ?, ?, ?)`,
        )
        .run(crypto.randomUUID(), invite.family, hash(secret), label, invite.created_by, now, now);
      return secret;
    });
    if (key) return key;
    this.#wrongCodes.push(now);
    if (this.#wrongCodes.length === MAX_WRONG_CODES) {
      console.warn("Too many wrong invitation codes, entering codes is paused");
    }
    throw new Refusal("wrong-code", 400);
  }

  /** The new device asks the head to let it in. */
  ask(device: Device, name: string) {
    this.#pending(device);
    this.#db
      .query("UPDATE devices SET state = 'waiting', asked_name = ? WHERE id = ?")
      .run(name, device.id);
  }

  /** The head lets a device in: as a known member, or as a new one. */
  admit(by: Device, id: string, member: string | null): ActiveDevice {
    return this.#change(() => {
      if (!this.isHead(by)) throw new Refusal("head-only");
      const device = this.device(id);
      if (device?.family !== by.family || device.state !== "waiting" || !device.invited_by) {
        throw new Refusal("not-found", 404);
      }
      return this.#activate(device, member);
    });
  }

  refuse(by: Device, id: string) {
    if (!this.isHead(by)) throw new Refusal("head-only");
    const device = this.device(id);
    if (device?.family === by.family && isPending(device)) this.cancel(device);
  }

  /** A code from the admin lets in at once: there may be nobody left to ask. */
  enterByAdmin(device: Device, name: string, member: string | null): ActiveDevice {
    return this.#change(() => {
      this.#pending(device);
      if (device.invited_by) throw new Refusal("head-only");
      this.#db.query("UPDATE devices SET asked_name = ? WHERE id = ?").run(name, device.id);
      const active = this.#activate(device, member);
      // Somebody has to manage the family, also when its head has turned off the last device.
      this.#db
        .query(
          `UPDATE families SET head = ? WHERE id = ? AND NOT EXISTS (SELECT 1 FROM devices
           WHERE family = families.id AND member = families.head AND state = 'active')`,
        )
        .run(active.member, active.family);
      return active;
    });
  }

  /** The new device changed its mind. */
  cancel(device: Device) {
    this.#db
      .query("DELETE FROM devices WHERE id = ? AND state IN ('entered', 'waiting')")
      .run(device.id);
  }

  #activate(device: Device, member: string | null): ActiveDevice {
    if (member !== null) {
      const known = this.#db
        .query("SELECT 1 FROM devices WHERE family = ? AND member = ?")
        .get(device.family, member);
      if (!known) throw new Refusal("not-found", 404);
    }
    this.#db
      .query("UPDATE devices SET state = 'active', member = ? WHERE id = ?")
      .run(member ?? crypto.randomUUID(), device.id);
    const active = this.device(device.id);
    if (!active || !isActive(active)) throw new Error("The device was not let in");
    return active;
  }

  #dropAbandoned() {
    this.#db
      .query("DELETE FROM devices WHERE state IN ('entered', 'waiting') AND created_at <= ?")
      .run(Date.now() - JOIN_LIFETIME);
  }

  #pending(device: Device) {
    this.#dropAbandoned();
    const current = this.device(device.id);
    if (!current || !isPending(current)) throw new Refusal("not-found", 404);
  }

  #change<T>(work: () => T): T {
    return this.#db.transaction(work).immediate();
  }
}

export function isActive(device: Device): device is ActiveDevice {
  return device.state === "active" && device.member !== null;
}

export function isPending({ state }: Device): boolean {
  return state === "entered" || state === "waiting";
}

function hash(key: string): string {
  return new Bun.CryptoHasher("sha256").update(key).digest("hex");
}

function randomKey(): string {
  return crypto
    .getRandomValues(new Uint8Array(32))
    .toBase64({ alphabet: "base64url", omitPadding: true });
}

/** Six digits. Numbers above the last full million are drawn again, so all codes are equal. */
function randomCode(): string {
  const limit = 4_294_000_000;
  let number = limit;
  while (number >= limit) number = crypto.getRandomValues(new Uint32Array(1))[0] ?? limit;
  return String(number % 1_000_000).padStart(6, "0");
}
