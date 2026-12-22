import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createPrismaClient } from './db.js';
import { buildServices } from './services.js';

const env = loadEnv();
const prisma = createPrismaClient(env.DATABASE_URL);

const app = createApp(buildServices(env, prisma));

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
