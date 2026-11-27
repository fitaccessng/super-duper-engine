import { app } from "./app.js";
import { env } from "./config/env.js";
import { audit } from "./lib/audit.js";
import { prisma } from "./lib/prisma.js";

const server = app.listen(env.PORT, () => {
  audit("server.started", { port: env.PORT, environment: env.NODE_ENV });
});

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  audit("server.shutdown", { signal });
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

