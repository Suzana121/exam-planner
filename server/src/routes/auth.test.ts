import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { createTestServices } from '../test/services.js';

const adult = {
  email: 'dana@example.com',
  password: 'correct-horse',
  displayName: 'דנה',
  accountType: 'STUDENT',
};

let app: ReturnType<typeof createApp>;

beforeEach(() => {
  app = createApp(createTestServices());
});

/** A browser-like client that keeps the session cookie between requests. */
async function signedUpAgent() {
  const agent = request.agent(app);
  await agent.post('/api/auth/register').send(adult).expect(201);
  return agent;
}

describe('POST /api/auth/register', () => {
  it('creates an adult, starts a session and never returns the hash', async () => {
    const res = await request(app).post('/api/auth/register').send(adult);

    expect(res.status).toBe(201);
    expect(res.body.user).toEqual({
      id: expect.any(String),
      displayName: 'דנה',
      isChild: false,
      accountType: 'STUDENT',
    });
    expect(res.body.profiles).toEqual([res.body.user]);
    expect(JSON.stringify(res.body)).not.toMatch(/hash/i);

    const cookie = res.headers['set-cookie']?.[0] ?? '';
    expect(cookie).toMatch(/^session=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
  });

  it.each(['STUDENT', 'PUPIL', 'PARENT', 'TEACHER'])('keeps the chosen type %s', async (type) => {
    const agent = request.agent(app);
    await agent
      .post('/api/auth/register')
      .send({ ...adult, accountType: type })
      .expect(201);

    const me = await agent.get('/api/auth/me');

    expect(me.body.user.accountType).toBe(type);
    expect(me.body.profiles[0].accountType).toBe(type);
  });

  it('creates nothing without a type, so the email stays free', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ ...adult, accountType: undefined })
      .expect(400);

    await request(app).post('/api/auth/register').send(adult).expect(201);
  });

  it('normalizes the email, so sign-in is case-insensitive', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ ...adult, email: '  Dana@Example.COM ' })
      .expect(201);

    await request(app).post('/api/auth/login').send(adult).expect(200);
  });

  it('refuses an email that is already registered', async () => {
    await request(app).post('/api/auth/register').send(adult).expect(201);

    const res = await request(app).post('/api/auth/register').send(adult);

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/כבר יש חשבון/);
  });

  it.each([
    [{ ...adult, password: 'short' }, /8 תווים/],
    [{ ...adult, password: 'א'.repeat(40) }, /ארוכה מדי/],
    [{ ...adult, email: 'not-an-email' }, /המייל לא תקינה/],
    [{ ...adult, displayName: '   ' }, /חסר שם/],
    [{ ...adult, accountType: undefined }, /בחרו סוג חשבון/],
    [{ ...adult, accountType: 'ADMIN' }, /בחרו סוג חשבון/],
    [{ ...adult, accountType: 'student' }, /בחרו סוג חשבון/],
    [{}, /בחרו סוג חשבון/],
  ])('rejects invalid input with a Hebrew hint (%#)', async (body, message) => {
    const res = await request(app).post('/api/auth/register').send(body);

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(message);
  });
});

describe('POST /api/auth/login', () => {
  beforeEach(async () => {
    await request(app).post('/api/auth/register').send(adult).expect(201);
  });

  it('starts a session with the right password', async () => {
    const agent = request.agent(app);

    await agent.post('/api/auth/login').send(adult).expect(200);
    const me = await agent.get('/api/auth/me');

    expect(me.status).toBe(200);
    expect(me.body.user.displayName).toBe('דנה');
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .send({ ...adult, password: 'wrong-password' });
    const unknownEmail = await request(app)
      .post('/api/auth/login')
      .send({ ...adult, email: 'nobody@example.com' });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
    expect(wrongPassword.headers['set-cookie']).toBeUndefined();
  });

  it('blocks an IP after too many failed attempts, but successful sign-ins do not count', async () => {
    app = createApp(createTestServices({ rateLimit: { windowMs: 60_000, limit: 2 } }));
    await request(app).post('/api/auth/register').send(adult).expect(201);
    const wrong = { ...adult, password: 'wrong-password' };

    await request(app).post('/api/auth/login').send(adult).expect(200);
    await request(app).post('/api/auth/login').send(wrong).expect(401);
    await request(app).post('/api/auth/login').send(wrong).expect(401);
    const blocked = await request(app).post('/api/auth/login').send(adult);

    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toMatch(/יותר מדי ניסיונות/);
  });
});

describe('GET /api/auth/me and POST /api/auth/logout', () => {
  it('answers 401 without a session', async () => {
    const res = await request(app).get('/api/auth/me');

    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/צריך להתחבר/);
  });

  it('answers 401 for a tampered token', async () => {
    const res = await request(app).get('/api/auth/me').set('Cookie', 'session=not.a.jwt');

    expect(res.status).toBe(401);
  });

  it('ends the session on logout', async () => {
    const agent = await signedUpAgent();

    await agent.post('/api/auth/logout').expect(204);

    await agent.get('/api/auth/me').expect(401);
  });
});

describe('PATCH /api/auth/me', () => {
  it('changes an adult’s type and returns the session', async () => {
    const agent = await signedUpAgent();

    const res = await agent.patch('/api/auth/me').send({ accountType: 'TEACHER' });

    expect(res.status).toBe(200);
    expect(res.body.user.accountType).toBe('TEACHER');
    expect(res.body.profiles[0].accountType).toBe('TEACHER');
    expect((await agent.get('/api/auth/me')).body.user.accountType).toBe('TEACHER');
  });

  it('keeps managing child profiles whatever the type', async () => {
    const agent = await signedUpAgent();
    await agent.patch('/api/auth/me').send({ accountType: 'TEACHER' }).expect(200);

    await agent.post('/api/children').send({ displayName: 'נועה', pin: '1234' }).expect(201);
  });

  it.each([{ accountType: 'ADMIN' }, {}])('rejects a bad type (%j)', async (body) => {
    const agent = await signedUpAgent();

    const res = await agent.patch('/api/auth/me').send(body);

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/בחרו סוג חשבון/);
  });

  it('refuses a child profile, which stays a pupil', async () => {
    const agent = await signedUpAgent();
    const { body } = await agent
      .post('/api/children')
      .send({ displayName: 'נועה', pin: '1234' })
      .expect(201);
    expect(body.child.accountType).toBe('PUPIL');
    await agent
      .post('/api/auth/switch')
      .send({ userId: body.child.id, secret: '1234' })
      .expect(200);

    for (const accountType of ['STUDENT', 'PUPIL']) {
      const res = await agent.patch('/api/auth/me').send({ accountType });
      expect(res.status).toBe(403);
      expect(res.body.error).toMatch(/פרופיל של ילד/);
    }
    expect((await agent.get('/api/auth/me')).body.user.accountType).toBe('PUPIL');
  });

  it('needs a session', async () => {
    await request(app).patch('/api/auth/me').send({ accountType: 'STUDENT' }).expect(401);
  });
});

describe('POST /api/auth/switch', () => {
  async function familyWithChild() {
    const agent = await signedUpAgent();
    const me = await agent.get('/api/auth/me');
    const { body } = await agent
      .post('/api/children')
      .send({ displayName: 'נועה', pin: '1234' })
      .expect(201);
    return { agent, guardianId: me.body.user.id as string, childId: body.child.id as string };
  }

  it('switches to a child with the right PIN and lists the whole family', async () => {
    const { agent, guardianId, childId } = await familyWithChild();

    const res = await agent.post('/api/auth/switch').send({ userId: childId, secret: '1234' });

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: childId, isChild: true, accountType: 'PUPIL' });
    expect(res.body.profiles.map((p: { id: string }) => p.id)).toEqual([guardianId, childId]);
    const me = await agent.get('/api/auth/me');
    expect(me.body.user.id).toBe(childId);
  });

  it('refuses a wrong PIN and keeps the current profile', async () => {
    const { agent, guardianId, childId } = await familyWithChild();

    const res = await agent.post('/api/auth/switch').send({ userId: childId, secret: '9999' });

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/הקוד לא נכון/);
    expect((await agent.get('/api/auth/me')).body.user.id).toBe(guardianId);
  });

  it('needs the guardian password to switch back from a child', async () => {
    const { agent, guardianId, childId } = await familyWithChild();
    await agent.post('/api/auth/switch').send({ userId: childId, secret: '1234' }).expect(200);

    const withPin = await agent
      .post('/api/auth/switch')
      .send({ userId: guardianId, secret: '1234' });
    expect(withPin.status).toBe(403);
    expect(withPin.body.error).toMatch(/הסיסמה לא נכונה/);

    await agent
      .post('/api/auth/switch')
      .send({ userId: guardianId, secret: adult.password })
      .expect(200);
    expect((await agent.get('/api/auth/me')).body.user.id).toBe(guardianId);
  });

  it('does not reach profiles of another family, even with the right PIN', async () => {
    const { childId } = await familyWithChild();
    const stranger = request.agent(app);
    await stranger
      .post('/api/auth/register')
      .send({ ...adult, email: 'other@example.com' })
      .expect(201);

    const res = await stranger.post('/api/auth/switch').send({ userId: childId, secret: '1234' });

    expect(res.status).toBe(404);
  });

  it('is rate limited', async () => {
    app = createApp(createTestServices({ rateLimit: { windowMs: 60_000, limit: 2 } }));
    const { agent, childId } = await familyWithChild();
    const wrong = { userId: childId, secret: '0000' };

    await agent.post('/api/auth/switch').send(wrong).expect(403);
    await agent.post('/api/auth/switch').send(wrong).expect(403);

    await agent.post('/api/auth/switch').send({ userId: childId, secret: '1234' }).expect(429);
  });

  it('counts wrong PINs per family, so a guessing child cannot block sign-in', async () => {
    app = createApp(createTestServices({ rateLimit: { windowMs: 60_000, limit: 1 } }));
    const { agent, childId } = await familyWithChild();

    await agent.post('/api/auth/switch').send({ userId: childId, secret: '0000' }).expect(403);
    await agent.post('/api/auth/switch').send({ userId: childId, secret: '0000' }).expect(429);

    // Same IP, so the same home network: the guardian can still sign in on another device.
    await request(app).post('/api/auth/login').send(adult).expect(200);
  });

  it('needs a session', async () => {
    await request(app).post('/api/auth/switch').send({ userId: 'x', secret: 'y' }).expect(401);
  });
});
