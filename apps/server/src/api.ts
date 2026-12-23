import { MAX_PERSON, SCHEMA_VERSION } from "@avoska/domain";
import type { BunRequest } from "bun";
import { type Device, type Families, isActive, isPending, Refusal } from "./families";
import type { Photos } from "./photos";
import type { Sync } from "./sync";

const COOKIE = "__Host-avoska";
/** Browsers keep a cookie for at most 400 days. Every start of the app renews it. */
const COOKIE_AGE = 400 * 24 * 60 * 60;

/** What was not there a minute ago may have appeared. */
const FRESH = { "cache-control": "no-store" };

/** Gets the whole body at once, so nothing can change between the check of the device and the work. */
type Handler = (request: BunRequest, device: Device, sent: Uint8Array) => Response;

/** What the app asks the server about: joining a family, its people and devices. */
export function api(families: Families, sync: Sync, photos: Photos) {
  /** Answers a known device. The others get 401 and never learn why. */
  const known =
    (handler: Handler) =>
    async (request: BunRequest): Promise<Response> => {
      if (!deviceOf(request, families)) return refused(new Refusal("no-access", 401));
      return guard(request, async () => {
        const sent = await request.bytes();
        // The access may have ended while the body was on its way.
        const device = deviceOf(request, families);
        if (!device) throw new Refusal("no-access", 401);
        return handler(request, device, sent);
      });
    };
  const active = (handler: Handler) =>
    known((request, device, sent) => {
      if (!isActive(device)) throw new Refusal("no-access", 401);
      return handler(request, device, sent);
    });
  const drop = (devices: Device[]) => {
    for (const { id } of devices) sync.disconnect(id);
  };
  const done = (device: Device) => {
    sync.announce(device.family);
    return answer(session(device.id));
  };

  /** What this device may know now. A device that waits learns nothing about the family. */
  function session(id: string) {
    const device = families.device(id);
    if (!device) return { state: "none" };
    if (!isActive(device)) return { state: device.state };
    const family = families.get(device.family);
    const isHead = family.head === device.member;
    const devices = families.activeDevices(family.id).map((other) => ({
      id: other.id,
      member: other.member,
      label: other.label,
      seenAt: other.seen_at,
      online: sync.isOnline(other.id),
    }));
    const requests = isHead ? families.requests(family.id) : [];
    const invite = isHead ? families.currentInvite(device) : null;
    return {
      state: "active",
      family: { id: family.id, name: family.name, head: family.head },
      device: device.id,
      member: device.member,
      name: device.asked_name ?? "",
      devices,
      requests: requests.map((other) => ({ id: other.id, name: other.asked_name })),
      invite: invite && { code: invite.code, expiresIn: invite.expires_at - Date.now() },
    };
  }

  return {
    "/api/session": {
      GET: (request: BunRequest) => {
        const key = request.cookies.get(COOKIE);
        const device = key ? families.byKey(key) : null;
        if (!key || !device) return answer({ state: "none" });
        if (isActive(device)) giveKey(request, key);
        return answer(session(device.id));
      },
    },

    "/api/join": {
      POST: (request: BunRequest) =>
        guard(request, async () => {
          const { code } = parse(await request.bytes());
          if (typeof code !== "string" || !/^\d{6}$/.test(code)) {
            throw new Refusal("wrong-code", 400);
          }
          // Someone who opened the app twice does not leave a second request behind.
          const before = deviceOf(request, families);
          const key = families.enter(code, labelOf(request));
          if (before) families.cancel(before);
          giveKey(request, key);
          const device = families.byKey(key);
          if (device) sync.announce(device.family);
          return answer({ state: "entered" });
        }),
      DELETE: known((request, device) => {
        families.cancel(device);
        giveKey(request, "", 0);
        sync.announce(device.family);
        return answer({ state: "none" });
      }),
    },

    "/api/join/name": {
      POST: known((_, device, sent) => {
        if (!isPending(device)) throw new Refusal("not-found", 404);
        const { name, same } = parse(sent);
        const asked = typeof name === "string" ? name.trim().slice(0, MAX_PERSON) : "";
        if (device.invited_by) {
          families.ask(device, asked);
          return done(device);
        }
        // The admin vouches for this device, so it may learn that the name is taken.
        const [namesake] = asked ? sync.namesakes(device.family, asked) : [];
        if (namesake && typeof same !== "boolean") return answer({ state: "namesake" });
        families.enterByAdmin(device, asked, same === true ? (namesake ?? null) : null);
        return done(device);
      }),
    },

    "/api/invite": {
      POST: active((_, device) => {
        families.invite(device, device.family);
        return done(device);
      }),
    },

    "/api/requests/:id": {
      POST: active((request, device, sent) => {
        const { member } = parse(sent);
        const id = request.params["id"] ?? "";
        families.admit(device, id, typeof member === "string" ? member : null);
        return done(device);
      }),
      DELETE: active((request, device) => {
        families.refuse(device, request.params["id"] ?? "");
        return done(device);
      }),
    },

    "/api/devices/:id": {
      DELETE: active((request, device) => {
        drop([families.revokeDevice(device, request.params["id"] ?? "")]);
        return done(device);
      }),
    },

    "/api/members/:id": {
      DELETE: active((request, device) => {
        drop(families.revokeMember(device, request.params["id"] ?? ""));
        return done(device);
      }),
    },

    "/api/head": {
      POST: active((_, device, sent) => {
        const { member } = parse(sent);
        families.setHead(device, device.family, typeof member === "string" ? member : "");
        return done(device);
      }),
    },

    "/api/photos/:id/:size": {
      GET: (request: BunRequest) => {
        const device = deviceOf(request, families);
        if (!device || !isActive(device)) return refused(new Refusal("no-access", 401));
        const { id = "", size = "" } = request.params;
        const photo = photos.read(device.family, id, size);
        if (!photo) return refused(new Refusal("not-found", 404));
        return new Response(photo.bytes, {
          headers: {
            "content-type": photo.type,
            "x-content-type-options": "nosniff",
            "cross-origin-resource-policy": "same-origin",
            "content-security-policy": "default-src 'none'; sandbox",
            // An id belongs to one photo for ever.
            "cache-control": "private, max-age=31536000, immutable",
          },
        });
      },
      PUT: active((request, device, sent) => {
        const { id = "", size = "" } = request.params;
        photos.save(device.family, id, size, sent);
        sync.announce(device.family, "photos");
        return Response.json({});
      }),
    },
  };
}

/** The device behind a request, whatever its state is. */
export function deviceOf(request: Request, families: Families): Device | null {
  const cookies = new Bun.CookieMap(request.headers.get("cookie") ?? "");
  const key = cookies.get(COOKIE);
  return key ? families.byKey(key) : null;
}

/** Pages of other sites, neighbours on the same domain included, must not act for a person. */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  return origin !== null && URL.parse(origin)?.host === host;
}

async function guard(request: Request, handle: () => Response | Promise<Response>) {
  try {
    if (!isSameOrigin(request)) throw new Refusal("wrong-origin");
    return await handle();
  } catch (error) {
    if (error instanceof Refusal) return refused(error);
    throw error;
  }
}

/** The version tells an old app to update itself before it may sync. */
function answer(state: { state: string }): Response {
  return Response.json({ ...state, version: SCHEMA_VERSION }, { headers: FRESH });
}

function refused({ reason, status }: Refusal): Response {
  return Response.json({ error: reason }, { status, headers: FRESH });
}

function parse(sent: Uint8Array): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(sent));
    if (typeof value === "object" && value !== null) return value as Record<string, unknown>;
  } catch {
    // The same answer as for any other nonsense.
  }
  throw new Refusal("wrong-request", 400);
}

function giveKey(request: BunRequest, key: string, maxAge = COOKIE_AGE) {
  request.cookies.set({
    name: COOKIE,
    value: key,
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    path: "/",
    maxAge,
  });
}

function labelOf(request: Request): string {
  const agent = request.headers.get("user-agent") ?? "";
  return /Mobi|Android|iPhone|iPad/i.test(agent) ? "Телефон" : "Компьютер";
}
