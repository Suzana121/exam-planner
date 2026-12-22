import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CalendarDay } from '../calendar/day.js';
import { createPrismaClient } from '../db.js';
import {
  createPrismaCardRepository,
  createPrismaExamRepository,
} from '../exams/prismaRepository.js';
import type { CardRepository, ExamRepository } from '../exams/repository.js';
import type { PrismaClient } from '../generated/prisma/client.js';
import { gradeCard, type Grade } from '../scheduler/index.js';
import { createPrismaProgressRepository } from './prismaRepository.js';
import type { ProgressRepository } from './repository.js';

/**
 * Checks the Prisma progress repository against a real Postgres, so the in-memory fake keeps
 * the same contract. Runs only when TEST_DATABASE_URL is set (`npm run test:db`).
 */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('Prisma progress repository', () => {
  let prisma: PrismaClient;
  let exams: ExamRepository;
  let cards: CardRepository;
  let progress: ProgressRepository;
  let ownerId: string;
  const run = randomUUID();
  const today = '2027-01-01' as CalendarDay;
  const examDate = '2027-01-20' as CalendarDay;

  beforeAll(async () => {
    if (!url || !new URL(url).pathname.endsWith('_test')) {
      throw new Error('TEST_DATABASE_URL must point to a database whose name ends in _test');
    }
    prisma = createPrismaClient(url);
    exams = createPrismaExamRepository(prisma);
    cards = createPrismaCardRepository(prisma);
    progress = createPrismaProgressRepository(prisma);
    const owner = await prisma.user.create({
      data: { email: `study-${run}@example.com`, passwordHash: 'h', displayName: 'owner' },
    });
    ownerId = owner.id;
  });

  afterAll(async () => {
    await prisma?.user.deleteMany({ where: { email: `study-${run}@example.com` } });
    await prisma?.$disconnect();
  });

  async function examWithCard() {
    const exam = await exams.create({ ownerId, title: 't', examDate, dailyMinutes: 15 });
    const card = (await cards.create(exam.id, { front: 'a', back: '1' }))!;
    return { examId: exam.id, cardId: card.id };
  }

  const review = (ids: { examId: string; cardId: string }, grade: Grade, reviewId = randomUUID()) =>
    progress.recordReview({ ...ids, reviewId, grade, reviewedOn: today }, (current) =>
      gradeCard(current, grade, { cardId: ids.cardId, today, examDate }),
    );

  it('stores the new progress and the review, with exact days', async () => {
    const ids = await examWithCard();

    const result = await review(ids, 'GOOD');

    expect(result).toMatchObject({ status: 'recorded', grade: 'GOOD' });
    expect(await progress.listByExam(ids.examId)).toEqual([
      {
        cardId: ids.cardId,
        ease: 2.5,
        intervalDays: 1,
        dueDate: '2027-01-02',
        reps: 1,
        lapses: 0,
        introducedOn: today,
        lastGrade: 'GOOD',
        lastReviewedOn: today,
      },
    ]);
    const rows = await prisma.review.findMany({ where: { cardId: ids.cardId } });
    expect(rows.map((r) => [r.examId, r.grade, r.reviewedOn.toISOString()])).toEqual([
      [ids.examId, 'GOOD', '2027-01-01T00:00:00.000Z'],
    ]);
  });

  it('applies a repeated review id once, even when both requests arrive together', async () => {
    const ids = await examWithCard();
    const reviewId = randomUUID();

    const results = await Promise.all([
      review(ids, 'GOOD', reviewId),
      review(ids, 'GOOD', reviewId),
    ]);

    expect(results.map((r) => r?.status).sort()).toEqual(['duplicate', 'recorded']);
    expect(await prisma.review.count({ where: { id: reviewId } })).toBe(1);
    expect((await progress.listByExam(ids.examId))[0]!.reps).toBe(1);
  });

  it('answers conflict for a review id already used on another card', async () => {
    const first = await examWithCard();
    const second = await examWithCard();
    const reviewId = randomUUID();
    await review(first, 'GOOD', reviewId);

    expect(await review(second, 'GOOD', reviewId)).toEqual({ status: 'conflict' });
  });

  it('does not reach a card through another exam', async () => {
    const ids = await examWithCard();
    const other = await examWithCard();

    expect(await review({ examId: other.examId, cardId: ids.cardId }, 'GOOD')).toBeNull();
    expect(await progress.listByExam(other.examId)).toEqual([]);
  });

  it('removes the progress with its card', async () => {
    const ids = await examWithCard();
    await review(ids, 'AGAIN');

    await cards.delete(ids.examId, ids.cardId);

    expect(await progress.listByExam(ids.examId)).toEqual([]);
  });

  it('counts answers per exam and day from a given day, and lists progress of several exams', async () => {
    const first = await examWithCard();
    const second = await examWithCard();
    const answerOn = (ids: typeof first, reviewedOn: string) =>
      progress.recordReview(
        { ...ids, reviewId: randomUUID(), grade: 'AGAIN', reviewedOn: reviewedOn as CalendarDay },
        (current) => gradeCard(current, 'AGAIN', { cardId: ids.cardId, today, examDate }),
      );
    await answerOn(first, '2026-12-30');
    await answerOn(first, '2027-01-01');
    await answerOn(first, '2027-01-01');
    await answerOn(second, '2027-01-01');

    const rows = await progress.answersByDay(
      [first.examId, second.examId],
      '2026-12-31' as CalendarDay,
    );
    const states = await progress.listByExams([first.examId, second.examId]);

    expect(rows.sort((a, b) => b.answers - a.answers)).toEqual([
      { examId: first.examId, day: '2027-01-01', answers: 2 },
      { examId: second.examId, day: '2027-01-01', answers: 1 },
    ]);
    expect(states.get(first.examId)?.map((p) => p.cardId)).toEqual([first.cardId]);
    expect(states.get(second.examId)?.[0]?.lastGrade).toBe('AGAIN');
    expect(await progress.answersByDay([], today)).toEqual([]);
    expect(await progress.listByExams([])).toEqual(new Map());
  });
});
