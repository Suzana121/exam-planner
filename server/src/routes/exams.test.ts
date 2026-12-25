import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { signUpGuardian } from '../test/family.js';
import { createTestServices, TEST_TODAY } from '../test/services.js';

let app: ReturnType<typeof createApp>;

beforeEach(() => {
  app = createApp(createTestServices());
});

const biology = { title: ' מבחן בביולוגיה ', examDate: '2027-01-05', dailyMinutes: 15 };

describe('/api/exams', () => {
  it('creates an exam and lists it with days left and its card count', async () => {
    const { agent, id } = await signUpGuardian(app);

    const created = await agent.post('/api/exams').send(biology).expect(201);
    await agent
      .post(`/api/exams/${created.body.exam.id}/cards`)
      .send({ front: 'תא', back: 'יחידת החיים הקטנה' })
      .expect(201);
    const list = await agent.get('/api/exams').expect(200);

    expect(created.body.exam).toEqual({
      id: expect.any(String),
      ownerId: id,
      title: 'מבחן בביולוגיה',
      examDate: '2027-01-05',
      dailyMinutes: 15,
      daysLeft: 14,
      from: null,
    });
    expect(list.body).toEqual({
      exams: [{ ...created.body.exam, cardCount: 1, readiness: 0, answeredToday: 0 }],
      learner: { streak: 0, answeredToday: 0, week: expect.any(Array) },
    });
  });

  it('lists the nearest exam first', async () => {
    const { agent } = await signUpGuardian(app);
    await agent.post('/api/exams').send({ ...biology, title: 'רחוק', examDate: '2027-03-01' });
    await agent.post('/api/exams').send({ ...biology, title: 'קרוב', examDate: TEST_TODAY });

    const { body } = await agent.get('/api/exams');

    expect(body.exams.map((e: { title: string }) => e.title)).toEqual(['קרוב', 'רחוק']);
    expect(body.exams[0].daysLeft).toBe(0);
  });

  describe('validation', () => {
    it.each([
      [{ examDate: '2026-12-21' }, /כבר עבר/],
      [{ examDate: '2026-02-30' }, /לא תקין/],
      [{ examDate: '05/01/2027' }, /לא תקין/],
      [{ title: '   ' }, /חסר שם/],
      [{ title: 'א'.repeat(101) }, /עד 100/],
      [{ dailyMinutes: 4 }, /בין 5 ל-60/],
      [{ dailyMinutes: 61 }, /בין 5 ל-60/],
      [{ dailyMinutes: 10.5 }, /בין 5 ל-60/],
      [{ dailyMinutes: '15' }, /בין 5 ל-60/],
    ])('rejects %j', async (change, message) => {
      const { agent } = await signUpGuardian(app);

      const res = await agent.post('/api/exams').send({ ...biology, ...change });

      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(message);
    });

    it('rejects a past date and an empty change on edit', async () => {
      const { agent } = await signUpGuardian(app);
      const { body } = await agent.post('/api/exams').send(biology);

      const past = await agent.patch(`/api/exams/${body.exam.id}`).send({ examDate: '2026-01-01' });
      const empty = await agent.patch(`/api/exams/${body.exam.id}`).send({});

      expect(past.status).toBe(400);
      expect(empty.body.error).toMatch(/לא נשלח שום שינוי/);
    });
  });

  it('still edits an exam whose day has passed, as long as the date stays', async () => {
    const services = createTestServices();
    let today = TEST_TODAY;
    services.study.today = () => today;
    const { agent } = await signUpGuardian(createApp(services));
    const { body } = await agent.post('/api/exams').send({ ...biology, examDate: TEST_TODAY });
    today = '2026-12-23' as typeof TEST_TODAY;

    const kept = await agent
      .patch(`/api/exams/${body.exam.id}`)
      .send({ title: 'אחרי המבחן', examDate: TEST_TODAY });

    expect(kept.status).toBe(200);
    expect(kept.body.exam.daysLeft).toBe(-1);
  });

  it('edits and deletes an exam', async () => {
    const { agent } = await signUpGuardian(app);
    const { body } = await agent.post('/api/exams').send(biology);

    const edited = await agent
      .patch(`/api/exams/${body.exam.id}`)
      .send({ title: 'ביולוגיה – בגרות', dailyMinutes: 30 })
      .expect(200);
    await agent.delete(`/api/exams/${body.exam.id}`).expect(204);

    expect(edited.body.exam).toMatchObject({ title: 'ביולוגיה – בגרות', dailyMinutes: 30 });
    await agent.get(`/api/exams/${body.exam.id}`).expect(404);
    expect((await agent.get('/api/exams')).body.exams).toEqual([]);
  });

  it('needs a session', async () => {
    await request(app).get('/api/exams').expect(401);
    await request(app).post('/api/exams').send(biology).expect(401);
  });
});

describe('who can reach an exam', () => {
  async function family() {
    const guardian = await signUpGuardian(app);
    const noa = await guardian.addChild('נועה');
    const yael = await guardian.addChild('יעל');
    return { guardian, noa, yael };
  }

  it('lets a guardian create, list and manage an exam for their own child', async () => {
    const { guardian, noa } = await family();

    const { body } = await guardian.agent
      .post('/api/exams')
      .send({ ...biology, learnerId: noa.id })
      .expect(201);

    // It belongs to the child: on the child's list, not on the guardian's.
    expect((await noa.agent.get('/api/exams')).body.exams).toHaveLength(1);
    expect((await guardian.agent.get('/api/exams')).body.exams).toEqual([]);
    expect((await guardian.agent.get(`/api/exams?learnerId=${noa.id}`)).body.exams[0].id).toBe(
      body.exam.id,
    );
    await guardian.agent.patch(`/api/exams/${body.exam.id}`).send({ dailyMinutes: 10 }).expect(200);
  });

  it('lets the child (the owner) open and edit their exam', async () => {
    const { guardian, noa } = await family();
    const { body } = await guardian.agent
      .post('/api/exams')
      .send({ ...biology, learnerId: noa.id });

    await noa.agent.get(`/api/exams/${body.exam.id}`).expect(200);
    await noa.agent.patch(`/api/exams/${body.exam.id}`).send({ dailyMinutes: 10 }).expect(200);
  });

  it('keeps a child out of a sibling’s exams', async () => {
    const { guardian, noa, yael } = await family();
    const { body } = await guardian.agent
      .post('/api/exams')
      .send({ ...biology, learnerId: noa.id });

    const res = await yael.agent.get(`/api/exams/${body.exam.id}`);

    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/לא נמצא/);
    await yael.agent.get(`/api/exams/${body.exam.id}/cards`).expect(404);
    await yael.agent.delete(`/api/exams/${body.exam.id}`).expect(404);
    await yael.agent.get(`/api/exams?learnerId=${noa.id}`).expect(404);
    await yael.agent
      .post('/api/exams')
      .send({ ...biology, learnerId: noa.id })
      .expect(404);
  });

  it('keeps a child out of the guardian’s exams', async () => {
    const { guardian, noa } = await family();
    const { body } = await guardian.agent.post('/api/exams').send(biology);

    await noa.agent.get(`/api/exams/${body.exam.id}`).expect(404);
    await noa.agent.get(`/api/exams?learnerId=${guardian.id}`).expect(404);
  });

  it('keeps another family out entirely', async () => {
    const { guardian, noa } = await family();
    const stranger = await signUpGuardian(app);
    const { body } = await guardian.agent
      .post('/api/exams')
      .send({ ...biology, learnerId: noa.id });

    await stranger.agent.get(`/api/exams/${body.exam.id}`).expect(404);
    await stranger.agent.patch(`/api/exams/${body.exam.id}`).send({ title: 'x' }).expect(404);
    await stranger.agent.delete(`/api/exams/${body.exam.id}`).expect(404);
    await stranger.agent.get(`/api/exams?learnerId=${noa.id}`).expect(404);
    await stranger.agent
      .post('/api/exams')
      .send({ ...biology, learnerId: noa.id })
      .expect(404);
    await guardian.agent.get(`/api/exams/${body.exam.id}`).expect(200);
  });
});
