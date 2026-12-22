import { describe, expect, it } from 'vitest';
import { loadEnv } from './env.js';

const valid = {
  DATABASE_URL: 'postgresql://exam:exam@localhost:5432/exam_planner',
  JWT_SECRET: 'x'.repeat(32),
};

describe('loadEnv', () => {
  it('defaults the port and the environment', () => {
    expect(loadEnv(valid)).toMatchObject({ PORT: 4000, NODE_ENV: 'development' });
  });

  it('defaults the time zone to Israel and rejects unknown zones', () => {
    expect(loadEnv(valid).APP_TIMEZONE).toBe('Asia/Jerusalem');
    expect(() => loadEnv({ ...valid, APP_TIMEZONE: 'Mars/Olympus' })).toThrow(/APP_TIMEZONE/);
  });

  it('prefers API_PORT over PORT', () => {
    expect(loadEnv({ ...valid, PORT: '5173', API_PORT: '4000' }).PORT).toBe(4000);
  });

  it('rejects a missing database URL with a readable message', () => {
    expect(() => loadEnv({ JWT_SECRET: valid.JWT_SECRET })).toThrow(/DATABASE_URL/);
  });

  it('rejects a short JWT secret', () => {
    expect(() => loadEnv({ ...valid, JWT_SECRET: 'too-short' })).toThrow(/JWT_SECRET/);
  });
});
