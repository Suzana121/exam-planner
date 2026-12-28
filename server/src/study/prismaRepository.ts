import { fromDbDate, toDbDate } from '../calendar/day.js';
import { isPrismaError, UNIQUE_VIOLATION } from '../db/prismaErrors.js';
import type { CardState, Prisma, PrismaClient } from '../generated/prisma/client.js';
import type { CardProgress } from '../scheduler/index.js';
import type { HardCard, ProgressRepository, RecordedReview, ReviewInput } from './repository.js';

function toProgress(row: CardState): CardProgress {
  return {
    cardId: row.cardId,
    ease: row.ease,
    intervalDays: row.intervalDays,
    dueDate: fromDbDate(row.dueDate),
    reps: row.reps,
    lapses: row.lapses,
    introducedOn: fromDbDate(row.introducedAt),
    lastGrade: row.lastGrade,
    lastReviewedOn: fromDbDate(row.lastReviewedOn),
  };
}

function toRow(progress: CardProgress) {
  return {
    ease: progress.ease,
    intervalDays: progress.intervalDays,
    dueDate: toDbDate(progress.dueDate),
    reps: progress.reps,
    lapses: progress.lapses,
    introducedAt: toDbDate(progress.introducedOn),
    lastGrade: progress.lastGrade,
    lastReviewedOn: toDbDate(progress.lastReviewedOn),
  };
}

export function createPrismaProgressRepository(prisma: PrismaClient): ProgressRepository {
  /**
   * The answer to a review id that is already stored: a duplicate only when it was for this
   * card in this exam, otherwise a conflict (the same card is studied in many exams).
   */
  async function replay(
    tx: Prisma.TransactionClient,
    { reviewId, examId, cardId }: ReviewInput,
  ): Promise<RecordedReview | null> {
    const review = await tx.review.findUnique({ where: { id: reviewId } });
    if (!review) return null;
    const state =
      review.cardId === cardId &&
      review.examId === examId &&
      (await tx.cardState.findUnique({ where: { examId_cardId: { examId, cardId } } }));
    return state
      ? { status: 'duplicate', progress: toProgress(state), grade: review.grade }
      : { status: 'conflict' };
  }

  async function record(...[input, next]: Parameters<ProgressRepository['recordReview']>) {
    const { examId, cardId, reviewId, grade, reviewedOn } = input;
    return prisma.$transaction(async (tx) => {
      // Locks the exam, not the card: one learner's answers take turns, so a double tap cannot
      // read the same state twice, while learners sharing a card never wait on each other.
      // The join checks that the card is in the exam's deck; otherwise it is "not found".
      const locked = await tx.$queryRaw<unknown[]>`
        SELECT e.id FROM "Exam" e JOIN "Card" c ON c."deckId" = e."deckId"
        WHERE e.id = ${examId} AND c.id = ${cardId} FOR NO KEY UPDATE OF e`;
      if (locked.length === 0) return null;

      const seen = await replay(tx, input);
      if (seen) return seen;

      const key = { examId_cardId: { examId, cardId } };
      const current = await tx.cardState.findUnique({ where: key });
      const progress = next(current ? toProgress(current) : null);
      const row = toRow(progress);
      await tx.cardState.upsert({
        where: key,
        create: { cardId, examId, ...row },
        update: row,
      });
      await tx.review.create({
        data: { id: reviewId, cardId, examId, grade, reviewedOn: toDbDate(reviewedOn) },
      });
      return { status: 'recorded', progress, grade } satisfies RecordedReview;
    });
  }

  return {
    listByExam: async (examId) =>
      (await prisma.cardState.findMany({ where: { examId } })).map(toProgress),

    listByExams: async (examIds) => {
      if (examIds.length === 0) return new Map();
      const rows = await prisma.cardState.findMany({ where: { examId: { in: examIds } } });
      const byExam = Map.groupBy(rows, (row) => row.examId);
      return new Map([...byExam].map(([examId, list]) => [examId, list.map(toProgress)]));
    },

    answersByDay: async (examIds, from) => {
      if (examIds.length === 0) return [];
      const rows = await prisma.review.groupBy({
        by: ['examId', 'reviewedOn'],
        where: { examId: { in: examIds }, reviewedOn: { gte: toDbDate(from) } },
        _count: { _all: true },
      });
      return rows.map((row) => ({
        examId: row.examId,
        day: fromDbDate(row.reviewedOn),
        answers: row._count._all,
      }));
    },

    // Raw SQL: Prisma's groupBy cannot count distinct exams, nor join the card texts. The
    // `[examId, reviewedOn]` index finds the answers; the join keeps cards of this deck only.
    hardCards: async (deckId, examIds, from, limit) => {
      if (examIds.length === 0) return [];
      const rows = await prisma.$queryRaw<
        (Omit<HardCard, 'again' | 'learners'> & {
          again: bigint;
          learners: bigint;
        })[]
      >`
        SELECT c.id AS "cardId", c.front, c.back,
               count(*) AS again, count(DISTINCT r."examId") AS learners
        FROM "Review" r JOIN "Card" c ON c.id = r."cardId"
        WHERE r."examId" = ANY(${examIds}) AND r."reviewedOn" >= ${from}::date
          AND r.grade = 'AGAIN' AND c."deckId" = ${deckId}
        GROUP BY c.id
        ORDER BY again DESC, learners DESC, c.id
        LIMIT ${limit}`;
      return rows.map((row) => ({
        ...row,
        again: Number(row.again),
        learners: Number(row.learners),
      }));
    },

    recordReview: async (input, next) => {
      try {
        return await record(input, next);
      } catch (err) {
        // The same review id sent for two different cards or exams at the same moment: the second
        // insert fails. Caught here, outside the transaction, which Postgres has aborted.
        if (isPrismaError(err, UNIQUE_VIOLATION)) {
          return (await replay(prisma, input)) ?? { status: 'conflict' };
        }
        throw err;
      }
    },
  };
}
