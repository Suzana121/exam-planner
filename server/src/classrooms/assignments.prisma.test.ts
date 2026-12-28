import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, type CalendarDay } from '../calendar/day.js';
import { createPrismaClient } from '../db.js';
import {
  createPrismaCardRepository,
  createPrismaExamRepository,
} from '../exams/prismaRepository.js';
import type { ExamRepository } from '../exams/repository.js';
import type { PrismaClient } from '../generated/prisma/client.js';
import { gradeCard } from '../scheduler/index.js';
import { createPrismaProgressRepository } from '../study/prismaRepository.js';
import type { ProgressRepository } from '../study/repository.js';
import { createPrismaUserRepository } from '../users/prismaRepository.js';
import { randomJoinCode } from './joinCode.js';
import { createPrismaClassroomRepository } from './prismaRepository.js';
import type { Classroom, ClassroomRepository } from './repository.js';

/**
 * Assignments (stage 7d) against a real Postgres: the exams they create, the classroom lock,
 * and what stays when a share, a classroom or a membership ends. Runs only when
 * TEST_DATABASE_URL is set (`npm run test:db`).
 */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('Prisma assignments', () => {
  let prisma: PrismaClient;
  let classrooms: ClassroomRepository;
  let exams: ExamRepository;
  let progress: ProgressRepository;
  let teacherId: string;
  const run = randomUUID();
  const today = '2026-12-22' as CalendarDay;
  const examDate = addDays(today, 20);
  const emails = { endsWith: `-${run}@example.com` };

  const makeUser = async (name: string) =>
    (
      await prisma.user.create({
        data: {
          email: `${name}-${randomUUID()}-${run}@example.com`,
          passwordHash: 'h',
          displayName: name,
          accountType: 'STUDENT',
        },
      })
    ).id;

  const makeClassroom = async () => {
    const classroom = await classrooms.create({
      schoolName: 'מכללת ספיר',
      subject: 'חדו"א 1',
      group: null,
      teacherId,
      joinCode: randomJoinCode(),
    });
    if (classroom === 'taken') throw new Error('setup failed: code taken');
    return classroom;
  };

  /** The teacher's own exam with two cards: the material. */
  const makeMaterial = async (title = 'גבולות') => {
    const exam = await exams.create({ ownerId: teacherId, title, examDate, dailyMinutes: 15 });
    const cards = createPrismaCardRepository(prisma);
    await cards.create(exam.deckId, { front: 'a', back: '1' });
    await cards.create(exam.deckId, { front: 'b', back: '2' });
    return exam;
  };

  const share = async (classroom: Classroom, deckId: string, date = examDate) => {
    const assignment = await classrooms.createAssignment(classroom, {
      deckId,
      title: 'גבולות',
      examDate: date,
      dailyMinutes: 20,
    });
    if (!assignment || typeof assignment === 'string') throw new Error(`setup: ${assignment}`);
    return assignment;
  };

  const examsOf = (ownerId: string) => exams.listByOwners([ownerId]);

  beforeAll(async () => {
    if (!url || !new URL(url).pathname.endsWith('_test')) {
      throw new Error('TEST_DATABASE_URL must point to a database whose name ends in _test');
    }
    prisma = createPrismaClient(url);
    classrooms = createPrismaClassroomRepository(prisma);
    exams = createPrismaExamRepository(prisma);
    progress = createPrismaProgressRepository(prisma);
    teacherId = await makeUser('teacher');
  });

  afterAll(async () => {
    // Classrooms first (assignments cascade, exams detach), then the learners (their exams
    // cascade), then the teacher: a learner's exam on the teacher's deck restricts the deck's
    // delete, so deleting the teacher first would fail (see CLAUDE.md, stage 7d).
    await prisma?.classroom.deleteMany({ where: { teacherId } });
    await prisma?.user.deleteMany({ where: { email: emails, NOT: { id: teacherId } } });
    await prisma?.user.deleteMany({ where: { email: emails } });
    await prisma?.$disconnect();
  });

  it('gives two learners an exam each on the teacher’s deck', async () => {
    const classroom = await makeClassroom();
    const material = await makeMaterial();
    const [a, b] = [await makeUser('a'), await makeUser('b')];
    await classrooms.enroll(classroom.id, a, today);
    await classrooms.enroll(classroom.id, b, today);

    const assignment = await share(classroom, material.deckId);

    expect(assignment).toMatchObject({
      classroomId: classroom.id,
      title: 'גבולות',
      examDate,
      dailyMinutes: 20,
      cardCount: 2,
      sourceExamId: material.id,
    });
    for (const learner of [a, b]) {
      expect(await examsOf(learner)).toEqual([
        expect.objectContaining({
          ownerId: learner,
          deckId: material.deckId,
          deckOwnerId: teacherId,
          deckOwnerName: 'teacher',
          deckOwnerParentId: null,
          assignmentId: assignment.id,
          title: 'גבולות',
          examDate,
          dailyMinutes: 20,
          cardCount: 2,
        }),
      ]);
    }
    const [examA] = await examsOf(a);
    expect(await classrooms.listLearnerAssignments(classroom.id, a)).toEqual([
      { id: assignment.id, title: 'גבולות', examDate, examId: examA!.id },
    ]);
    expect(await classrooms.listAssignments(classroom)).toEqual([assignment]);
    expect(await classrooms.findAssignment(classroom, assignment.id)).toEqual(assignment);
    expect(await classrooms.findAssignment(classroom, 'no-such')).toBeNull();
    // The teacher's own exam stays personal.
    expect(await exams.findById(material.id)).toMatchObject({ assignmentId: null });
    expect(await classrooms.createAssignment(classroom, { ...assignment, title: 'שוב' })).toBe(
      'shared',
    );
    expect(await classrooms.createAssignment({ ...classroom, id: 'gone' }, assignment)).toBeNull();
  });

  it('sends a new title and date to every learner, but not the daily minutes', async () => {
    const classroom = await makeClassroom();
    const material = await makeMaterial();
    const learner = await makeUser('learner');
    await classrooms.enroll(classroom.id, learner, today);
    const assignment = await share(classroom, material.deckId);
    const [exam] = await examsOf(learner);
    await exams.update(exam!.id, { dailyMinutes: 30 });

    const later = addDays(today, 40);
    const updated = await classrooms.updateAssignment(classroom, assignment.id, {
      title: 'גבולות ורציפות',
      examDate: later,
      dailyMinutes: 10,
    });

    expect(updated).toMatchObject({ title: 'גבולות ורציפות', examDate: later, dailyMinutes: 10 });
    expect(await exams.findById(exam!.id)).toMatchObject({
      title: 'גבולות ורציפות',
      examDate: later,
      dailyMinutes: 30,
    });
    // Only the minutes: no lock and no learner's exam changes.
    expect(
      await classrooms.updateAssignment(classroom, assignment.id, { dailyMinutes: 25 }),
    ).toMatchObject({ title: 'גבולות ורציפות', dailyMinutes: 25, cardCount: 2 });
    expect(await exams.findById(exam!.id)).toMatchObject({ dailyMinutes: 30 });
    expect(await classrooms.updateAssignment(classroom, 'no-such', { title: 'x' })).toBeNull();
    expect(await classrooms.updateAssignment(classroom, 'no-such', { dailyMinutes: 5 })).toBeNull();
    const other = await makeClassroom();
    expect(await classrooms.updateAssignment(other, assignment.id, { title: 'x' })).toBeNull();
    expect(await classrooms.deleteAssignment(other.id, assignment.id)).toBe(false);
  });

  it('gives a learner who joins while a deck is shared the exam, either way round', async () => {
    for (let i = 0; i < 5; i++) {
      const classroom = await makeClassroom();
      const material = await makeMaterial();
      const learner = await makeUser('racer');

      const [assignment] = await Promise.all([
        share(classroom, material.deckId),
        classrooms.enroll(classroom.id, learner, today),
      ]);

      expect((await examsOf(learner)).map((e) => e.assignmentId)).toEqual([assignment.id]);
    }
  });

  it('gives a new member exams for open assignments only; joining again changes nothing', async () => {
    const classroom = await makeClassroom();
    const open = await share(classroom, (await makeMaterial()).deckId);
    const past = await share(classroom, (await makeMaterial('ישן')).deckId, addDays(today, -1));
    const learner = await makeUser('learner');

    await classrooms.enroll(classroom.id, learner, today);
    const [exam] = await examsOf(learner);
    expect(exam).toMatchObject({ assignmentId: open.id });
    expect(await exams.delete(exam!.id)).toBe(true);
    // The deck stays: the teacher's exam and the assignment use it.
    expect(await prisma.deck.count({ where: { id: open.deckId } })).toBe(1);
    expect(await classrooms.listLearnerAssignments(classroom.id, learner)).toEqual([
      expect.objectContaining({ id: open.id, examId: null }),
      expect.objectContaining({ id: past.id, examId: null }),
    ]);

    const again = await classrooms.enroll(classroom.id, learner, today);
    expect(again?.alreadyJoined).toBe(true);
    expect(await examsOf(learner)).toEqual([]);
  });

  it('gives a deleted exam back, once, to an enrolled learner only', async () => {
    const classroom = await makeClassroom();
    const assignment = await share(classroom, (await makeMaterial()).deckId);
    const learner = await makeUser('learner');
    await classrooms.enroll(classroom.id, learner, today);
    const [exam] = await examsOf(learner);
    await exams.delete(exam!.id);

    const given = await classrooms.giveExam(classroom.id, assignment.id, learner);
    expect(given).toEqual({ examId: expect.any(String), created: true });
    const [back] = await examsOf(learner);
    expect(back).toMatchObject({
      id: (given as { examId: string }).examId,
      assignmentId: assignment.id,
      title: 'גבולות',
      dailyMinutes: 20,
    });
    expect(await classrooms.giveExam(classroom.id, assignment.id, learner)).toEqual({
      examId: back!.id,
      created: false,
    });
    expect(await classrooms.giveExam(classroom.id, assignment.id, teacherId)).toBe('notEnrolled');
    expect(await classrooms.giveExam('gone', assignment.id, learner)).toBe('notEnrolled');
    expect(await classrooms.giveExam(classroom.id, 'no-such', learner)).toBe('noAssignment');
    expect(await examsOf(learner)).toHaveLength(1);
  });

  it('gives a learner in two classrooms that share one deck a single exam', async () => {
    const first = await makeClassroom();
    const second = await makeClassroom();
    const material = await makeMaterial();
    const learner = await makeUser('both');
    await classrooms.enroll(first.id, learner, today);
    await classrooms.enroll(second.id, learner, today);

    const a = await share(first, material.deckId);
    const b = await share(second, material.deckId);

    const [exam] = await examsOf(learner);
    expect(await examsOf(learner)).toHaveLength(1);
    expect(exam).toMatchObject({ assignmentId: a.id });
    for (const classroom of [first, second]) {
      const [listed] = await classrooms.listLearnerAssignments(classroom.id, learner);
      expect(listed!.examId).toBe(exam!.id);
    }
    // Leaving the first detaches it; the second classroom's share takes it back.
    await classrooms.unenroll(first.id, learner);
    expect(await classrooms.giveExam(second.id, b.id, learner)).toEqual({
      examId: exam!.id,
      created: true,
    });
    expect(await exams.findById(exam!.id)).toMatchObject({ assignmentId: b.id });
  });

  it('keeps the exam and its progress, detached, when the learner leaves, and attaches it again on rejoining', async () => {
    const classroom = await makeClassroom();
    const material = await makeMaterial();
    const learner = await makeUser('leaver');
    await classrooms.enroll(classroom.id, learner, today);
    const assignment = await share(classroom, material.deckId);
    const [exam] = await examsOf(learner);
    const [card] = await prisma.card.findMany({ where: { deckId: material.deckId } });
    await progress.recordReview(
      {
        examId: exam!.id,
        cardId: card!.id,
        reviewId: randomUUID(),
        grade: 'GOOD',
        reviewedOn: today,
      },
      (current) => gradeCard(current, 'GOOD', { cardId: card!.id, today, examDate }),
    );

    expect(await classrooms.unenroll(classroom.id, learner)).toBe(true);
    expect(await exams.findById(exam!.id)).toMatchObject({
      assignmentId: null,
      deckOwnerId: teacherId,
      deckId: material.deckId,
    });
    expect(await progress.listByExam(exam!.id)).toHaveLength(1);

    await classrooms.enroll(classroom.id, learner, today);
    const [back] = await examsOf(learner);
    expect(back).toMatchObject({ id: exam!.id, assignmentId: assignment.id });
    expect(await progress.listByExam(exam!.id)).toHaveLength(1);
  });

  it('keeps the learners’ exams when the share stops or the classroom is deleted', async () => {
    const classroom = await makeClassroom();
    const first = await share(classroom, (await makeMaterial()).deckId);
    const second = await share(classroom, (await makeMaterial('שני')).deckId);
    const learner = await makeUser('kept');
    await classrooms.enroll(classroom.id, learner, today);
    expect(await examsOf(learner)).toHaveLength(2);

    expect(await classrooms.deleteAssignment(classroom.id, first.id)).toBe(true);
    expect(await classrooms.deleteAssignment(classroom.id, first.id)).toBe(false);
    const afterStop = await examsOf(learner);
    expect(afterStop.map((e) => [e.deckId, e.assignmentId])).toEqual(
      expect.arrayContaining([
        [first.deckId, null],
        [second.deckId, second.id],
      ]),
    );

    expect(await classrooms.delete(classroom.id)).toBe(true);
    const afterDelete = await examsOf(learner);
    expect(afterDelete.map((e) => [e.assignmentId, e.cardCount])).toEqual([
      [null, 2],
      [null, 2],
    ]);
  });

  it('does not let the author delete their exam on a shared deck, and keeps a shared deck', async () => {
    const classroom = await makeClassroom();
    const source = await makeMaterial();
    const learner = await makeUser('learner');
    await classrooms.enroll(classroom.id, learner, today);
    await share(classroom, source.deckId);

    expect(await exams.delete(source.id)).toBe('shared');
    expect(await exams.findById(source.id)).not.toBeNull();

    // Without the author's exam, the learner's is the deck's last: deleting it keeps the deck,
    // which the assignment still uses (Assignment.deckId restricts the delete).
    await prisma.exam.delete({ where: { id: source.id } });
    const [exam] = await examsOf(learner);
    expect(await exams.delete(exam!.id)).toBe(true);
    expect(await prisma.deck.count({ where: { id: source.deckId } })).toBe(1);
  });

  it('deletes an enrolled child profile with its exams; the assignment stays', async () => {
    const users = createPrismaUserRepository(prisma);
    const guardian = await makeUser('guardian');
    const child = await users.createChild({
      parentId: guardian,
      passwordHash: 'h',
      displayName: 'נועה',
    });
    const classroom = await makeClassroom();
    const assignment = await share(classroom, (await makeMaterial()).deckId);
    await classrooms.enroll(classroom.id, child.id, today);
    const [exam] = await examsOf(child.id);

    expect(await users.deleteChild(guardian, child.id)).toBe(true);

    expect(await exams.findById(exam!.id)).toBeNull();
    expect(await classrooms.listStudents(classroom.id)).toEqual([]);
    expect(await classrooms.listAssignments(classroom)).toEqual([
      expect.objectContaining({ id: assignment.id, cardCount: 2 }),
    ]);
  });
});
