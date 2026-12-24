/** The server said no, and `reason` tells why. */
export class Refused extends Error {
  readonly reason: string;
  constructor(reason: string) {
    super(reason);
    this.reason = reason;
  }
}

/** No answer from our own server: there is no network, or somebody else has answered. */
export class Unreachable extends Error {}

const TIMEOUT = 15_000;
/** A photo needs more time on a weak network. */
const FILE_TIMEOUT = 60_000;

export async function request(
  method: string,
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<unknown> {
  const { reply, value } = await send(method, path, body, signal).catch((error: unknown) => {
    throw new Unreachable("No answer from the server", { cause: error });
  });
  if (reply.ok) return value;
  const { error } = value as { error?: unknown };
  throw typeof error === "string" ? new Refused(error) : new Unreachable(`Status ${reply.status}`);
}

async function send(method: string, path: string, body: unknown, signal?: AbortSignal) {
  const isFile = body instanceof Blob;
  const patience = AbortSignal.timeout(isFile ? FILE_TIMEOUT : TIMEOUT);
  const reply = await fetch(path, {
    method,
    // A login page of a hotel network or of a proxy is not an answer.
    redirect: "error",
    cache: "no-store",
    signal: signal ? either(patience, signal) : patience,
    ...(body !== undefined && { body: isFile ? body : JSON.stringify(body) }),
  });
  const value: unknown = await reply.json();
  if (typeof value !== "object" || value === null) throw new Error("Not an object");
  return { reply, value };
}

/** AbortSignal.any would do, but phones with Safari 17.3 or Chrome 115 do not have it. */
function either(...signals: AbortSignal[]): AbortSignal {
  const any = new AbortController();
  for (const signal of signals) {
    if (signal.aborted) any.abort(signal.reason);
    else signal.addEventListener("abort", () => any.abort(signal.reason), { once: true });
  }
  return any.signal;
}
