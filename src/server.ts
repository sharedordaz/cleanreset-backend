// Runtime entry point. Application construction is kept in app.ts so tests can create the app without opening a socket.

import { createApp } from "./app";
import { env } from "./config/env";
import { prisma } from "./config/prisma";

const server = createApp().listen(env.PORT, () => {
  console.info(`CleanReset API listening on port ${env.PORT}`);
});

let closing = false;
async function shutdown(signal: string) {
  // Ignore duplicate stop signals so shutdown is not started twice.
  if (closing) return;
  closing = true;
  console.info(`Received ${signal}; shutting down`);

  // Stop accepting connections, then disconnect Prisma before ending the process.
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });

  // A forced exit protects against a database or server shutdown that hangs indefinitely.
  setTimeout(() => process.exit(1), 10_000).unref();
}

// Container and terminal signals both use the same graceful shutdown path.
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
