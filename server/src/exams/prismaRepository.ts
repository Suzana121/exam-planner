import { fromDbDate, toDbDate } from '../calendar/day.js';
import { lockRow } from '../db/locks.js';
import { FOREIGN_KEY_VIOLATION, nullOn, RECORD_NOT_FOUND } from '../db/prismaErrors.js';
import type { Prisma, Exam as ExamRow, PrismaClient } from '../generated/prisma/client.js';
import type { CardRepository, Exam, ExamRepository } from './repository.js';

/**
 * Who wrote the deck, and their guardian (who may edit the cards too). Read with
 * `relationLoadStrategy: 'join'` (preview feature `relationJoins`) so they come in the same SQL
 * query as the exam; Prisma's default sends one more per relation. Card routes need the author
 * as much as the exam pages do, so every read takes it.
 */
const deckOwner = {
  ownerId: true,
  owner: { select: { displayName: true, parentId: true } },
} as const;
const withSource = { deck: { select: deckOwner } } satisfies Prisma.ExamInclude;
// Cards are counted through the deck, in the same query.
const withCardCount = {
  deck: { select: { ...deckOwner, _count: { select: { cards: true } } } },
} satisfies Prisma.ExamInclude;
const withSourceQuery = { include: withSource, relationLoadStrategy: 'join' } as const;

type Row = ExamRow & {
  deck: { ownerId: string; owner: { displayName: string; parentId: string | null } };
};

function toExam({ examDate, deck, ...row }: Row): Exam {
  return {
    ...row,
    deckOwnerId: deck.ownerId,
    deckOwnerName: deck.owner.displayName,
    deckOwnerParentId: deck.owner.parentId,
    examDate: fromDbDate(examDate),
  };
}

export function createPrismaExamRepository(prisma: PrismaClient): ExamRepository {
  return {
    listByOwners: async (ownerIds) => {
      if (ownerIds.length === 0) return [];
      const rows = await prisma.exam.findMany({
        relationLoadStrategy: 'join',
        where: { ownerId: { in: ownerIds } },
        orderBy: [{ examDate: 'asc' }, { createdAt: 'asc' }],
        include: withCardCount,
      });
      return rows.map((row) => ({ ...toExam(row), cardCount: row.deck._count.cards }));
    },

    listOnDeck: async (deckId, ownerIds) => {
      if (ownerIds.length === 0) return [];
      const rows = await prisma.exam.findMany({
        relationLoadStrategy: 'join',
        where: { deckId, ownerId: { in: ownerIds } },
        include: withCardCount,
      });
      return rows.map((row) => ({ ...toExam(row), cardCount: row.deck._count.cards }));
    },

    findById: async (id) => {
      const row = await prisma.exam.findUnique({ where: { id }, ...withSourceQuery });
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
          ...withSourceQuery,
        }),
      ),

    update: async (id, { examDate, ...data }) => {
      const row = await nullOn(
        RECORD_NOT_FOUND,
        prisma.exam.update({
          where: { id },
          data: { ...data, ...(examDate && { examDate: toDbDate(examDate) }) },
          ...withSourceQuery,
        }),
      );
      return row ? toExam(row) : null;
    },

    delete: (id) =>
      prisma.$transaction(async (tx) => {
        const exam = await tx.exam.findUnique({
          where: { id },
          select: { deckId: true, ownerId: true, deck: { select: { ownerId: true } } },
        });
        if (!exam) return false;
        // Only the author's exam can be refused (it is their one exam on the deck). Locking the
        // deck makes this wait for a share in progress (its insert holds a key share on the
        // deck), and makes a share that starts now wait for this delete, so the check and the
        // delete see the same assignments.
        if (exam.ownerId === exam.deck.ownerId) {
          await lockRow(tx, 'Deck', exam.deckId, 'FOR UPDATE');
          const shared = await tx.assignment.findFirst({
            where: { deckId: exam.deckId },
            select: { id: true },
          });
          if (shared) return 'shared';
        }
        const { count } = await tx.exam.deleteMany({ where: { id } });
        if (count === 0) return false;
        // The deck goes too once no exam studies it and no classroom has it; its cards cascade
        // with it. A shared deck stays (Assignment.deckId restricts the delete).
        await tx.deck.deleteMany({
          where: { id: exam.deckId, exams: { none: {} }, assignments: { none: {} } },
        });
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
        if (!(await lockRow(tx, 'Deck', deckId))) return null;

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
