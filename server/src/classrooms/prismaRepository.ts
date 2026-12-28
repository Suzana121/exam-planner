import {
  FOREIGN_KEY_VIOLATION,
  isPrismaError,
  nullOn,
  RECORD_NOT_FOUND,
  UNIQUE_VIOLATION,
} from '../db/prismaErrors.js';
import { fromDbDate, toDbDate } from '../calendar/day.js';
import { lockRow } from '../db/locks.js';
import type {
  Prisma,
  Assignment as AssignmentRow,
  Classroom as ClassroomRow,
  PrismaClient,
} from '../generated/prisma/client.js';
import type { Assignment, Classroom, ClassroomRepository } from './repository.js';
import { MAX_ASSIGNMENTS_PER_CLASSROOM } from './schemas.js';

/**
 * The teacher's name and the student count, read with the classroom. With
 * `relationLoadStrategy: 'join'` both come in the same SQL query.
 *
 * Every read takes both, though a teacher's list does not show the name and a learner's list
 * does not show the count: one domain `Classroom` keeps the routes and the in-memory twin
 * simple, and the extra join (one teacher row by primary key) or count is cheap.
 */
const withCounts = {
  teacher: { select: { displayName: true } },
  _count: { select: { enrollments: true } },
} satisfies Prisma.ClassroomInclude;
const withCountsQuery = { include: withCounts, relationLoadStrategy: 'join' } as const;

type Row = ClassroomRow & { teacher: { displayName: string }; _count: { enrollments: number } };

function toClassroom({ teacher, _count, ...row }: Row): Classroom {
  return { ...row, teacherName: teacher.displayName, studentCount: _count.enrollments };
}

type Tx = Prisma.TransactionClient;

/**
 * Locks the classroom row (`FOR NO KEY UPDATE`). Every write that reads the members or the
 * assignments to give exams takes it first: sharing, joining, restoring, leaving, and changing
 * the title or date of an assignment or deleting it. So they take turns per classroom, and a
 * learner who joins while a deck is shared gets the exam either way. Answers lock exam rows
 * only and no one locks an exam before a classroom, so this cannot deadlock. False when the
 * classroom is gone.
 */
const lockClassroom = (tx: Tx, id: string) => lockRow(tx, 'Classroom', id);

const assignmentOrder = [
  { examDate: 'desc' },
  { createdAt: 'desc' },
  { id: 'desc' },
] satisfies Prisma.AssignmentOrderByWithRelationInput[];

/**
 * The deck's card count and the teacher's own exam on it (at most one: an exam is unique per
 * deck and owner), in the same SQL query.
 */
const assignmentQuery = (teacherId: string) => ({
  include: {
    deck: {
      select: {
        _count: { select: { cards: true } },
        exams: { where: { ownerId: teacherId }, select: { id: true } },
      },
    },
  } satisfies Prisma.AssignmentInclude,
  relationLoadStrategy: 'join' as const,
});

type AssignmentWithDeck = AssignmentRow & {
  deck: { _count: { cards: number }; exams: { id: string }[] };
};

function toAssignment({ deck, examDate, ...row }: AssignmentWithDeck): Assignment {
  return {
    ...row,
    examDate: fromDbDate(examDate),
    cardCount: deck._count.cards,
    sourceExamId: deck.exams[0]?.id ?? null,
  };
}

/**
 * Gives each learner an exam for each assignment. An exam is unique per deck and owner, so a
 * learner's detached exam on the deck (the share stopped, or they left, and now it is back) is
 * attached again with the assignment's title and date, keeping its progress and daily minutes;
 * learners with no exam on the deck get a new one; an exam attached elsewhere (the same deck
 * shared in another classroom) stays as it is. Learners never include the deck's author: a
 * teacher cannot join their own classroom, and only the author shares a deck.
 */
async function giveExams(tx: Tx, assignments: AssignmentRow[], learnerIds: string[]) {
  if (assignments.length === 0 || learnerIds.length === 0) return;
  for (const { id, deckId, title, examDate } of assignments) {
    await tx.exam.updateMany({
      where: { deckId, ownerId: { in: learnerIds }, assignmentId: null },
      data: { assignmentId: id, title, examDate },
    });
  }
  const create: Prisma.ExamCreateManyInput[] = [];
  for (const { id, deckId, title, examDate, dailyMinutes } of assignments) {
    for (const ownerId of learnerIds) {
      create.push({ ownerId, assignmentId: id, deckId, title, examDate, dailyMinutes });
    }
  }
  // The unique (deckId, ownerId) index skips every learner who already has an exam on the deck.
  await tx.exam.createMany({ data: create, skipDuplicates: true });
}

export function createPrismaClassroomRepository(prisma: PrismaClient): ClassroomRepository {
  const findOne = async (where: Prisma.ClassroomWhereUniqueInput) => {
    const row = await prisma.classroom.findUnique({ where, ...withCountsQuery });
    return row ? toClassroom(row) : null;
  };

  return {
    listTeaching: async (teacherId) => {
      const rows = await prisma.classroom.findMany({
        where: { teacherId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...withCountsQuery,
      });
      return rows.map(toClassroom);
    },

    countTeaching: (teacherId) => prisma.classroom.count({ where: { teacherId } }),

    listEnrolled: async (learnerId) => {
      const rows = await prisma.enrollment.findMany({
        where: { learnerId },
        orderBy: [{ joinedAt: 'desc' }, { classroomId: 'desc' }],
        // Nested, so the strategy goes on the outer query.
        include: { classroom: { include: withCounts } },
        relationLoadStrategy: 'join',
      });
      return rows.map(({ classroom, joinedAt }) => ({ ...toClassroom(classroom), joinedAt }));
    },

    findById: (id) => findOne({ id }),

    findByCode: (joinCode) => findOne({ joinCode }),

    // The unique index decides, so two classrooms never share a code.
    create: async (data) => {
      const row = await nullOn(
        UNIQUE_VIOLATION,
        prisma.classroom.create({ data, ...withCountsQuery }),
      );
      return row ? toClassroom(row) : 'taken';
    },

    update: async (id, data) => {
      const row = await nullOn(
        RECORD_NOT_FOUND,
        prisma.classroom.update({ where: { id }, data, ...withCountsQuery }),
      );
      return row ? toClassroom(row) : null;
    },

    setCode: async (id, joinCode) => {
      try {
        const row = await prisma.classroom.update({
          where: { id },
          data: { joinCode },
          ...withCountsQuery,
        });
        return toClassroom(row);
      } catch (err) {
        if (isPrismaError(err, UNIQUE_VIOLATION)) return 'taken';
        if (isPrismaError(err, RECORD_NOT_FOUND)) return null;
        throw err;
      }
    },

    delete: async (id) => {
      const { count } = await prisma.classroom.deleteMany({ where: { id } });
      return count > 0;
    },

    listStudents: async (classroomId) => {
      const rows = await prisma.enrollment.findMany({
        where: { classroomId },
        orderBy: [{ joinedAt: 'asc' }, { learnerId: 'asc' }],
        select: { joinedAt: true, learner: { select: { id: true, displayName: true } } },
        relationLoadStrategy: 'join',
      });
      return rows.map(({ joinedAt, learner }) => ({ ...learner, joinedAt }));
    },

    enroll: async (classroomId, learnerId, today) => {
      try {
        return await prisma.$transaction(async (tx) => {
          if (!(await lockClassroom(tx, classroomId))) return null;
          // Joins to one classroom take turns on the lock, so this read cannot race another
          // join of the same learner.
          const existing = await tx.enrollment.findUnique({
            where: { classroomId_learnerId: { classroomId, learnerId } },
          });
          if (existing) return { joinedAt: existing.joinedAt, alreadyJoined: true };
          const { joinedAt } = await tx.enrollment.create({ data: { classroomId, learnerId } });
          const open = await tx.assignment.findMany({
            where: { classroomId, examDate: { gte: toDbDate(today) } },
          });
          await giveExams(tx, open, [learnerId]);
          return { joinedAt, alreadyJoined: false };
        });
      } catch (err) {
        // The learner was deleted after the caller read them.
        if (isPrismaError(err, FOREIGN_KEY_VIOLATION)) return null;
        throw err;
      }
    },

    findEnrollments: async (classroomId, learnerIds) => {
      if (learnerIds.length === 0) return [];
      return prisma.enrollment.findMany({
        where: { classroomId, learnerId: { in: learnerIds } },
        select: { learnerId: true, joinedAt: true },
      });
    },

    unenroll: (classroomId, learnerId) =>
      prisma.$transaction(async (tx) => {
        await lockClassroom(tx, classroomId);
        const { count } = await tx.enrollment.deleteMany({ where: { classroomId, learnerId } });
        if (count === 0) return false;
        // The learner keeps their exams and progress, no longer tied to the classroom.
        await tx.exam.updateMany({
          where: { ownerId: learnerId, assignment: { classroomId } },
          data: { assignmentId: null },
        });
        return true;
      }),

    listAssignments: async ({ id, teacherId }) => {
      const rows = await prisma.assignment.findMany({
        where: { classroomId: id },
        orderBy: assignmentOrder,
        ...assignmentQuery(teacherId),
      });
      return rows.map(toAssignment);
    },

    findAssignment: async ({ id: classroomId, teacherId }, id) => {
      const row = await prisma.assignment.findUnique({
        where: { id, classroomId },
        ...assignmentQuery(teacherId),
      });
      return row ? toAssignment(row) : null;
    },

    listLearnerAssignments: async (classroomId, learnerId) => {
      const rows = await prisma.assignment.findMany({
        where: { classroomId },
        orderBy: assignmentOrder,
        select: {
          id: true,
          title: true,
          examDate: true,
          // The learner's exam on the deck (at most one), whichever share it came through.
          deck: { select: { exams: { where: { ownerId: learnerId }, select: { id: true } } } },
        },
        relationLoadStrategy: 'join',
      });
      return rows.map(({ deck, examDate, ...row }) => ({
        ...row,
        examDate: fromDbDate(examDate),
        examId: deck.exams[0]?.id ?? null,
      }));
    },

    createAssignment: async (classroom, { deckId, title, examDate, dailyMinutes }) => {
      try {
        return await prisma.$transaction(async (tx) => {
          if (!(await lockClassroom(tx, classroom.id))) return null;
          const count = await tx.assignment.count({ where: { classroomId: classroom.id } });
          if (count >= MAX_ASSIGNMENTS_PER_CLASSROOM) return 'tooMany' as const;
          const assignment = await tx.assignment.create({
            data: {
              classroomId: classroom.id,
              deckId,
              title,
              dailyMinutes,
              examDate: toDbDate(examDate),
            },
            ...assignmentQuery(classroom.teacherId),
          });
          // Read after the lock: a join that got there first is here, and a later one waits
          // and then finds the assignment.
          const members = await tx.enrollment.findMany({
            where: { classroomId: classroom.id },
            select: { learnerId: true },
          });
          await giveExams(
            tx,
            [assignment],
            members.map((m) => m.learnerId),
          );
          return toAssignment(assignment);
        });
      } catch (err) {
        // [classroomId, deckId]: the deck is already shared with this classroom.
        if (isPrismaError(err, UNIQUE_VIOLATION)) return 'shared';
        // The deck was deleted meanwhile (with its last exam).
        if (isPrismaError(err, FOREIGN_KEY_VIOLATION)) return null;
        throw err;
      }
    },

    updateAssignment: async (classroom, id, { examDate, ...data }) => {
      const where = { id, classroomId: classroom.id };
      const changes = { ...data, ...(examDate && { examDate: toDbDate(examDate) }) };
      const update = (client: Tx | PrismaClient) =>
        nullOn(
          RECORD_NOT_FOUND,
          client.assignment.update({
            where,
            data: changes,
            ...assignmentQuery(classroom.teacherId),
          }),
        );
      // The minutes are only the starting value: no learner's exam changes, so no lock.
      if (changes.title === undefined && changes.examDate === undefined) {
        const row = await update(prisma);
        return row ? toAssignment(row) : null;
      }
      return prisma.$transaction(async (tx) => {
        if (!(await lockClassroom(tx, classroom.id))) return null;
        const row = await update(tx);
        if (!row) return null;
        // The title and the date are the teacher's; the learners' minutes are their own.
        await tx.exam.updateMany({
          where: { assignmentId: id },
          data: { title: changes.title, examDate: changes.examDate },
        });
        return toAssignment(row);
      });
    },

    deleteAssignment: (classroomId, id) =>
      prisma.$transaction(async (tx) => {
        await lockClassroom(tx, classroomId);
        // The learners' exams stay (onDelete: SetNull), on the teacher's deck.
        const { count } = await tx.assignment.deleteMany({ where: { id, classroomId } });
        return count > 0;
      }),

    giveExam: (classroomId, assignmentId, learnerId) =>
      prisma.$transaction(async (tx) => {
        if (!(await lockClassroom(tx, classroomId))) return 'notEnrolled' as const;
        const enrollment = await tx.enrollment.findUnique({
          where: { classroomId_learnerId: { classroomId, learnerId } },
          select: { learnerId: true },
        });
        if (!enrollment) return 'notEnrolled' as const;
        const assignment = await tx.assignment.findUnique({
          where: { id: assignmentId, classroomId },
        });
        if (!assignment) return 'noAssignment' as const;
        const key = { deckId_ownerId: { deckId: assignment.deckId, ownerId: learnerId } };
        const before = await tx.exam.findUnique({
          where: key,
          select: { id: true, assignmentId: true },
        });
        if (before?.assignmentId) return { examId: before.id, created: false };
        await giveExams(tx, [assignment], [learnerId]);
        const { id } = await tx.exam.findUniqueOrThrow({ where: key, select: { id: true } });
        return { examId: id, created: true };
      }),
  };
}
