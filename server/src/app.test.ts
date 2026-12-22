import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from './app.js';

describe('GET /api/health', () => {
  it('reports ok when the database answers', async () => {
    const app = createApp({ health: { pingDatabase: async () => {} } });

    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', database: 'up' });
  });

  it('reports 503 when the database is unreachable', async () => {
    const app = createApp({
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
    const app = createApp({ health: { pingDatabase: async () => {} } });

    const res = await request(app).get('/api/nope');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Not found' });
  });
});
