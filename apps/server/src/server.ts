export function startServer(port: number) {
  return Bun.serve({
    port,
    routes: { "/health": new Response("ok") },
    fetch: () => new Response("Not found", { status: 404 }),
  });
}
