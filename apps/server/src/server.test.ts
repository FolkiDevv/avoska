import { expect, test } from "bun:test";
import { startServer } from "./server";

test("answers the health check and nothing else", async () => {
  await using server = startServer(0);

  expect((await fetch(new URL("/health", server.url))).status).toBe(200);
  expect((await fetch(server.url)).status).toBe(404);
});
