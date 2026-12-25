import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CalendarDay } from '../calendar/day.js';
import { createPrismaClient } from '../db.js';
import type { PrismaClient } from '../generated/prisma/client.js';
import { randomJoinCode } from './joinCode.js';
import { createPrismaClassroomRepository } from './prismaRepository.js';
import type { ClassroomRepository } from './repository.js';

/**
 * Checks the Prisma repository against a real Postgres, so the in-memory fake used by the
 * route tests keeps the same contract. Runs only when TEST_DATABASE_URL is set (`npm run test:db`).
 */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('Prisma classroom repository', () => {
  let prisma: PrismaClient;
  let classrooms: ClassroomRepository;
  let teacherId: string;
  const run = randomUUID();
  const today = '2026-12-22' as CalendarDay;
  const details = { schoolName: 'מכללת ספיר', subject: 'חדו"א 1', group: null };

  const makeUser = async (name: string) =>
    (
      await prisma.user.create({
        data: {
          email: `${name}-${run}@example.com`,
          passwordHash: 'h',
          displayName: name,
          accountType: 'STUDENT',
        },
      })
    ).id;

  const makeClassroom = async () => {
    const classroom = await classrooms.create({
      ...details,
      teacherId,
      joinCode: randomJoinCode(),
    });
    if (classroom === 'taken') throw new Error('setup failed: code taken');
    return classroom;
  };

  beforeAll(async () => {
    if (!url || !new URL(url).pathname.endsWith('_test')) {
      throw new Error('TEST_DATABASE_URL must point to a database whose name ends in _test');
    }
    prisma = createPrismaClient(url);
    classrooms = createPrismaClassroomRepository(prisma);
    teacherId = await makeUser('teacher');
  });

  afterAll(async () => {
    // Classrooms and enrollments go with their users (onDelete: Cascade).
    await prisma?.user.deleteMany({ where: { email: { endsWith: `-${run}@example.com` } } });
    await prisma?.$disconnect();
  });

  it('creates classrooms with unique codes and lists them newest first, with counts', async () => {
    const older = await makeClassroom();
    const newer = await makeClassroom();
    const learner = await makeUser('learner');
    await classrooms.enroll(older.id, learner, today);

    expect(newer).toMatchObject({ teacherId, teacherName: 'teacher', studentCount: 0 });
    expect(newer.joinOpen).toBe(true);
    expect(await classrooms.create({ ...details, teacherId, joinCode: older.joinCode })).toBe(
      'taken',
    );
    const list = await classrooms.listTeaching(teacherId);
    expect(list.map((c) => [c.id, c.studentCount])).toEqual([
      [newer.id, 0],
      [older.id, 1],
    ]);
    expect(await classrooms.countTeaching(teacherId)).toBe(2);
    expect(await classrooms.findByCode(older.joinCode)).toMatchObject({
      id: older.id,
      studentCount: 1,
    });
    expect(await classrooms.findById('no-such-classroom')).toBeNull();
  });

  it('enrolls once, even when two joins race', async () => {
    const classroom = await makeClassroom();
    const learner = await makeUser('racer');

    const [a, b] = await Promise.all([
      classrooms.enroll(classroom.id, learner, today),
      classrooms.enroll(classroom.id, learner, today),
    ]);

    expect([a?.alreadyJoined, b?.alreadyJoined].sort()).toEqual([false, true]);
    expect(a?.joinedAt).toEqual(b?.joinedAt);
    expect(await classrooms.listStudents(classroom.id)).toEqual([
      { id: learner, displayName: 'racer', joinedAt: a?.joinedAt },
    ]);
  });

  it('returns null when the classroom or the learner is gone', async () => {
    const classroom = await makeClassroom();
    expect(await classrooms.enroll(classroom.id, 'no-such-user', today)).toBeNull();
    expect(await classrooms.enroll('no-such-classroom', teacherId, today)).toBeNull();
  });

  it('lists a learner’s classrooms newest join first, with the teacher’s name', async () => {
    const first = await makeClassroom();
    const second = await makeClassroom();
    const learner = await makeUser('student');
    const sibling = await makeUser('sibling');
    await classrooms.enroll(first.id, learner, today);
    await classrooms.enroll(second.id, learner, today);
    await classrooms.enroll(second.id, sibling, today);

    const list = await classrooms.listEnrolled(learner);

    expect(list.map((c) => [c.id, c.teacherName])).toEqual([
      [second.id, 'teacher'],
      [first.id, 'teacher'],
    ]);
    expect(list[0]!.joinedAt.getTime()).toBeGreaterThanOrEqual(list[1]!.joinedAt.getTime());
    expect(
      (await classrooms.findEnrollments(second.id, [learner, sibling, teacherId]))
        .map((e) => e.learnerId)
        .sort(),
    ).toEqual([learner, sibling].sort());
    expect(await classrooms.findEnrollments(first.id, [])).toEqual([]);
    expect((await classrooms.listStudents(second.id)).map((s) => s.displayName)).toEqual([
      'student',
      'sibling',
    ]);
  });

  it('updates, renews the code, and deletes with the enrollments', async () => {
    const classroom = await makeClassroom();
    const other = await makeClassroom();
    const learner = await makeUser('leaver');
    await classrooms.enroll(classroom.id, learner, today);

    expect(await classrooms.update(classroom.id, { joinOpen: false, group: 'א' })).toMatchObject({
      joinOpen: false,
      group: 'א',
      studentCount: 1,
    });
    expect(await classrooms.update('no-such-classroom', { joinOpen: true })).toBeNull();
    expect(await classrooms.setCode(classroom.id, other.joinCode)).toBe('taken');
    expect(await classrooms.setCode('no-such-classroom', randomJoinCode())).toBeNull();
    const fresh = randomJoinCode();
    expect(await classrooms.setCode(classroom.id, fresh)).toMatchObject({ joinCode: fresh });
    expect(await classrooms.findByCode(classroom.joinCode)).toBeNull();

    expect(await classrooms.unenroll(classroom.id, learner)).toBe(true);
    expect(await classrooms.unenroll(classroom.id, learner)).toBe(false);
    await classrooms.enroll(classroom.id, learner, today);
    expect(await classrooms.delete(classroom.id)).toBe(true);
    expect(await classrooms.delete(classroom.id)).toBe(false);
    expect(await prisma.enrollment.count({ where: { classroomId: classroom.id } })).toBe(0);
  });
});
