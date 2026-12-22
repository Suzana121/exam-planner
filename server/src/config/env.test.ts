import { describe, expect, it } from 'vitest';
import { loadEnv } from './env.js';

const valid = { DATABASE_URL: 'postgresql://exam:exam@localhost:5432/exam_planner' };

describe('loadEnv', () => {
  it('defaults the port', () => {
    expect(loadEnv(valid).PORT).toBe(4000);
  });

  it('rejects a missing database URL with a readable message', () => {
    expect(() => loadEnv({})).toThrow(/DATABASE_URL/);
  });
});
