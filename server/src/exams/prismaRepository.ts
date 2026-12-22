import { fromDbDate, toDbDate } from '../calendar/day.js';
import { Prisma, type Exam as ExamRow, type PrismaClient } from '../generated/prisma/client.js';
import type { CardRepository, Exam, ExamRepository } from './repository.js';

const RECORD_NOT_FOUND = 'P2025';
const FOREIGN_KEY_VIOLATION = 'P2003';

/** Resolves to null instead of throwing when Prisma reports the given error code. */
async function nullOn<T>(code: string, query: Promise<T>): Promise<T | null> {
  try {
    return await query;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === code) return null;
    throw err;
  }
}

function toExam({ examDate, ...row }: ExamRow): Exam {
  return { ...row, examDate: fromDbDate(examDate) };
}

export function createPrismaExamRepository(prisma: PrismaClient): ExamRepository {
  async function listByOwners(ownerIds: string[]) {
    if (ownerIds.length === 0) return [];
    const rows = await prisma.exam.findMany({
      where: { ownerId: { in: ownerIds } },
      orderBy: [{ examDate: 'asc' }, { createdAt: 'asc' }],
      include: { _count: { select: { cards: true } } },
    });
    return rows.map(({ _count, ...row }) => ({ ...toExam(row), cardCount: _count.cards }));
  }

  return {
    listByOwners,

    findById: async (id) => {
      const row = await prisma.exam.findUnique({ where: { id } });
      return row ? toExam(row) : null;
    },

    create: async ({ examDate, ...data }) =>
      toExam(await prisma.exam.create({ data: { ...data, examDate: toDbDate(examDate) } })),

    update: async (id, { examDate, ...data }) => {
      const row = await nullOn(
        RECORD_NOT_FOUND,
        prisma.exam.update({
          where: { id },
          data: { ...data, ...(examDate && { examDate: toDbDate(examDate) }) },
        }),
      );
      return row ? toExam(row) : null;
    },

    delete: async (id) => {
      const { count } = await prisma.exam.deleteMany({ where: { id } });
      return count > 0;
    },
  };
}

export function createPrismaCardRepository(prisma: PrismaClient): CardRepository {
  return {
    listByExam: (examId) =>
      prisma.card.findMany({ where: { examId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),

    count: (examId) => prisma.card.count({ where: { examId } }),

    create: (examId, card) =>
      nullOn(FOREIGN_KEY_VIOLATION, prisma.card.create({ data: { ...card, examId } })),

    addMany: (examId, pick) =>
      prisma.$transaction(async (tx) => {
        // Locking the exam row makes adds to one exam take turns, so two imports cannot both
        // pass the duplicate check or the card limit. Other exams are not blocked.
        const locked = await tx.$queryRaw<unknown[]>`
          SELECT id FROM "Exam" WHERE id = ${examId} FOR UPDATE`;
        if (locked.length === 0) return null;

        const existing = await tx.card.findMany({
          where: { examId },
          select: { front: true, back: true },
        });
        const cards = pick(existing);
        if (cards.length === 0) return 0;
        // The rows share one createdAt; Prisma generates their cuids in increasing order, so
        // listByExam (createdAt, then id) keeps the order of the file.
        const { count } = await tx.card.createMany({
          data: cards.map(({ front, back }) => ({ front, back, examId })),
        });
        return count;
      }),

    update: (examId, cardId, data) =>
      nullOn(RECORD_NOT_FOUND, prisma.card.update({ where: { id: cardId, examId }, data })),

    delete: async (examId, cardId) => {
      const { count } = await prisma.card.deleteMany({ where: { id: cardId, examId } });
      return count > 0;
    },
  };
}
