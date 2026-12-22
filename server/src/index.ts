import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createPrismaClient } from './db.js';

const env = loadEnv();
const prisma = createPrismaClient(env.DATABASE_URL);

const app = createApp({
  health: {
    pingDatabase: async () => {
      await prisma.$queryRaw`SELECT 1`;
    },
  },
});

const server = app.listen(env.PORT, (err) => {
  if (err) {
    console.error(`Could not start the API on port ${env.PORT}:`, err.message);
    process.exit(1);
  }
  console.log(`API listening on http://localhost:${env.PORT}`);
});

async function shutdown(): Promise<void> {
  server.close();
  await prisma.$disconnect();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
