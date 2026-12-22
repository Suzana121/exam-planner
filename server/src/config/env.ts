import { z } from 'zod';
import { isTimeZone } from '../calendar/day.js';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.url(),
  /** Signs session tokens. Generate one with `openssl rand -base64 48`. */
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  /** The zone whose calendar decides "today" for every learner. */
  APP_TIMEZONE: z
    .string()
    .refine(isTimeZone, 'APP_TIMEZONE must be an IANA time zone, e.g. Asia/Jerusalem')
    .default('Asia/Jerusalem'),
});

export type Env = z.infer<typeof envSchema>;

/** Parses process.env once at startup, so a bad config fails fast with a clear message. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  // API_PORT wins over the generic PORT, which dev tools and hosts may set for other processes.
  const result = envSchema.safeParse({ ...source, PORT: source.API_PORT ?? source.PORT });
  if (!result.success) {
    throw new Error(`Invalid environment variables:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
