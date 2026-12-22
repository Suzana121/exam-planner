import { defineConfig } from 'prisma/config';

try {
  process.loadEnvFile('.env');
} catch {
  // No .env file: rely on variables already set in the environment (CI, hosting).
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // Not env(): that throws when the variable is missing, which would break `prisma generate`
  // during `npm install` on a fresh clone. Commands that need the database still fail clearly.
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
