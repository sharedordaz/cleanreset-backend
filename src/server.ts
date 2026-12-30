import { createApp } from "./app";
import { env } from "./config/env";
import { prisma } from "./config/prisma";

const server = createApp().listen(env.PORT, () => {
  console.info(`CleanReset API listening on port ${env.PORT}`);
});

let closing = false;
async function shutdown(signal: string) {
  if (closing) return;
  closing = true;
  console.info(`Received ${signal}; shutting down`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
