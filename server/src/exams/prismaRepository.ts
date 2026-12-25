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

/**
 * Who owns the deck. Read with `relationLoadStrategy: 'join'` (preview feature `relationJoins`)
 * so it comes in the same SQL query as the exam; Prisma's default sends a second one.
 */
const withDeckOwner = { deck: { select: { ownerId: true } } } satisfies Prisma.ExamInclude;

function toExam({ examDate, deck, ...row }: ExamRow & { deck: { ownerId: string } }): Exam {
  return { ...row, deckOwnerId: deck.ownerId, examDate: fromDbDate(examDate) };
}

export function createPrismaExamRepository(prisma: PrismaClient): ExamRepository {
  return {
    listByOwners: async (ownerIds) => {
      if (ownerIds.length === 0) return [];
      const rows = await prisma.exam.findMany({
        relationLoadStrategy: 'join',
        where: { ownerId: { in: ownerIds } },
        orderBy: [{ examDate: 'asc' }, { createdAt: 'asc' }],
        // Cards are counted through the deck, still in this one query.
        include: {
          deck: { select: { ...withDeckOwner.deck.select, _count: { select: { cards: true } } } },
        },
      });
      return rows.map((row) => ({ ...toExam(row), cardCount: row.deck._count.cards }));
    },

    findById: async (id) => {
      const row = await prisma.exam.findUnique({
        where: { id },
        include: withDeckOwner,
        relationLoadStrategy: 'join',
      });
      return row ? toExam(row) : null;
    },

    // One nested write: the exam and its personal deck exist together or not at all.
    create: async ({ examDate, ownerId, deckId, ...data }) =>
      toExam(
        await prisma.exam.create({
          data: {
            ...data,
            examDate: toDbDate(examDate),
            owner: { connect: { id: ownerId } },
            deck: deckId ? { connect: { id: deckId } } : { create: { ownerId, title: data.title } },
          },
          include: withDeckOwner,
        }),
      ),

    update: async (id, { examDate, ...data }) => {
      const row = await nullOn(
        RECORD_NOT_FOUND,
        prisma.exam.update({
          where: { id },
          data: { ...data, ...(examDate && { examDate: toDbDate(examDate) }) },
          include: withDeckOwner,
        }),
      );
      return row ? toExam(row) : null;
    },

    delete: (id) =>
      prisma.$transaction(async (tx) => {
        const exam = await nullOn(
          RECORD_NOT_FOUND,
          tx.exam.delete({ where: { id }, select: { deckId: true } }),
        );
        if (!exam) return false;
        // The deck goes too once no exam studies it; its cards cascade with it.
        await tx.deck.deleteMany({ where: { id: exam.deckId, exams: { none: {} } } });
        return true;
      }),
  };
}

export function createPrismaCardRepository(prisma: PrismaClient): CardRepository {
  return {
    listByDeck: (deckId) =>
      prisma.card.findMany({ where: { deckId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),

    count: (deckId) => prisma.card.count({ where: { deckId } }),

    create: (deckId, card) =>
      nullOn(FOREIGN_KEY_VIOLATION, prisma.card.create({ data: { ...card, deckId } })),

    addMany: (deckId, pick) =>
      prisma.$transaction(async (tx) => {
        // Locking the deck row makes adds to one deck take turns, also from different exams on
        // it, so two imports cannot both pass the duplicate check or the card limit.
        const locked = await tx.$queryRaw<unknown[]>`
          SELECT id FROM "Deck" WHERE id = ${deckId} FOR NO KEY UPDATE`;
        if (locked.length === 0) return null;

        const existing = await tx.card.findMany({
          where: { deckId },
          select: { front: true, back: true },
        });
        const cards = pick(existing);
        if (cards.length === 0) return 0;
        // The rows share one createdAt; Prisma generates their cuids in increasing order, so
        // listByDeck (createdAt, then id) keeps the order of the file.
        const { count } = await tx.card.createMany({
          data: cards.map(({ front, back }) => ({ front, back, deckId })),
        });
        return count;
      }),

    update: (deckId, cardId, data) =>
      nullOn(RECORD_NOT_FOUND, prisma.card.update({ where: { id: cardId, deckId }, data })),

    delete: async (deckId, cardId) => {
      const { count } = await prisma.card.deleteMany({ where: { id: cardId, deckId } });
      return count > 0;
    },
  };
}
