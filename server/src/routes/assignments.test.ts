import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp, type Services } from '../app.js';
import { addDays } from '../calendar/day.js';
import { MAX_ASSIGNMENTS_PER_CLASSROOM } from '../classrooms/schemas.js';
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

const examDate = addDays(TEST_TODAY, 14);
const SHARED_ELSEWHERE = 'החומר הזה משותף עם כיתה. הפסיקו לשתף אותו בדף הכיתה, ואז אפשר למחוק.';

async function createExam(agent: Agent, body: object = {}) {
  const { body: res } = await agent
    .post('/api/exams')
    .send({ title: 'גבולות', examDate, dailyMinutes: 15, ...body })
    .expect(201);
  return res.exam.id as string;
}

/** A teacher (named דנה, as every adult in these tests) with a classroom and material. */
async function teacherWithMaterial(cards = 'a – 1\nb – 2') {
  const t = await signUpGuardian(app, 'TEACHER');
  const { body } = await t.agent
    .post('/api/classrooms')
    .send({ schoolName: 'מכללת ספיר', subject: 'חדו"א 1' })
    .expect(201);
  const examId = await createExam(t.agent);
  if (cards) await t.agent.post(`/api/exams/${examId}/cards/import`).send({ text: cards });
  const classroomId = body.classroom.id as string;
  return {
    ...t,
    examId,
    classroomId,
    joinCode: body.classroom.joinCode as string,
    assignments: `/api/classrooms/${classroomId}/assignments`,
  };
}

const join = (agent: Agent, code: string, learnerId?: string) =>
  agent.post('/api/classrooms/join').send({ code, learnerId }).expect(200);

async function share(t: Awaited<ReturnType<typeof teacherWithMaterial>>, body: object = {}) {
  const { body: res } = await t.agent
    .post(t.assignments)
    .send({ examId: t.examId, ...body })
    .expect(201);
  return res.assignment as { id: string };
}

async function student(code: string) {
  const s = await signUpGuardian(app, 'STUDENT');
  await join(s.agent, code);
  return s;
}

/** The learner's exams, as Home lists them. */
const examsOf = async (agent: Agent, learnerId?: string) =>
  (await agent.get('/api/exams').query({ learnerId }).expect(200)).body.exams as {
    id: string;
    title: string;
    examDate: string;
    dailyMinutes: number;
    from: { teacherName: string; assigned: boolean } | null;
  }[];

describe('sharing material with a classroom', () => {
  it('gives every learner an exam, those already in and those who join later', async () => {
    const t = await teacherWithMaterial();
    const early = await student(t.joinCode);

    const res = await t.agent.post(t.assignments).send({ examId: t.examId }).expect(201);
    const late = await student(t.joinCode);

    expect(res.body).toEqual({
      assignment: {
        id: expect.any(String),
        title: 'גבולות',
        examDate,
        dailyMinutes: 15,
        cardCount: 2,
        createdAt: expect.any(String),
        sourceExamId: t.examId,
        daysLeft: 14,
      },
    });
    for (const learner of [early, late]) {
      expect(await examsOf(learner.agent)).toEqual([
        expect.objectContaining({
          title: 'גבולות',
          examDate,
          dailyMinutes: 15,
          cardCount: 2,
          from: { teacherName: 'דנה', assigned: true },
        }),
      ]);
    }
    // The teacher's own exam is still personal material.
    expect((await examsOf(t.agent))[0]!.from).toBeNull();
    const list = await t.agent.get(t.assignments).expect(200);
    expect(list.body).toEqual({ assignments: [res.body.assignment] });
    const page = await t.agent.get(`/api/classrooms/${t.classroomId}`).expect(200);
    expect(page.body.assignments).toEqual([res.body.assignment]);
  });

  it('takes the date and minutes given, and checks them as the exam form does', async () => {
    const t = await teacherWithMaterial();
    const s = await student(t.joinCode);

    const past = await t.agent
      .post(t.assignments)
      .send({ examId: t.examId, examDate: addDays(TEST_TODAY, -1) })
      .expect(400);
    expect(past.body.error).toBe('תאריך המבחן כבר עבר. בחרו את היום או תאריך מאוחר יותר.');
    const minutes = await t.agent
      .post(t.assignments)
      .send({ examId: t.examId, dailyMinutes: 4 })
      .expect(400);
    expect(minutes.body.error).toBe('זמן הלמידה היומי צריך להיות בין 5 ל-60 דקות.');
    const missing = await t.agent.post(t.assignments).send({}).expect(400);
    expect(missing.body.error).toBe('בחרו את החומר שתרצו לשתף מתוך המבחנים שלכם.');

    const later = addDays(TEST_TODAY, 30);
    await share(t, { examDate: later, dailyMinutes: 25 });
    expect(await examsOf(s.agent)).toEqual([
      expect.objectContaining({ examDate: later, dailyMinutes: 25 }),
    ]);
  });

  it('explains material without cards and material already shared', async () => {
    const t = await teacherWithMaterial('');
    const empty = await t.agent.post(t.assignments).send({ examId: t.examId }).expect(409);
    expect(empty.body.error).toBe('בחומר הזה עוד אין כרטיסיות. הוסיפו כרטיסיות ואז שתפו.');

    await t.agent.post(`/api/exams/${t.examId}/cards`).send({ front: 'a', back: '1' }).expect(201);
    await share(t);
    const again = await t.agent.post(t.assignments).send({ examId: t.examId }).expect(409);
    expect(again.body.error).toBe('החומר הזה כבר משותף עם הכיתה.');
  });

  it('shares only the teacher’s own material', async () => {
    const t = await teacherWithMaterial();
    const stranger = await signUpGuardian(app);
    const strangersExam = await createExam(stranger.agent);
    const child = await t.addChild('נועה');
    const childsExam = await createExam(t.agent, { learnerId: child.id });
    await t.agent.post(`/api/exams/${childsExam}/cards`).send({ front: 'a', back: '1' });
    // Another teacher's material, which this teacher studies as a learner.
    const other = await teacherWithMaterial();
    await join(t.agent, other.joinCode);
    await share(other);
    const [assigned] = await examsOf(t.agent).then((list) => list.filter((e) => e.from));

    const notFound = await t.agent.post(t.assignments).send({ examId: strangersExam }).expect(404);
    expect(notFound.body.error).toBe('המבחן הזה לא נמצא. חזרו לרשימת המבחנים ובחרו אותו משם.');
    for (const examId of [assigned!.id, childsExam]) {
      const res = await t.agent.post(t.assignments).send({ examId }).expect(403);
      expect(res.body.error).toBe(
        'אפשר לשתף רק חומר שכתבתם במבחן שלכם. פתחו את המבחן בפרופיל שלכם ונסו שוב.',
      );
    }
  });

  it('lets only the classroom’s teacher see and change its materials', async () => {
    const t = await teacherWithMaterial();
    const s = await student(t.joinCode);
    const { id } = await share(t);
    const ownExam = await createExam(s.agent);

    for (const agent of [s.agent, (await signUpGuardian(app)).agent]) {
      const res = await agent.get(t.assignments).expect(404);
      expect(res.body.error).toBe('הכיתה הזאת לא נמצאה. חזרו לרשימת הכיתות ובחרו אותה משם.');
      await agent.post(t.assignments).send({ examId: ownExam }).expect(404);
      await agent.patch(`${t.assignments}/${id}`).send({ title: 'x' }).expect(404);
      await agent.delete(`${t.assignments}/${id}`).expect(404);
    }
    await request(app).get(t.assignments).expect(401);
  });

  it(`caps a classroom at ${MAX_ASSIGNMENTS_PER_CLASSROOM} materials`, async () => {
    const t = await teacherWithMaterial();
    const { classrooms } = services.classrooms;
    const classroom = { id: t.classroomId, teacherId: t.id };
    for (let i = 0; i < MAX_ASSIGNMENTS_PER_CLASSROOM; i++) {
      const exam = await services.study.exams.create({
        ownerId: t.id,
        title: `חומר ${i}`,
        examDate,
        dailyMinutes: 15,
      });
      await classrooms.createAssignment(classroom, { ...exam, deckId: exam.deckId });
    }

    const res = await t.agent.post(t.assignments).send({ examId: t.examId }).expect(409);
    expect(res.body.error).toContain(String(MAX_ASSIGNMENTS_PER_CLASSROOM));
  });
});

describe('changing and stopping a share', () => {
  it('sends a new title and date to the learners and keeps their own minutes', async () => {
    const t = await teacherWithMaterial();
    const s = await student(t.joinCode);
    const { id } = await share(t);
    const [exam] = await examsOf(s.agent);
    await s.agent.patch(`/api/exams/${exam!.id}`).send({ dailyMinutes: 30 }).expect(200);

    const later = addDays(TEST_TODAY, 40);
    const res = await t.agent
      .patch(`${t.assignments}/${id}`)
      .send({ title: ' גבולות ורציפות ', examDate: later, dailyMinutes: 10 })
      .expect(200);

    expect(res.body.assignment).toMatchObject({
      id,
      title: 'גבולות ורציפות',
      examDate: later,
      dailyMinutes: 10,
    });
    expect(await examsOf(s.agent)).toEqual([
      expect.objectContaining({ title: 'גבולות ורציפות', examDate: later, dailyMinutes: 30 }),
    ]);
  });

  it('checks the changes', async () => {
    const t = await teacherWithMaterial();
    const { id } = await share(t);

    const past = await t.agent
      .patch(`${t.assignments}/${id}`)
      .send({ examDate: addDays(TEST_TODAY, -1) })
      .expect(400);
    expect(past.body.error).toBe('תאריך המבחן כבר עבר. בחרו את היום או תאריך מאוחר יותר.');
    const empty = await t.agent.patch(`${t.assignments}/${id}`).send({}).expect(400);
    expect(empty.body.error).toBe('לא נשלח שום שינוי. ערכו שדה ונסו שוב.');
    await t.agent.patch(`${t.assignments}/${id}`).send({ title: '  ' }).expect(400);
    const gone = await t.agent.patch(`${t.assignments}/nope`).send({ title: 'x' }).expect(404);
    expect(gone.body.error).toBe(
      'החומר הזה כבר לא משותף עם הכיתה. רעננו את הדף כדי לראות את הרשימה העדכנית.',
    );
  });

  it('renames a material whose date has passed when the same date is sent back', async () => {
    const t = await teacherWithMaterial();
    const { id } = await share(t);
    const yesterday = addDays(TEST_TODAY, -1);
    await services.classrooms.classrooms.updateAssignment(
      { id: t.classroomId, teacherId: t.id },
      id,
      { examDate: yesterday },
    );

    const res = await t.agent
      .patch(`${t.assignments}/${id}`)
      .send({ title: 'גבולות, סיכום', examDate: yesterday })
      .expect(200);
    expect(res.body.assignment).toMatchObject({ title: 'גבולות, סיכום', daysLeft: -1 });
    await t.agent
      .patch(`${t.assignments}/${id}`)
      .send({ examDate: addDays(TEST_TODAY, -2) })
      .expect(400);
  });

  it('keeps each learner’s exam and progress when the share stops', async () => {
    const t = await teacherWithMaterial();
    const s = await student(t.joinCode);
    const { id } = await share(t);
    const [exam] = await examsOf(s.agent);
    const { body } = await s.agent.get(`/api/exams/${exam!.id}/cards`).expect(200);
    await s.agent
      .post(`/api/exams/${exam!.id}/reviews`)
      .send({ cardId: body.cards[0].id, grade: 'GOOD', reviewId: randomUUID() })
      .expect(200);

    await t.agent.delete(`${t.assignments}/${id}`).expect(204);
    await t.agent.delete(`${t.assignments}/${id}`).expect(404);

    const [kept] = await examsOf(s.agent);
    expect(kept).toMatchObject({ id: exam!.id, from: { teacherName: 'דנה', assigned: false } });
    const progress = await s.agent.get(`/api/exams/${exam!.id}/progress`).expect(200);
    expect(progress.body.progress.counts).toMatchObject({ total: 2, new: 1 });
    // Detached: still the teacher's cards, but the title and date are the learner's now.
    const detail = await s.agent.get(`/api/exams/${exam!.id}`).expect(200);
    expect(detail.body.exam).toMatchObject({ canEditCards: false, locked: false });
    await s.agent.patch(`/api/exams/${exam!.id}`).send({ title: 'שלי' }).expect(200);
    expect((await t.agent.get(t.assignments).expect(200)).body.assignments).toEqual([]);
  });

  it('keeps the learners’ exams when the classroom is deleted or they leave', async () => {
    const t = await teacherWithMaterial();
    const leaver = await student(t.joinCode);
    const removed = await student(t.joinCode);
    const stays = await student(t.joinCode);
    await share(t);

    await leaver.agent.delete(`/api/classrooms/${t.classroomId}/students/${leaver.id}`).expect(204);
    await t.agent.delete(`/api/classrooms/${t.classroomId}/students/${removed.id}`).expect(204);
    for (const learner of [leaver, removed]) {
      expect((await examsOf(learner.agent))[0]!.from).toEqual({
        teacherName: 'דנה',
        assigned: false,
      });
    }
    expect((await examsOf(stays.agent))[0]!.from?.assigned).toBe(true);

    await t.agent.delete(`/api/classrooms/${t.classroomId}`).expect(204);
    expect((await examsOf(stays.agent))[0]).toMatchObject({
      cardCount: 2,
      from: { teacherName: 'דנה', assigned: false },
    });
  });

  it('attaches a learner’s kept exam again when they rejoin', async () => {
    const t = await teacherWithMaterial();
    const s = await student(t.joinCode);
    await share(t);
    const [exam] = await examsOf(s.agent);
    await s.agent.delete(`/api/classrooms/${t.classroomId}/students/${s.id}`).expect(204);

    await join(s.agent, t.joinCode);

    expect(await examsOf(s.agent)).toEqual([
      expect.objectContaining({
        id: exam!.id,
        from: { teacherName: 'דנה', assigned: true },
      }),
    ]);
  });
});

describe('a learner’s view', () => {
  it('lists the classroom’s materials with the learner’s own exam, and nothing about others', async () => {
    const t = await teacherWithMaterial();
    const s = await student(t.joinCode);
    const classmate = await signUpGuardian(app, 'STUDENT');
    await join(classmate.agent, t.joinCode);
    const { id } = await share(t);
    const [exam] = await examsOf(s.agent);

    const { body } = await s.agent.get(`/api/classrooms/${t.classroomId}`).expect(200);

    expect(body.assignments).toEqual([
      { id, title: 'גבולות', examDate, examId: exam!.id, daysLeft: 14 },
    ]);
    expect(Object.keys(body).sort()).toEqual(['assignments', 'classroom', 'learnerId', 'role']);
    const text = JSON.stringify(body);
    expect(text).not.toContain(classmate.id);
    expect(text).not.toContain(t.joinCode);
    expect(text).not.toContain(t.examId);
  });

  it('shows a deleted exam as null; joining again changes nothing', async () => {
    const t = await teacherWithMaterial();
    const s = await student(t.joinCode);
    const { id } = await share(t);
    const [exam] = await examsOf(s.agent);

    await s.agent.delete(`/api/exams/${exam!.id}`).expect(204);
    const page = await s.agent.get(`/api/classrooms/${t.classroomId}`).expect(200);
    expect(page.body.assignments).toEqual([expect.objectContaining({ id, examId: null })]);
    // The teacher's material is untouched.
    expect((await t.agent.get(t.assignments).expect(200)).body.assignments[0].cardCount).toBe(2);

    const again = await join(s.agent, t.joinCode);
    expect(again.body.alreadyJoined).toBe(true);
    await t.agent.patch(`/api/classrooms/${t.classroomId}`).send({ joinOpen: false }).expect(200);
    expect((await join(s.agent, t.joinCode)).body.alreadyJoined).toBe(true);
    expect(await examsOf(s.agent)).toEqual([]);
  });

  it('does not give a new learner a material whose exam has passed', async () => {
    const t = await teacherWithMaterial();
    const { id } = await share(t);
    await services.classrooms.classrooms.updateAssignment(
      { id: t.classroomId, teacherId: t.id },
      id,
      { examDate: addDays(TEST_TODAY, -1) },
    );

    const s = await student(t.joinCode);

    expect(await examsOf(s.agent)).toEqual([]);
    const page = await s.agent.get(`/api/classrooms/${t.classroomId}`).expect(200);
    expect(page.body.assignments).toEqual([expect.objectContaining({ id, examId: null })]);
  });

  it('gives a guardian’s child the exams when the guardian joins for them', async () => {
    const t = await teacherWithMaterial();
    await share(t);
    const family = await signUpGuardian(app);
    const noa = await family.addChild('נועה');

    await join(family.agent, t.joinCode, noa.id);

    const viaGuardian = await examsOf(family.agent, noa.id);
    expect(viaGuardian).toEqual([
      expect.objectContaining({ from: { teacherName: 'דנה', assigned: true } }),
    ]);
    expect(await examsOf(noa.agent)).toEqual(viaGuardian);
    expect(await examsOf(family.agent)).toEqual([]);
    const page = await family.agent.get(`/api/classrooms/${t.classroomId}`).expect(200);
    expect(page.body).toMatchObject({
      learnerId: noa.id,
      assignments: [{ examId: viaGuardian[0]!.id }],
    });
    const overview = await family.agent.get('/api/overview').expect(200);
    expect(overview.body.children[0].exams[0].from).toEqual({
      teacherName: 'דנה',
      assigned: true,
    });
  });
});

describe('getting a deleted exam back', () => {
  const restore = (agent: Agent, classroomId: string, assignmentId: string, learnerId?: string) =>
    agent
      .post(`/api/classrooms/${classroomId}/assignments/${assignmentId}/exam`)
      .send({ learnerId });

  it('gives the learner a new exam once, then the same one', async () => {
    const t = await teacherWithMaterial();
    const s = await student(t.joinCode);
    const { id } = await share(t);
    const [exam] = await examsOf(s.agent);
    await s.agent.delete(`/api/exams/${exam!.id}`).expect(204);

    const created = await restore(s.agent, t.classroomId, id).expect(201);
    expect(created.body.exam).toEqual({
      id: expect.any(String),
      ownerId: s.id,
      title: 'גבולות',
      examDate,
      dailyMinutes: 15,
      daysLeft: 14,
      from: { teacherName: 'דנה', assigned: true },
    });
    const again = await restore(s.agent, t.classroomId, id).expect(200);
    expect(again.body.exam.id).toBe(created.body.exam.id);
    expect(await examsOf(s.agent)).toHaveLength(1);
    const page = await s.agent.get(`/api/classrooms/${t.classroomId}`).expect(200);
    expect(page.body.assignments[0].examId).toBe(created.body.exam.id);
  });

  it('attaches the learner’s detached exam on the deck instead of making one', async () => {
    const t = await teacherWithMaterial();
    const { body } = await t.agent
      .post('/api/classrooms')
      .send({ schoolName: 'מכללת ספיר', subject: 'חדו"א 1', group: 'ב' })
      .expect(201);
    const s = await student(t.joinCode);
    await join(s.agent, body.classroom.joinCode);
    await share(t);
    const { body: other } = await t.agent
      .post(`/api/classrooms/${body.classroom.id}/assignments`)
      .send({ examId: t.examId })
      .expect(201);
    const [exam] = await examsOf(s.agent);
    // Leaving the classroom whose share the exam came through detaches it.
    await s.agent.delete(`/api/classrooms/${t.classroomId}/students/${s.id}`).expect(204);
    expect((await examsOf(s.agent))[0]!.from?.assigned).toBe(false);

    const res = await restore(s.agent, body.classroom.id, other.assignment.id).expect(201);
    expect(res.body.exam).toMatchObject({ id: exam!.id, from: { assigned: true } });
    expect(await examsOf(s.agent)).toHaveLength(1);
  });

  it('lets a guardian get it back for their child', async () => {
    const t = await teacherWithMaterial();
    const { id } = await share(t);
    const family = await signUpGuardian(app);
    const noa = await family.addChild('נועה');
    await join(family.agent, t.joinCode, noa.id);
    const [exam] = await examsOf(family.agent, noa.id);
    await family.agent.delete(`/api/exams/${exam!.id}`).expect(204);

    await restore(family.agent, t.classroomId, id).expect(404);
    const res = await restore(family.agent, t.classroomId, id, noa.id).expect(201);
    expect(res.body.exam.ownerId).toBe(noa.id);
  });

  it('is only for the classroom’s learners', async () => {
    const t = await teacherWithMaterial();
    const s = await student(t.joinCode);
    const { id } = await share(t);
    const outsider = await signUpGuardian(app, 'STUDENT');

    for (const agent of [outsider.agent, t.agent]) {
      const res = await restore(agent, t.classroomId, id).expect(404);
      expect(res.body.error).toBe('הכיתה הזאת לא נמצאה. חזרו לרשימת הכיתות ובחרו אותה משם.');
    }
    await restore(s.agent, t.classroomId, id, outsider.id).expect(404);
    const gone = await restore(s.agent, t.classroomId, 'nope').expect(404);
    expect(gone.body.error).toBe(
      'החומר הזה כבר לא משותף עם הכיתה. רעננו את הדף כדי לראות את הרשימה העדכנית.',
    );
    await request(app).post(`/api/classrooms/${t.classroomId}/assignments/${id}/exam`).expect(401);
  });
});

describe('one deck in two classrooms', () => {
  it('gives a learner in both one exam', async () => {
    const t = await teacherWithMaterial();
    const { body } = await t.agent
      .post('/api/classrooms')
      .send({ schoolName: 'מכללת ספיר', subject: 'חדו"א 1', group: 'ב' })
      .expect(201);
    const second = `/api/classrooms/${body.classroom.id}/assignments`;
    const s = await student(t.joinCode);
    await join(s.agent, body.classroom.joinCode);

    await share(t);
    await t.agent.post(second).send({ examId: t.examId }).expect(201);

    const exams = await examsOf(s.agent);
    expect(exams).toHaveLength(1);
    // Both classrooms show that one exam; getting it back from either changes nothing.
    for (const classroomId of [t.classroomId, body.classroom.id]) {
      const page = await s.agent.get(`/api/classrooms/${classroomId}`).expect(200);
      expect(page.body.assignments[0].examId).toBe(exams[0]!.id);
      const { id } = page.body.assignments[0];
      await s.agent.post(`/api/classrooms/${classroomId}/assignments/${id}/exam`).expect(200);
    }
  });
});

describe('an assigned exam', () => {
  async function assigned() {
    const t = await teacherWithMaterial();
    const s = await student(t.joinCode);
    await share(t);
    const [exam] = await examsOf(s.agent);
    const { body } = await s.agent.get(`/api/exams/${exam!.id}/cards`).expect(200);
    return { t, s, examId: exam!.id, cardId: body.cards[0].id as string };
  }

  it('tells the page what the learner may change', async () => {
    const { t, s, examId } = await assigned();

    const asLearner = await s.agent.get(`/api/exams/${examId}`).expect(200);
    const asTeacher = await t.agent.get(`/api/exams/${t.examId}`).expect(200);

    expect(asLearner.body.exam).toEqual({
      id: examId,
      ownerId: s.id,
      title: 'גבולות',
      examDate,
      dailyMinutes: 15,
      daysLeft: 14,
      from: { teacherName: 'דנה', assigned: true },
      canEditCards: false,
      locked: true,
    });
    expect(asTeacher.body.exam).toMatchObject({ from: null, canEditCards: true, locked: false });
  });

  it('lets the learner practise but not change the cards', async () => {
    const { s, examId, cardId } = await assigned();
    const path = `/api/exams/${examId}`;

    const add = await s.agent.post(`${path}/cards`).send({ front: 'c', back: '3' }).expect(403);
    expect(add.body.error).toBe(
      'את הכרטיסיות במבחן הזה כתב מישהו אחר, ולכן אי אפשר לשנות אותן מכאן. אפשר לתרגל אותן כרגיל.',
    );
    await s.agent.patch(`${path}/cards/${cardId}`).send({ front: 'x' }).expect(403);
    await s.agent.delete(`${path}/cards/${cardId}`).expect(403);
    await s.agent.post(`${path}/cards/import`).send({ text: 'c – 3' }).expect(403);
    await s.agent.post(`${path}/documents/analyze`).expect(403);
    await s.agent
      .post(`${path}/reviews`)
      .send({ cardId, grade: 'GOOD', reviewId: randomUUID() })
      .expect(200);
  });

  it('keeps the teacher’s title and date, and lets the learner set the minutes', async () => {
    const { s, examId } = await assigned();
    const path = `/api/exams/${examId}`;

    const title = await s.agent.patch(path).send({ title: 'שלי' }).expect(403);
    expect(title.body.error).toBe(
      'את השם ואת התאריך של המבחן הזה קובע/ת דנה. אפשר לשנות כאן רק את זמן הלמידה היומי.',
    );
    await s.agent
      .patch(path)
      .send({ examDate: addDays(TEST_TODAY, 20) })
      .expect(403);
    // The whole form sent back, with only the minutes changed, is fine.
    const res = await s.agent
      .patch(path)
      .send({ title: 'גבולות', examDate, dailyMinutes: 30 })
      .expect(200);
    expect(res.body.exam).toMatchObject({ dailyMinutes: 30, locked: true });
  });

  it('keeps the teacher’s source exam while the material is shared', async () => {
    const { t, s, examId } = await assigned();

    const res = await t.agent.delete(`/api/exams/${t.examId}`).expect(409);
    expect(res.body.error).toBe(SHARED_ELSEWHERE);
    await s.agent.delete(`/api/exams/${examId}`).expect(204);

    const [{ id }] = (await t.agent.get(t.assignments).expect(200)).body.assignments;
    await t.agent.delete(`${t.assignments}/${id}`).expect(204);
    await t.agent.delete(`/api/exams/${t.examId}`).expect(204);
  });

  it('lists the same number of queries for one assigned exam or many', async () => {
    const t = await teacherWithMaterial();
    const s = await student(t.joinCode);
    await share(t);
    const { study, auth, classrooms } = services;
    const calls = countCalls([
      study.exams,
      study.cards,
      study.progress,
      auth.users,
      classrooms.classrooms,
    ]);

    calls.reset();
    await s.agent.get('/api/exams').expect(200);
    const withOne = calls.total();

    for (const title of ['שני', 'שלישי']) {
      const examId = await createExam(t.agent, { title });
      await t.agent.post(`/api/exams/${examId}/cards`).send({ front: 'a', back: '1' });
      await t.agent.post(t.assignments).send({ examId }).expect(201);
    }
    expect(await examsOf(s.agent)).toHaveLength(3);
    calls.reset();
    await s.agent.get('/api/exams').expect(200);

    expect(calls.total()).toBe(withOne);
  });
});

describe("the teacher's view of each student's progress", () => {
  type Grade = 'AGAIN' | 'HARD' | 'GOOD' | 'EASY';
  const answer = (agent: Agent, examId: string, cardId: string, grade: Grade) =>
    agent
      .post(`/api/exams/${examId}/reviews`)
      .send({ cardId, grade, reviewId: randomUUID() })
      .expect(200);

  /** The learner's exam on the shared material, and its cards by front ("a", "b"). */
  async function sharedExam(agent: Agent) {
    const [exam] = (await examsOf(agent)).filter((e) => e.from);
    const { body } = await agent.get(`/api/exams/${exam!.id}/cards`).expect(200);
    const cardIds = Object.fromEntries(
      (body.cards as { id: string; front: string }[]).map((card) => [card.front, card.id]),
    );
    return { examId: exam!.id, cardIds };
  }

  const progressOf = (agent: Agent, t: { assignments: string }, assignmentId: string) =>
    agent.get(`${t.assignments}/${assignmentId}/progress`);

  it('lists every current student with their exam on the material, and the hard cards', async () => {
    const t = await teacherWithMaterial();
    const { id } = await share(t);
    const busy = await student(t.joinCode);
    const idle = await student(t.joinCode);
    const gone = await student(t.joinCode);

    const exam = await sharedExam(busy.agent);
    await answer(busy.agent, exam.examId, exam.cardIds.a!, 'AGAIN');
    await answer(busy.agent, exam.examId, exam.cardIds.a!, 'AGAIN');
    await answer(busy.agent, exam.examId, exam.cardIds.b!, 'GOOD');
    // Practice in the student's own material counts nowhere here.
    const own = await createExam(busy.agent, { title: 'משלי' });
    await busy.agent.post(`/api/exams/${own}/cards/import`).send({ text: 'x – 1' });
    const [ownCard] = (await busy.agent.get(`/api/exams/${own}/cards`)).body.cards;
    await answer(busy.agent, own, ownCard.id, 'AGAIN');

    const deleted = await sharedExam(gone.agent);
    await gone.agent.delete(`/api/exams/${deleted.examId}`).expect(204);

    const res = await progressOf(t.agent, t, id).expect(200);
    const row = (s: { id: string }) =>
      res.body.progress.students.find((r: { id: string }) => r.id === s.id);

    expect(res.body.progress.assignment).toMatchObject({ id, title: 'גבולות', daysLeft: 14 });
    expect(res.body.progress.students.map((r: { id: string }) => r.id)).toEqual(
      [busy, idle, gone].map((s) => s.id),
    );
    expect(row(busy)).toEqual({
      id: busy.id,
      displayName: 'דנה',
      joinedAt: expect.any(String),
      examId: exam.examId,
      readiness: expect.any(Number),
      answeredToday: 3,
      streak: 1,
      lastPracticedOn: TEST_TODAY,
    });
    expect(row(idle)).toMatchObject({
      readiness: 0,
      answeredToday: 0,
      streak: 0,
      lastPracticedOn: null,
    });
    expect(row(gone)).toMatchObject({ examId: null, readiness: null, answeredToday: 0 });
    expect(res.body.progress.hardCards).toEqual([
      { cardId: exam.cardIds.a, front: 'a', back: '1', again: 2, learners: 1 },
    ]);
    expect(res.body.progress.hardFrom).toBe(addDays(TEST_TODAY, -13));
  });

  it('counts the learners behind a hard card, most answers first', async () => {
    const t = await teacherWithMaterial('a – 1\nb – 2\nc – 3');
    const { id } = await share(t);
    const first = await student(t.joinCode);
    const second = await student(t.joinCode);
    for (const s of [first, second]) {
      const exam = await sharedExam(s.agent);
      await answer(s.agent, exam.examId, exam.cardIds.b!, 'AGAIN');
    }
    const exam = await sharedExam(first.agent);
    for (let i = 0; i < 3; i++) await answer(first.agent, exam.examId, exam.cardIds.c!, 'AGAIN');

    const { body } = await progressOf(t.agent, t, id).expect(200);
    expect(
      body.progress.hardCards.map((c: { front: string; again: number; learners: number }) => [
        c.front,
        c.again,
        c.learners,
      ]),
    ).toEqual([
      ['c', 3, 1],
      ['b', 2, 2],
    ]);
  });

  it('leaves out students who left', async () => {
    const t = await teacherWithMaterial();
    const { id } = await share(t);
    const s = await student(t.joinCode);
    await s.agent.delete(`/api/classrooms/${t.classroomId}/students/${s.id}`).expect(204);

    const { body } = await progressOf(t.agent, t, id).expect(200);
    expect(body.progress.students).toEqual([]);
    expect(body.progress.hardCards).toEqual([]);
  });

  it('is for the teacher only, and 404 for a material not shared here', async () => {
    const t = await teacherWithMaterial();
    const { id } = await share(t);
    const s = await student(t.joinCode);
    const stranger = await signUpGuardian(app, 'TEACHER');

    await progressOf(s.agent, t, id).expect(404);
    await progressOf(stranger.agent, t, id).expect(404);
    const unknown = await progressOf(t.agent, t, randomUUID()).expect(404);
    expect(unknown.body.error).toMatch(/כבר לא משותף/);

    // A material shared in the teacher's other classroom is not this classroom's.
    const { body } = await t.agent
      .post('/api/classrooms')
      .send({ schoolName: 'מכללת ספיר', subject: 'חדו"א 2' })
      .expect(201);
    const other = `/api/classrooms/${body.classroom.id}/assignments`;
    const elsewhere = await t.agent.post(other).send({ examId: t.examId }).expect(201);
    await progressOf(t.agent, t, elsewhere.body.assignment.id).expect(404);
  });

  it('makes the same number of queries however many students there are', async () => {
    const t = await teacherWithMaterial();
    const { id } = await share(t);
    const first = await student(t.joinCode);
    const exam = await sharedExam(first.agent);
    await answer(first.agent, exam.examId, exam.cardIds.a!, 'AGAIN');
    const { classrooms } = services.classrooms;
    const { exams, progress } = services.study;
    const calls = countCalls([classrooms, exams, progress]);

    calls.reset();
    await progressOf(t.agent, t, id).expect(200);
    const withOne = calls.total();
    for (let i = 0; i < 3; i++) await student(t.joinCode);
    calls.reset();
    await progressOf(t.agent, t, id).expect(200);

    expect(calls.total()).toBe(withOne);
    // classroom, assignment, students, exams on the deck, progress, answers, hard cards.
    expect(withOne).toBe(7);
  });
});
