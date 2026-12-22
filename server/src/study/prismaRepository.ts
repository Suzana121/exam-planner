import { fromDbDate, toDbDate } from '../calendar/day.js';
import { Prisma, type CardState, type PrismaClient } from '../generated/prisma/client.js';
import type { CardProgress } from '../scheduler/index.js';
import type { ProgressRepository, RecordedReview } from './repository.js';

const UNIQUE_VIOLATION = 'P2002';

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
  /** The answer to a review id that is already stored. */
  async function replay(
    tx: Prisma.TransactionClient,
    reviewId: string,
    cardId: string,
  ): Promise<RecordedReview | null> {
    const review = await tx.review.findUnique({ where: { id: reviewId } });
    if (!review) return null;
    const state =
      review.cardId === cardId && (await tx.cardState.findUnique({ where: { cardId } }));
    return state
      ? { status: 'duplicate', progress: toProgress(state), grade: review.grade }
      : { status: 'conflict' };
  }

  async function record(...[input, next]: Parameters<ProgressRepository['recordReview']>) {
    const { examId, cardId, reviewId, grade, reviewedOn } = input;
    return prisma.$transaction(async (tx) => {
      // Answers to one card take turns, so a double tap cannot read the same state twice.
      // Scoped by examId: a card of another exam is "not found".
      const locked = await tx.$queryRaw<unknown[]>`
        SELECT id FROM "Card" WHERE id = ${cardId} AND "examId" = ${examId} FOR UPDATE`;
      if (locked.length === 0) return null;

      const seen = await replay(tx, reviewId, cardId);
      if (seen) return seen;

      const current = await tx.cardState.findUnique({ where: { cardId } });
      const progress = next(current ? toProgress(current) : null);
      const row = toRow(progress);
      await tx.cardState.upsert({
        where: { cardId },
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

    recordReview: async (input, next) => {
      try {
        return await record(input, next);
      } catch (err) {
        // The same review id sent for two different cards at the same moment: the second
        // insert fails. Caught here, outside the transaction, which Postgres has aborted.
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === UNIQUE_VIOLATION) {
          return (await replay(prisma, input.reviewId, input.cardId)) ?? { status: 'conflict' };
        }
        throw err;
      }
    },
  };
}
