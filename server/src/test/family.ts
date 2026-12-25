import request from 'supertest';
import type { createApp } from '../app.js';

type App = ReturnType<typeof createApp>;

let counter = 0;

/** Registers a new guardian and returns a signed-in agent for them. */
export async function signUpGuardian(app: App) {
  const email = `guardian-${++counter}@example.com`;
  const password = 'correct-horse';
  const agent = request.agent(app);
  const res = await agent
    .post('/api/auth/register')
    .send({ email, password, displayName: 'דנה', accountType: 'PARENT' })
    .expect(201);

  return {
    agent,
    id: res.body.user.id as string,
    /** Adds a child and returns a second device signed in as that child. */
    async addChild(displayName: string) {
      const { body } = await agent
        .post('/api/children')
        .send({ displayName, pin: '1234' })
        .expect(201);
      const child = request.agent(app);
      await child.post('/api/auth/login').send({ email, password }).expect(200);
      await child
        .post('/api/auth/switch')
        .send({ userId: body.child.id, secret: '1234' })
        .expect(200);
      return { agent: child, id: body.child.id as string };
    },
  };
}
