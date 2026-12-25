import {
  FOREIGN_KEY_VIOLATION,
  isPrismaError,
  nullOn,
  RECORD_NOT_FOUND,
  UNIQUE_VIOLATION,
} from '../db/prismaErrors.js';
import type {
  Prisma,
  Classroom as ClassroomRow,
  PrismaClient,
} from '../generated/prisma/client.js';
import type { Classroom, ClassroomRepository } from './repository.js';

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

    // A plain insert, so the primary key tells a new join from a repeated one even when two
    // requests race (an upsert could not say which it did).
    enroll: async (classroomId, learnerId) => {
      try {
        const row = await prisma.enrollment.create({ data: { classroomId, learnerId } });
        return { joinedAt: row.joinedAt, alreadyJoined: false };
      } catch (err) {
        // The classroom or the learner was deleted after the caller read it.
        if (isPrismaError(err, FOREIGN_KEY_VIOLATION)) return null;
        if (!isPrismaError(err, UNIQUE_VIOLATION)) throw err;
      }
      const existing = await prisma.enrollment.findUnique({
        where: { classroomId_learnerId: { classroomId, learnerId } },
      });
      return existing && { joinedAt: existing.joinedAt, alreadyJoined: true };
    },

    findEnrollments: async (classroomId, learnerIds) => {
      if (learnerIds.length === 0) return [];
      return prisma.enrollment.findMany({
        where: { classroomId, learnerId: { in: learnerIds } },
        select: { learnerId: true, joinedAt: true },
      });
    },

    unenroll: async (classroomId, learnerId) => {
      const { count } = await prisma.enrollment.deleteMany({ where: { classroomId, learnerId } });
      return count > 0;
    },
  };
}
