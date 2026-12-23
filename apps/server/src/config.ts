import { resolve } from "node:path";

/** Everything that differs between installations comes from the environment. */
export type Config = {
  port: number;
  /** The database, photos and backups. */
  dataDir: string;
  /** The built web app. */
  webDir: string;
  /** The address people open. Invitations lead there. */
  publicUrl: string;
};

export function readConfig(env: Record<string, string | undefined> = process.env): Config {
  const port = Number(env["PORT"] ?? 3000);
  return {
    port,
    dataDir: resolve(env["DATA_DIR"] ?? "data"),
    webDir: resolve(env["WEB_DIR"] ?? `${import.meta.dir}/../../web/dist`),
    publicUrl: (env["PUBLIC_URL"] ?? `http://localhost:${port}`).replace(/\/+$/, ""),
  };
}
