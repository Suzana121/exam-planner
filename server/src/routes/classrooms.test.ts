import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp, type Services } from '../app.js';
import { MAX_CLASSROOMS_PER_TEACHER, MAX_STUDENTS_PER_CLASSROOM } from '../classrooms/schemas.js';
import { countCalls } from '../test/countCalls.js';
import { signUpGuardian } from '../test/family.js';
import { createTestServices, TEST_TODAY } from '../test/services.js';

type Agent = ReturnType<typeof request.agent>;

let services: Services;
let app: ReturnType<typeof createApp>;

beforeEach(() => {
  services = createTestServices();
  app = createApp(services);
});

/** Builds the app again after a test changed its services. */
function rebuild() {
  app = createApp(services);
}

const details = { schoolName: 'מכללת ספיר', subject: 'חדו"א 1', group: 'קבוצה א' };

async function teacher() {
  return signUpGuardian(app, 'TEACHER');
}

async function createClassroom(agent: Agent, body: object = details) {
  const { body: res } = await agent.post('/api/classrooms').send(body).expect(201);
  return res.classroom as { id: string; joinCode: string };
}

const join = (agent: Agent, code: string, learnerId?: string) =>
  agent.post('/api/classrooms/join').send({ code, learnerId });

describe('creating and listing classrooms', () => {
  it('creates a classroom with a code and lists it, newest first', async () => {
    const t = await teacher();
    const res = await t.agent
      .post('/api/classrooms')
      .send({ ...details, schoolName: '  מכללת ספיר  ' })
      .expect(201);

    expect(res.body).toEqual({
      classroom: {
        id: expect.any(String),
        schoolName: 'מכללת ספיר',
        subject: 'חדו"א 1',
        group: 'קבוצה א',
        joinCode: expect.stringMatching(/^[A-HJ-NP-Z2-9]{6}$/),
        joinOpen: true,
        studentCount: 0,
        createdAt: expect.any(String),
      },
    });
    const second = await createClassroom(t.agent, { schoolName: 'תיכון', subject: 'פיזיקה' });

    const list = await t.agent.get('/api/classrooms').expect(200);
    expect(list.body.teaching.map((c: { id: string }) => c.id)).toEqual([
      second.id,
      res.body.classroom.id,
    ]);
    expect(list.body.teaching[0].group).toBeNull();
    expect(list.body.enrolled).toEqual([]);
  });

  it('checks the details', async () => {
    const t = await teacher();
    const missing = await t.agent.post('/api/classrooms').send({ subject: 'x' }).expect(400);
    expect(missing.body.error).toContain('בית הספר');
    await t.agent
      .post('/api/classrooms')
      .send({ ...details, subject: 'א'.repeat(81) })
      .expect(400);
    const empty = await createClassroom(t.agent, { ...details, group: '   ' });
    expect(empty).toMatchObject({ group: null });
  });

  it('does not let a child profile create a classroom', async () => {
    const family = await signUpGuardian(app);
    const child = await family.addChild('נועה');

    const res = await child.agent.post('/api/classrooms').send(details).expect(403);
    expect(res.body.error).toContain('ילד');
    await request(app).get('/api/classrooms').expect(401);
  });

  it('caps the classrooms a teacher has', async () => {
    const t = await teacher();
    for (let i = 0; i < MAX_CLASSROOMS_PER_TEACHER; i++) {
      await services.classrooms.classrooms.create({
        ...details,
        teacherId: t.id,
        joinCode: `CODE${String(i).padStart(2, 'A')}`,
      });
    }

    const res = await t.agent.post('/api/classrooms').send(details).expect(409);
    expect(res.body.error).toContain(String(MAX_CLASSROOMS_PER_TEACHER));
  });

  it('tries another code when one is taken, and gives up after five', async () => {
    const codes = ['AAAAAA', 'AAAAAA', 'BBBBBB'];
    services.classrooms.randomCode = () => codes.shift() ?? 'AAAAAA';
    rebuild();
    const t = await teacher();

    expect(await createClassroom(t.agent)).toMatchObject({ joinCode: 'AAAAAA' });
    expect(await createClassroom(t.agent)).toMatchObject({ joinCode: 'BBBBBB' });
    const res = await t.agent.post('/api/classrooms').send(details).expect(503);
    expect(res.body.error).toBe('לא הצלחנו ליצור קוד לכיתה. נסו שוב בעוד רגע.');
  });

  it('reads the same number of times for one classroom or many', async () => {
    const t = await teacher();
    const family = await signUpGuardian(app);
    const first = await createClassroom(t.agent);
    await join(family.agent, first.joinCode).expect(200);
    const { classrooms } = services.classrooms;
    const calls = countCalls([classrooms, services.auth.users]);

    calls.reset();
    await t.agent.get('/api/classrooms').expect(200);
    await family.agent.get('/api/classrooms').expect(200);
    const withOne = calls.total();

    for (let i = 0; i < 3; i++) {
      const more = await createClassroom(t.agent);
      await join(family.agent, more.joinCode).expect(200);
    }
    calls.reset();
    await t.agent.get('/api/classrooms').expect(200);
    await family.agent.get('/api/classrooms').expect(200);

    expect(calls.total()).toBe(withOne);
  });
});

describe('joining', () => {
  it('joins with a code typed loosely, once', async () => {
    const t = await teacher();
    const student = await signUpGuardian(app, 'STUDENT');
    const { id, joinCode } = await createClassroom(t.agent);
    const typed = `${joinCode.slice(0, 3).toLowerCase()}-${joinCode.slice(3)} `;

    const first = await join(student.agent, typed).expect(200);
    const again = await join(student.agent, joinCode).expect(200);

    expect(first.body).toEqual({
      classroom: {
        id,
        schoolName: 'מכללת ספיר',
        subject: 'חדו"א 1',
        group: 'קבוצה א',
        teacherName: 'דנה',
        joinedAt: expect.any(String),
      },
      alreadyJoined: false,
    });
    expect(again.body).toEqual({ ...first.body, alreadyJoined: true });
    const list = await student.agent.get('/api/classrooms').expect(200);
    expect(list.body).toEqual({ teaching: [], enrolled: [first.body.classroom] });
  });

  it('explains an unknown code, a closed classroom and the teacher’s own', async () => {
    const t = await teacher();
    const student = await signUpGuardian(app, 'STUDENT');
    const { id, joinCode } = await createClassroom(t.agent);

    const unknown = await join(student.agent, 'ZZZZZZ').expect(404);
    expect(unknown.body.error).toContain('לא מצאנו כיתה');
    const typo = await join(student.agent, 'K0M2QX').expect(400);
    expect(typo.body.error).toBe('קוד כיתה הוא 6 אותיות ומספרים באנגלית, כמו K7M2QX.');
    await join(t.agent, joinCode).expect(409);

    await t.agent.patch(`/api/classrooms/${id}`).send({ joinOpen: false }).expect(200);
    const closed = await join(student.agent, joinCode).expect(403);
    expect(closed.body.error).toBe('ההצטרפות לכיתה הזאת סגורה כרגע. בקשו מהמורה לפתוח אותה.');
  });

  it('lets someone already in "join" a closed classroom again', async () => {
    const t = await teacher();
    const student = await signUpGuardian(app, 'STUDENT');
    const { id, joinCode } = await createClassroom(t.agent);
    await join(student.agent, joinCode).expect(200);
    await t.agent.patch(`/api/classrooms/${id}`).send({ joinOpen: false }).expect(200);

    const res = await join(student.agent, joinCode).expect(200);
    expect(res.body.alreadyJoined).toBe(true);
  });

  it('lets a guardian join for their child, and a child join on their own', async () => {
    const t = await teacher();
    const family = await signUpGuardian(app);
    const noa = await family.addChild('נועה');
    const omer = await family.addChild('עומר');
    const stranger = await signUpGuardian(app);
    const { id, joinCode } = await createClassroom(t.agent);

    await join(family.agent, joinCode, noa.id).expect(200);
    await join(omer.agent, joinCode).expect(200);
    await join(stranger.agent, joinCode, noa.id).expect(404);

    const viaGuardian = await family.agent.get(`/api/classrooms?learnerId=${noa.id}`).expect(200);
    expect(viaGuardian.body.enrolled.map((c: { id: string }) => c.id)).toEqual([id]);
    expect((await family.agent.get('/api/classrooms').expect(200)).body.enrolled).toEqual([]);
    const { body } = await t.agent.get(`/api/classrooms/${id}`).expect(200);
    expect(body.students).toEqual([
      { id: noa.id, displayName: 'נועה', joinedAt: expect.any(String) },
      { id: omer.id, displayName: 'עומר', joinedAt: expect.any(String) },
    ]);
    expect(body.classroom.studentCount).toBe(2);
  });

  it('caps the students of a classroom, but not for those already in', async () => {
    const t = await teacher();
    const student = await signUpGuardian(app, 'STUDENT');
    const late = await signUpGuardian(app, 'STUDENT');
    const { id, joinCode } = await createClassroom(t.agent);
    await join(student.agent, joinCode).expect(200);
    const { users } = services.auth;
    const { classrooms } = services.classrooms;
    for (let i = 1; i < MAX_STUDENTS_PER_CLASSROOM; i++) {
      const filler = await users.createAdult({
        email: `filler-${i}@example.com`,
        passwordHash: 'h',
        displayName: `ת${i}`,
        accountType: 'STUDENT',
      });
      await classrooms.enroll(id, filler!.id, TEST_TODAY);
    }

    const full = await join(late.agent, joinCode).expect(409);
    expect(full.body.error).toContain(String(MAX_STUDENTS_PER_CLASSROOM));
    expect((await join(student.agent, joinCode).expect(200)).body.alreadyJoined).toBe(true);
  });
});

describe('the join limit', () => {
  const guess = (agent: Agent, i: number) =>
    join(agent, `ZZZZ${'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[i % 32]}A`);

  it('stops a family after 10 wrong codes, and typos do not count', async () => {
    const t = await teacher();
    const family = await signUpGuardian(app);
    const child = await family.addChild('נועה');
    const { joinCode } = await createClassroom(t.agent);

    for (let i = 0; i < 20; i++) await join(child.agent, 'oops').expect(400);
    for (let i = 0; i < 9; i++) await guess(child.agent, i).expect(404);
    await join(child.agent, joinCode).expect(200); // successes do not count
    await guess(family.agent, 9).expect(404); // the same family

    const blocked = await join(family.agent, joinCode).expect(429);
    expect(blocked.body.error).toBe('היו יותר מדי ניסיונות. חכו רבע שעה ונסו שוב.');
    await join(child.agent, joinCode).expect(429);
    // Another family is not locked out by this one.
    const other = await signUpGuardian(app);
    await join(other.agent, joinCode).expect(200);
  });

  it('counts a closed classroom as a failure', async () => {
    const t = await teacher();
    const student = await signUpGuardian(app, 'STUDENT');
    const { id, joinCode } = await createClassroom(t.agent);
    await t.agent.patch(`/api/classrooms/${id}`).send({ joinOpen: false }).expect(200);

    for (let i = 0; i < 10; i++) await join(student.agent, joinCode).expect(403);
    await join(student.agent, joinCode).expect(429);
  });

  it('also limits per IP, so new accounts do not get fresh guesses', async () => {
    services.classrooms.joinRateLimit.perIp.limit = 3;
    rebuild();
    const first = await signUpGuardian(app, 'STUDENT');
    const second = await signUpGuardian(app, 'STUDENT');

    await guess(first.agent, 0).expect(404);
    await guess(first.agent, 1).expect(404);
    await guess(second.agent, 2).expect(404);
    await guess(second.agent, 3).expect(429);
  });
});

describe('viewing a classroom', () => {
  it('shows the teacher the code and the students, and a learner neither', async () => {
    const t = await teacher();
    const student = await signUpGuardian(app, 'STUDENT');
    const { id, joinCode } = await createClassroom(t.agent);
    await join(student.agent, joinCode).expect(200);

    const asTeacher = await t.agent.get(`/api/classrooms/${id}`).expect(200);
    const asLearner = await student.agent.get(`/api/classrooms/${id}`).expect(200);

    expect(asTeacher.body).toMatchObject({
      role: 'teacher',
      classroom: { id, joinCode, studentCount: 1 },
      students: [{ id: student.id, displayName: 'דנה' }],
    });
    expect(asLearner.body).toEqual({
      role: 'learner',
      learnerId: student.id,
      classroom: {
        id,
        schoolName: 'מכללת ספיר',
        subject: 'חדו"א 1',
        group: 'קבוצה א',
        teacherName: 'דנה',
        joinedAt: expect.any(String),
      },
      assignments: [],
    });
    expect(JSON.stringify(asLearner.body)).not.toContain(joinCode);
  });

  it('shows a guardian the classroom through their child, and strangers nothing', async () => {
    const t = await teacher();
    const family = await signUpGuardian(app);
    const noa = await family.addChild('נועה');
    const stranger = await signUpGuardian(app);
    const { id, joinCode } = await createClassroom(t.agent);
    await join(noa.agent, joinCode).expect(200);

    const viaGuardian = await family.agent.get(`/api/classrooms/${id}`).expect(200);
    expect(viaGuardian.body).toMatchObject({ role: 'learner', learnerId: noa.id });
    expect(viaGuardian.body.classroom).not.toHaveProperty('joinCode');

    const res = await stranger.agent.get(`/api/classrooms/${id}`).expect(404);
    expect(res.body.error).toContain('הכיתה הזאת לא נמצאה');
    await stranger.agent.get('/api/classrooms/no-such-classroom').expect(404);
    await stranger.agent.patch(`/api/classrooms/${id}`).send({ joinOpen: false }).expect(404);
    await noa.agent.patch(`/api/classrooms/${id}`).send({ joinOpen: false }).expect(404);
    await noa.agent.post(`/api/classrooms/${id}/code`).expect(404);
    await family.agent.delete(`/api/classrooms/${id}`).expect(404);
  });

  it('does not list what a guardian teaches when they look at a child', async () => {
    const t = await teacher();
    const noa = await t.addChild('נועה');
    await createClassroom(t.agent);

    const { body } = await t.agent.get(`/api/classrooms?learnerId=${noa.id}`).expect(200);
    expect(body).toEqual({ teaching: [], enrolled: [] });
    // Nor on the child's own profile: a child never teaches, so their list is empty.
    const own = await noa.agent.get('/api/classrooms').expect(200);
    expect(own.body).toEqual({ teaching: [], enrolled: [] });
  });
});

describe('managing a classroom', () => {
  it('edits the details', async () => {
    const t = await teacher();
    const { id } = await createClassroom(t.agent);

    const { body } = await t.agent
      .patch(`/api/classrooms/${id}`)
      .send({ subject: 'חדו"א 2', group: null })
      .expect(200);
    expect(body.classroom).toMatchObject({ subject: 'חדו"א 2', group: null, joinOpen: true });
    await t.agent.patch(`/api/classrooms/${id}`).send({}).expect(400);
  });

  it('renews the code, and the old one stops working', async () => {
    const t = await teacher();
    const student = await signUpGuardian(app, 'STUDENT');
    const { id, joinCode } = await createClassroom(t.agent);

    const { body } = await t.agent.post(`/api/classrooms/${id}/code`).expect(200);
    expect(body.classroom.joinCode).not.toBe(joinCode);
    await join(student.agent, joinCode).expect(404);
    await join(student.agent, body.classroom.joinCode).expect(200);
  });

  it('lets a learner or their guardian leave, and the teacher remove', async () => {
    const t = await teacher();
    const family = await signUpGuardian(app);
    const noa = await family.addChild('נועה');
    const omer = await family.addChild('עומר');
    const student = await signUpGuardian(app, 'STUDENT');
    const { id, joinCode } = await createClassroom(t.agent);
    for (const agent of [noa.agent, omer.agent, student.agent]) {
      await join(agent, joinCode).expect(200);
    }
    const leave = (agent: Agent, learnerId: string) =>
      agent.delete(`/api/classrooms/${id}/students/${learnerId}`);

    await leave(student.agent, noa.id).expect(404); // not theirs
    await leave(omer.agent, noa.id).expect(404); // a sibling
    await leave(noa.agent, noa.id).expect(204);
    await leave(noa.agent, noa.id).expect(404);
    await leave(family.agent, omer.id).expect(204);
    await leave(t.agent, student.id).expect(204);
    const gone = await leave(t.agent, student.id).expect(404);
    expect(gone.body.error).toContain('כבר לא בכיתה');

    const { body } = await t.agent.get(`/api/classrooms/${id}`).expect(200);
    expect(body.students).toEqual([]);
    await student.agent.get(`/api/classrooms/${id}`).expect(404);
  });

  it('deletes a classroom with its enrollments', async () => {
    const t = await teacher();
    const student = await signUpGuardian(app, 'STUDENT');
    const { id, joinCode } = await createClassroom(t.agent);
    await join(student.agent, joinCode).expect(200);

    await t.agent.delete(`/api/classrooms/${id}`).expect(204);

    await t.agent.get(`/api/classrooms/${id}`).expect(404);
    await t.agent.delete(`/api/classrooms/${id}`).expect(404);
    expect((await student.agent.get('/api/classrooms').expect(200)).body.enrolled).toEqual([]);
    await join(student.agent, joinCode).expect(404);
  });
});
