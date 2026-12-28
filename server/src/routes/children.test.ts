import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { createTestServices } from '../test/services.js';

let app: ReturnType<typeof createApp>;

beforeEach(() => {
  app = createApp(createTestServices());
});

async function guardian(email = 'dana@example.com') {
  const agent = request.agent(app);
  const res = await agent
    .post('/api/auth/register')
    .send({ email, password: 'correct-horse', displayName: 'דנה', accountType: 'PARENT' })
    .expect(201);
  return { agent, id: res.body.user.id as string };
}

describe('/api/children', () => {
  it('creates and lists the guardian’s children, oldest first', async () => {
    const { agent } = await guardian();

    const created = await agent.post('/api/children').send({ displayName: ' נועה ', pin: '1234' });
    await agent.post('/api/children').send({ displayName: 'יעל', pin: '5678' }).expect(201);
    const list = await agent.get('/api/children');

    expect(created.status).toBe(201);
    expect(created.body.child).toEqual({
      id: expect.any(String),
      displayName: 'נועה',
      isChild: true,
      accountType: 'PUPIL',
    });
    expect(list.body.children.map((c: { displayName: string }) => c.displayName)).toEqual([
      'נועה',
      'יעל',
    ]);
  });

  it.each(['123', '12345', 'abcd', 1234])('rejects the PIN %j', async (pin) => {
    const { agent } = await guardian();

    const res = await agent.post('/api/children').send({ displayName: 'נועה', pin });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/4 ספרות/);
  });

  it('deletes only the guardian’s own children', async () => {
    const owner = await guardian();
    const other = await guardian('other@example.com');
    const { body } = await owner.agent
      .post('/api/children')
      .send({ displayName: 'נועה', pin: '1234' });

    await other.agent.delete(`/api/children/${body.child.id}`).expect(404);
    expect((await owner.agent.get('/api/children')).body.children).toHaveLength(1);

    await owner.agent.delete(`/api/children/${body.child.id}`).expect(204);
    expect((await owner.agent.get('/api/children')).body.children).toEqual([]);
  });

  it('does not let another guardian list someone else’s children', async () => {
    const owner = await guardian();
    await owner.agent.post('/api/children').send({ displayName: 'נועה', pin: '1234' });
    const other = await guardian('other@example.com');

    expect((await other.agent.get('/api/children')).body.children).toEqual([]);
  });

  it('is closed to a child profile', async () => {
    const { agent } = await guardian();
    const { body } = await agent.post('/api/children').send({ displayName: 'נועה', pin: '1234' });
    await agent
      .post('/api/auth/switch')
      .send({ userId: body.child.id, secret: '1234' })
      .expect(200);

    const res = await agent.get('/api/children');

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/רק ההורה/);
  });

  it('signs out a deleted child at once', async () => {
    const { agent } = await guardian();
    const { body } = await agent.post('/api/children').send({ displayName: 'נועה', pin: '1234' });
    const childDevice = request.agent(app);
    // The same family on a second device: sign in as the guardian, then hand over to the child.
    await childDevice
      .post('/api/auth/login')
      .send({ email: 'dana@example.com', password: 'correct-horse' })
      .expect(200);
    await childDevice
      .post('/api/auth/switch')
      .send({ userId: body.child.id, secret: '1234' })
      .expect(200);

    await agent.delete(`/api/children/${body.child.id}`).expect(204);

    await childDevice.get('/api/auth/me').expect(401);
  });

  it('needs a session', async () => {
    await request(app).get('/api/children').expect(401);
  });
});
