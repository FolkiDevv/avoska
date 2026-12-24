import { readdirSync, readFileSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { brotliCompressSync } from "node:zlib";

type WebFile = { headers: Record<string, string>; body: Uint8Array; packed?: Uint8Array };

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};
const TEXT = new Set([".html", ".js", ".css", ".json", ".webmanifest", ".svg"]);

/** Everything the page may load comes from this server, so data has no way out to a third party. */
const PAGE_HEADERS = {
  "content-security-policy": [
    "default-src 'self'",
    "img-src 'self' blob: data:",
    "style-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; "),
  "permissions-policy": "camera=(), geolocation=(), microphone=()",
};

/**
 * Serves the built app from memory. Only files found at the start have an address, so a request
 * cannot reach anything else on the disk.
 */
export function webFiles(dir: string): (path: string, request: Request) => Response | undefined {
  const files = new Map<string, WebFile>();
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = join(entry.parentPath, entry.name);
    const path = `/${relative(dir, file).replaceAll("\\", "/")}`;
    files.set(path, readWebFile(file, path));
  }
  const index = files.get("/index.html");
  if (index) files.set("/", index);

  return (path, request) => {
    const file = files.get(path);
    if (!file) return undefined;
    const { headers, body, packed } = file;
    if (request.headers.get("if-none-match") === headers["etag"]) {
      return new Response(null, { status: 304, headers });
    }
    const packs = request.headers.get("accept-encoding")?.includes("br");
    if (!packed || !packs) return new Response(body, { headers });
    return new Response(packed, { headers: { ...headers, "content-encoding": "br" } });
  };
}

function readWebFile(file: string, path: string): WebFile {
  const body = new Uint8Array(readFileSync(file));
  const type = extname(file);
  const headers = {
    "content-type": TYPES[type] ?? "application/octet-stream",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    etag: `"${Bun.hash(body).toString(36)}"`,
    // The build puts a hash of the content into the names of these files.
    "cache-control": path.startsWith("/assets/")
      ? "public, max-age=31536000, immutable"
      : "no-cache",
    ...(TEXT.has(type) && { vary: "accept-encoding" }),
    ...(type === ".html" && PAGE_HEADERS),
  };
  return { headers, body, ...(TEXT.has(type) && { packed: brotliCompressSync(body) }) };
}
