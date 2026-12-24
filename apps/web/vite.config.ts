// biome-ignore-all lint/style/noRestrictedImports: the build itself runs in Node, not in the browser
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const WORKER = "sw.js";

/** Tells the service worker which files the app consists of, with a checksum for each of them. */
function precache(): Plugin {
  const checksum = (content: string | Uint8Array) =>
    `sha256-${createHash("sha256").update(content).digest("base64")}`;
  let publicDir = "";
  return {
    name: "avoska-precache",
    apply: "build",
    configResolved: (config) => {
      publicDir = config.publicDir;
    },
    generateBundle: {
      order: "post",
      handler: (_, bundle) => {
        const files: Record<string, string> = {};
        // Folders hold what the app itself never shows, such as the screenshots of the install prompt.
        for (const entry of readdirSync(publicDir, { withFileTypes: true })) {
          if (!entry.isFile()) continue;
          files[`/${entry.name}`] = checksum(readFileSync(join(publicDir, entry.name)));
        }
        for (const [name, output] of Object.entries(bundle)) {
          if (name === WORKER) continue;
          const content = output.type === "chunk" ? output.code : output.source;
          files[name === "index.html" ? "/" : `/${name}`] = checksum(content);
        }
        const worker = bundle[WORKER];
        if (worker?.type !== "chunk") throw new Error("The service worker was not built");
        worker.code = worker.code.replace("__PRECACHE__", JSON.stringify(files));
      },
    },
  };
}

export default defineConfig({
  plugins: [react(), precache()],
  resolve: { tsconfigPaths: true },
  build: {
    // Pictures stay separate files: the service worker keeps them, and the code stays small.
    assetsInlineLimit: 0,
    rolldownOptions: {
      input: { index: "index.html", sw: "src/app/service-worker.ts" },
      output: {
        entryFileNames: ({ name }) => (name === "sw" ? WORKER : "assets/[name]-[hash].js"),
      },
    },
  },
  server: {
    // The server compares Origin with Host, so the proxy leaves both as they are.
    proxy: { "/api": { target: "http://localhost:3000", ws: true } },
  },
});
