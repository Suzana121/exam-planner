import { describe, expect, it } from 'vitest';
import { addDays, type CalendarDay } from '../calendar/day.js';
import { simulate } from '../test/simulatedLearner.js';
import { buildDailySession, examProgress, examTimeline } from './index.js';

/**
 * Drives the scheduler day by day with a deterministic simulated learner (see
 * test/simulatedLearner.ts) and checks the guarantees listed in index.ts.
 */

const CAP_SECONDS = 15 * 60;

function expectGuarantees(run: ReturnType<typeof simulate>) {
  const { lastIntroductionDay, finalWindowStart, lastStudyDay } = examTimeline(run.examDate);

  // 1. Every card is introduced no later than examDate − 2.
  for (const card of run.cards) {
    expect(run.progress.get(card.id)?.introducedOn, card.id).toBeDefined();
    expect(run.progress.get(card.id)!.introducedOn <= lastIntroductionDay, card.id).toBe(true);
  }
  // 2. ...and reviewed at least once in the final window, after the day it was introduced.
  for (const card of run.cards) {
    const { introducedOn } = run.progress.get(card.id)!;
    const windowReviews = run.answeredOn
      .get(card.id)!
      .filter((day) => day >= finalWindowStart && day > introducedOn);
    expect(windowReviews.length, card.id).toBeGreaterThan(0);
  }
  // No due date is ever on or after the exam day.
  expect(run.dueDates.every((day) => day <= lastStudyDay)).toBe(true);
  // 4. The capped part of every day fits in the daily time.
  for (const day of run.days) expect(day.seconds, day.day).toBeLessThanOrEqual(CAP_SECONDS);
}

const newPerDay = (run: ReturnType<typeof simulate>) => run.days.map((d) => d.newAnswered);

describe('simulation: 120 cards, exam in 20 days', () => {
  const run = simulate({ cardCount: 120, daysUntilExam: 20 });

  it('keeps every guarantee', () => {
    expectGuarantees(run);
  });

  it('spreads new cards evenly: 120 over 19 introduction days is at most 7 a day', () => {
    const introductionDays = newPerDay(run).slice(0, 19);
    expect(Math.max(...introductionDays)).toBe(7);
    expect(Math.min(...introductionDays)).toBeGreaterThanOrEqual(5);
    expect(introductionDays.reduce((a, b) => a + b)).toBe(120);
  });

  it('never runs over capacity, and is fully ready on the exam day', () => {
    expect(run.days.every((d) => d.session.overCapacity === null)).toBe(true);
    const onExamDay = examProgress({
      cards: run.cards,
      progress: [...run.progress.values()],
      today: run.examDate,
      exam: run.exam,
    });
    expect(onExamDay.readiness).toBeGreaterThanOrEqual(90);
    expect(onExamDay.counts.new).toBe(0);
  });

  it('splits the final checks over both window days instead of piling them on the last', () => {
    const [secondLast, last] = run.days.slice(-3, -1);
    expect(secondLast!.reviewsAnswered).toBeGreaterThanOrEqual(50);
    expect(last!.reviewsAnswered).toBeLessThanOrEqual(90);
  });

  it('gives a short last look on the exam day', () => {
    const examDay = run.days.at(-1)!;
    expect(examDay.day).toBe(run.examDate);
    expect(examDay.newAnswered).toBe(0);
    expect(examDay.seconds).toBeLessThanOrEqual(CAP_SECONDS / 2);
  });
});

describe('simulation: 120 cards, 20 days, 3 days skipped in the middle', () => {
  const run = simulate({ cardCount: 120, daysUntilExam: 20, skippedDays: [8, 9, 10] });

  it('keeps every guarantee', () => {
    expectGuarantees(run);
  });

  it('rebalances: the share rises a little after the gap instead of piling up', () => {
    // Days 0–7 introduce 54 cards (7, then 6 a day). The 66 left are spread over the 8 days
    // from day 11 to the deadline: 9 a day, not the 3 missed days' cards on one day.
    const perDay = newPerDay(run);
    expect(perDay.slice(0, 8).reduce((a, b) => a + b)).toBe(54);
    expect(Math.max(...perDay)).toBe(9);
    expect(perDay.slice(8, 16).every((n) => n >= 8)).toBe(true);
  });
});

describe('simulation: cards imported mid-way', () => {
  const run = simulate({ cardCount: 60, daysUntilExam: 20, addCards: { onDay: 6, count: 60 } });

  it('absorbs the new import into the plan and keeps every guarantee', () => {
    expect(run.cards).toHaveLength(120);
    expectGuarantees(run);
    // 60 cards over 19 days is 4 a day; after the import 96 remain for 13 days: 8 a day.
    expect(newPerDay(run)[0]).toBe(4);
    expect(newPerDay(run)[6]).toBe(8);
  });
});

describe('simulation: tiny decks', () => {
  it('handles a deck of one card', () => {
    const run = simulate({ cardCount: 1, daysUntilExam: 20 });
    expectGuarantees(run);
    expect(newPerDay(run)[0]).toBe(1);
  });

  it('handles an empty deck', () => {
    const run = simulate({ cardCount: 0, daysUntilExam: 20 });
    expect(run.days.every((d) => d.session.items.length === 0)).toBe(true);
    expect(run.days.every((d) => d.session.overCapacity === null)).toBe(true);
  });
});

describe('when the exam is too close for the plan', () => {
  const today = '2027-01-01' as CalendarDay;
  const exam = { examDate: addDays(today, 1), dailyMinutes: 15 };
  const cards = Array.from({ length: 120 }, (_, i) => ({ id: `card-${i + 1}` }));

  it('exam tomorrow with 120 new cards: shows what fits, oldest first, and says it is over capacity', () => {
    const session = buildDailySession({ cards, progress: [], today, exam });

    // 15 minutes at 20 s a new card = 45 cards; all 120 would take 40 minutes.
    expect(session.phase).toBe('finalReview');
    expect(session.items).toHaveLength(45);
    expect(session.items.every((i) => i.kind === 'new')).toBe(true);
    expect(session.items.map((i) => i.cardId).slice(0, 3)).toEqual(['card-1', 'card-2', 'card-3']);
    expect(session.overCapacity).toEqual({ deferred: 75, minutesNeeded: 40 });
    expect(session.minutes).toBe(15);
  });

  it('lets the learner keep going past the cap', () => {
    const session = buildDailySession({ cards, progress: [], today, exam, ignoreCap: true });
    expect(session.items).toHaveLength(120);
  });

  it('exam today: no new cards, nothing over capacity', () => {
    const session = buildDailySession({ cards, progress: [], today: exam.examDate, exam });
    expect(session).toMatchObject({ phase: 'examDay', items: [], overCapacity: null });
  });

  it('exam passed: nothing is planned', () => {
    const session = buildDailySession({ cards, progress: [], today: addDays(today, 5), exam });
    expect(session).toMatchObject({ phase: 'over', items: [], overCapacity: null });
  });
});
