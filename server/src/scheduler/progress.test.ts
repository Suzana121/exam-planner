import { describe, expect, it } from 'vitest';
import { addDays, type CalendarDay } from '../calendar/day.js';
import { examProgress, forecast, readiness, readinessOf } from './progress.js';
import type { CardProgress } from './types.js';

const today = '2027-01-01' as CalendarDay;
const inDays = (n: number) => addDays(today, n);
const cards = (n: number, prefix: string) =>
  Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i + 1}` }));

function seen(cardId: string, overrides: Partial<CardProgress> = {}): CardProgress {
  return {
    cardId,
    ease: 2.5,
    intervalDays: 3,
    dueDate: inDays(2),
    reps: 2,
    lapses: 0,
    introducedOn: inDays(-5),
    lastGrade: 'GOOD',
    lastReviewedOn: inDays(-1),
    ...overrides,
  };
}

const exam = { examDate: inDays(10), dailyMinutes: 15 };

describe('readiness', () => {
  it('is the share of all cards last answered GOOD/EASY and not overdue', () => {
    const progress = [
      seen('a'), // mastered
      seen('b', { lastGrade: 'EASY', dueDate: today }), // due today, not overdue: mastered
      seen('c', { lastGrade: 'HARD' }), // not mastered
      seen('d', { dueDate: inDays(-1) }), // overdue: not mastered
    ];
    const deck = [...['a', 'b', 'c', 'd'].map((id) => ({ id })), { id: 'new' }];
    expect(readiness({ cards: deck, progress, today, exam })).toBe(40);
    // The same from the card count alone, as the exam lists compute it.
    expect(readinessOf(deck.length, progress, today, exam.examDate)).toBe(40);
  });

  it('does not count a card met only today, however it was answered', () => {
    const progress = [
      seen('a', {
        introducedOn: today,
        lastReviewedOn: today,
        lastGrade: 'EASY',
        dueDate: inDays(3),
      }),
      seen('b'),
    ];
    expect(readiness({ cards: [{ id: 'a' }, { id: 'b' }], progress, today, exam })).toBe(50);
    expect(readinessOf(2, progress, today, exam.examDate)).toBe(50);
  });

  it('is 0 for an empty deck', () => {
    expect(readiness({ cards: [], progress: [], today, exam })).toBe(0);
  });

  it('keeps cards checked in the final window ready on the exam day', () => {
    const examDate = inDays(2);
    const progress = [seen('a', { lastReviewedOn: today, dueDate: inDays(1) })];
    expect(
      readiness({ cards: [{ id: 'a' }], progress, today: examDate, exam: { ...exam, examDate } }),
    ).toBe(100);
  });
});

describe('examProgress', () => {
  it('counts what the dashboard shows', () => {
    const progress = [
      seen('m1'),
      seen('l1', { lastGrade: 'AGAIN', dueDate: today, lastReviewedOn: today }),
      seen('o1', { dueDate: inDays(-2) }),
      seen('d1', { dueDate: today }),
    ];
    const result = examProgress({
      cards: [...cards(2, 'n'), ...progress.map((p) => ({ id: p.cardId }))],
      progress,
      today,
      exam,
    });
    expect(result).toMatchObject({
      phase: 'learning',
      daysLeft: 10,
      readiness: 33, // m1, d1 of 6
      counts: { total: 6, new: 2, learning: 2, mastered: 2, dueToday: 2, overdue: 1 },
    });
    expect(result.forecast).toHaveLength(7);
  });
});

describe('forecast', () => {
  it('lists planned new cards and known reviews for the next days, today first', () => {
    const progress = [seen('o1', { dueDate: inDays(-1) }), seen('t1', { dueDate: inDays(2) })];
    const days = forecast({
      cards: [...cards(16, 'n'), { id: 'o1' }, { id: 't1' }],
      progress,
      today,
      exam: { ...exam, examDate: inDays(10) },
    });
    // 16 new over 9 introduction days: 2 a day while it lasts, then 1.
    expect(days.slice(0, 3)).toEqual([
      { day: today, newCards: 2, reviews: 1, minutes: 1 },
      { day: inDays(1), newCards: 2, reviews: 0, minutes: 1 },
      { day: inDays(2), newCards: 2, reviews: 1, minutes: 1 },
    ]);
  });

  it('counts cards answered today on the day they are due next, not today', () => {
    const progress = [
      // New today, answered GOOD: due tomorrow.
      seen('t1', { introducedOn: today, lastReviewedOn: today, dueDate: inDays(1) }),
      // Answered AGAIN today: it comes back in today's session, not as a forecast review.
      seen('t2', { lastReviewedOn: today, lastGrade: 'AGAIN', dueDate: today }),
    ];
    const days = forecast({ cards: [{ id: 't1' }, { id: 't2' }], progress, today, exam });
    expect(days.slice(0, 2).map((d) => d.reviews)).toEqual([0, 1]);
  });

  it('stops at the day before the exam and is empty on the exam day', () => {
    const near = { ...exam, examDate: inDays(3) };
    expect(forecast({ cards: [], progress: [], today, exam: near }).map((d) => d.day)).toEqual([
      today,
      inDays(1),
      inDays(2),
    ]);
    expect(forecast({ cards: [], progress: [], today: inDays(3), exam: near })).toEqual([]);
  });
});
