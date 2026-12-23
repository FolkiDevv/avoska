import { PHOTO_SIZES } from "@avoska/domain";
import { api, deviceOf, isSameOrigin } from "./api";
import { backupsIn, makeBackup, restoreRequested } from "./backups";
import type { Config } from "./config";
import { openDatabase } from "./database";
import { Families, isActive } from "./families";
import { Photos } from "./photos";
import { type Socket, Sync } from "./sync";
import { webFiles } from "./web-files";

/** How often the server looks if the night work is due. */
const CHORES_INTERVAL = 60 * 60 * 1000;

export function startServer(config: Pick<Config, "port" | "dataDir" | "webDir">) {
  const restored = restoreRequested(config.dataDir);
  if (restored) console.log(`Restored the backup ${restored}`);
  const db = openDatabase(config.dataDir);
  const families = new Families(db);
  const sync = new Sync(db, families);
  const photos = new Photos(db, config.dataDir);
  const file = webFiles(config.webDir);

  /** Once a day, at the first check after midnight or after a start. */
  const chores = () => {
    try {
      const today = new Date().toISOString().slice(0, 10);
      if (backupsIn(config.dataDir).includes(today)) return;
      makeBackup(db, config.dataDir);
      for (const { id } of families.all()) photos.clean(id, sync.usedPhotos(id));
    } catch (error) {
      console.error("The daily work failed", error);
    }
  };
  chores();
  const timer = setInterval(chores, CHORES_INTERVAL);

  const server = Bun.serve<Socket, string>({
    port: config.port,
    maxRequestBodySize: PHOTO_SIZES.full.bytes,
    websocket: sync.websocket,
    routes: {
      "/health": () => {
        db.query("SELECT 1").get();
        return new Response("ok");
      },
      ...api(families, sync, photos),
      "/api/sync": (request, server) => {
        const device = deviceOf(request, families);
        if (!isSameOrigin(request) || !device || !isActive(device)) {
          return new Response(null, { status: 401 });
        }
        if (!Sync.supports(new URL(request.url).searchParams.get("v"))) {
          return new Response(null, { status: 426 });
        }
        const upgraded = server.upgrade(request, { data: { device, request } });
        return upgraded ? undefined : new Response(null, { status: 400 });
      },
    },
    fetch: (request) => {
      const reads = request.method === "GET" || request.method === "HEAD";
      const found = reads && file(new URL(request.url).pathname, request);
      return found || new Response("Not found", { status: 404 });
    },
    error: (error) => {
      console.error(error);
      return new Response("Server error", { status: 500 });
    },
  });

  return {
    url: server.url,
    families,
    sync,
    stop: async () => {
      clearInterval(timer);
      await sync.stop();
      await server.stop(true);
      db.close();
    },
  };
}
