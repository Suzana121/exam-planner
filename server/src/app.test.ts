import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { createTestServices } from './test/services.js';

describe('GET /api/health', () => {
  it('reports ok when the database answers', async () => {
    const app = createApp(createTestServices());

    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', database: 'up' });
  });

  it('reports 503 when the database is unreachable', async () => {
    const app = createApp({
      ...createTestServices(),
      health: {
        pingDatabase: async () => {
          throw new Error('connection refused');
        },
      },
    });

    const res = await request(app).get('/api/health');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'degraded', database: 'down' });
  });
});

describe('unknown API routes', () => {
  it('return a JSON 404', async () => {
    const app = createApp(createTestServices());

    const res = await request(app).get('/api/nope');

    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/לא קיימת/);
  });
});

describe('request bodies', () => {
  it('reject malformed JSON with a 400 instead of a crash', async () => {
    const res = await request(createApp(createTestServices()))
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":');

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/פורמט/);
  });

  it('reject an oversized body with a 413 and a Hebrew hint', async () => {
    const res = await request(createApp(createTestServices()))
      .post('/api/auth/login')
      .send({ email: 'a@example.com', password: 'x'.repeat(20_000) });

    expect(res.status).toBe(413);
    expect(res.body.error).toMatch(/גדולה מדי/);
  });
});
