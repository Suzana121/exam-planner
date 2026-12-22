import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.js';

export function createPrismaClient(databaseUrl: string): PrismaClient {
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString: databaseUrl,
      // Fail fast instead of hanging when the database host is unreachable.
      connectionTimeoutMillis: 5_000,
    }),
  });
}
