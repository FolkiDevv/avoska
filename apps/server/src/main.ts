import { readConfig } from "./config";
import { startServer } from "./server";

const server = startServer(readConfig());
console.log(`Listening on ${server.url}`);

let stopping = false;
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    // The last edits are still in memory.
    server.stop().then(
      () => process.exit(0),
      (error) => {
        console.error(error);
        process.exit(1);
      },
    );
  });
}
