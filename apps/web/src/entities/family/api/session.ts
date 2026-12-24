import { request, Unreachable } from "@/shared/api";

export type FamilyDevice = {
  id: string;
  member: string;
  label: string;
  seenAt: number;
  online: boolean;
};

export type ActiveSession = {
  state: "active";
  family: { id: string; name: string; head: string | null };
  device: string;
  member: string;
  /** The name typed while joining. Later it lives in the shared list. */
  name: string;
  devices: FamilyDevice[];
  /** For the head: devices that have entered the code and not given a name yet. */
  requests: { id: string }[];
  /** With `own` the code is for one more device of the head. */
  invite: { code: string; own: boolean; expiresAt: number } | null;
};

/**
 * What the server knows about this device. `entered`: the code was right, the name comes next.
 * `none`: the server does not know the device.
 */
export type Session = { state: "none" | "entered" | "revoked" } | ActiveSession;

/** `version` is the form of the shared data that the server works with. */
export type SessionReply = Session & { version: number };

const STATES = ["none", "entered", "revoked", "active"];

async function ask(method: string, path: string, body?: unknown): Promise<SessionReply> {
  return read(await request(method, path, body));
}

function read(value: unknown): SessionReply {
  const reply = value as SessionReply;
  if (!STATES.includes(reply.state)) throw new Unreachable("An answer from somebody else");
  // The clocks of the phone and the server may differ, so the server tells only what is left.
  const { invite } = value as { invite?: { expiresIn: number } | null };
  if (!invite) return reply;
  const { expiresIn, ...rest } = invite;
  return { ...reply, invite: { ...rest, expiresAt: Date.now() + expiresIn } } as SessionReply;
}

export const sessionApi = {
  get: () => ask("GET", "/api/session"),
  join: (code: string) => ask("POST", "/api/join", { code }),
  invite: (own: boolean) => ask("POST", own ? "/api/invite/own" : "/api/invite"),
  revokeDevice: (id: string) => ask("DELETE", `/api/devices/${id}`),
  revokeMember: (member: string) => ask("DELETE", `/api/members/${member}`),
  setHead: (member: string) => ask("POST", "/api/head", { member }),
};

/** `same` answers if the person is the member with this name. Returns null when it is not clear. */
export async function introduce(name: string, same?: boolean): Promise<SessionReply | null> {
  const reply = await request("POST", "/api/join/name", { name, same });
  return (reply as { state: string }).state === "namesake" ? null : read(reply);
}
