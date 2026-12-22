import { describe, expect, it } from 'vitest';
import { addDays, type CalendarDay } from '../calendar/day.js';
import { gradeCard, MIN_EASE } from './grade.js';
import type { CardProgress } from './types.js';

const today = '2027-01-01' as CalendarDay;
const farExam = addDays(today, 60);

function seenCard(overrides: Partial<CardProgress> = {}): CardProgress {
  return {
    cardId: 'c1',
    ease: 2.5,
    intervalDays: 10,
    dueDate: today,
    reps: 4,
    lapses: 0,
    introducedOn: addDays(today, -20),
    lastGrade: 'GOOD',
    lastReviewedOn: addDays(today, -10),
    ...overrides,
  };
}

const grade = (
  current: CardProgress | null,
  value: Parameters<typeof gradeCard>[1],
  examDate = farExam,
) => gradeCard(current, value, { cardId: 'c1', today, examDate });

describe('gradeCard', () => {
  it('introduces a new card on its first answer', () => {
    expect(grade(null, 'GOOD')).toEqual({
      cardId: 'c1',
      ease: 2.5,
      intervalDays: 1,
      dueDate: addDays(today, 1),
      reps: 1,
      lapses: 0,
      introducedOn: today,
      lastGrade: 'GOOD',
      lastReviewedOn: today,
    });
    expect(grade(null, 'EASY')).toMatchObject({ intervalDays: 3, ease: 2.65 });
    expect(grade(null, 'HARD')).toMatchObject({ intervalDays: 1, ease: 2.35 });
  });

  it('grows the interval SM-2 style', () => {
    expect(grade(seenCard(), 'GOOD').intervalDays).toBe(25);
    expect(grade(seenCard(), 'HARD').intervalDays).toBe(12);
    expect(grade(seenCard(), 'EASY').intervalDays).toBe(34); // 10 × 2.65 × 1.3
    expect(grade(seenCard({ intervalDays: 1, ease: 1.3 }), 'GOOD').intervalDays).toBe(2);
  });

  it('caps the due date at the day before the exam and stores the real gap', () => {
    const examDate = addDays(today, 5);
    const next = grade(seenCard(), 'EASY', examDate);
    expect(next.dueDate).toBe(addDays(today, 4));
    expect(next.intervalDays).toBe(4);
  });

  it('on the day before the exam, keeps the card on that day instead of the exam day', () => {
    const examDate = addDays(today, 1);
    // The interval stays at least 1, so SM-2 growth does not restart as for a new card.
    expect(grade(seenCard(), 'GOOD', examDate)).toMatchObject({ dueDate: today, intervalDays: 1 });
  });

  it('treats AGAIN as a lapse: interval resets, due today so it comes back in this session', () => {
    const next = grade(seenCard(), 'AGAIN');
    expect(next).toMatchObject({ intervalDays: 0, dueDate: today, lapses: 1, ease: 2.3, reps: 5 });
  });

  it('counts repeated AGAIN answers on the same day as one lapse', () => {
    const once = grade(seenCard(), 'AGAIN');
    const twice = grade(grade(once, 'AGAIN'), 'AGAIN');
    expect(twice).toMatchObject({ ease: once.ease, lapses: 1, reps: 7, dueDate: today });
  });

  it('gives a card first answered on the exam day a due date before the exam', () => {
    expect(grade(null, 'GOOD', today).dueDate).toBe(addDays(today, -1));
  });

  it('does not count a first AGAIN on a new card as a lapse', () => {
    expect(grade(null, 'AGAIN')).toMatchObject({ lapses: 0, dueDate: today, introducedOn: today });
  });

  it('never lets ease drop below the floor', () => {
    // One AGAIN a day, over five days.
    let card = seenCard({ ease: 1.4 });
    for (let i = 0; i < 5; i++) {
      card = gradeCard(card, 'AGAIN', {
        cardId: 'c1',
        today: addDays(today, i),
        examDate: farExam,
      });
    }
    expect(card.ease).toBe(MIN_EASE);
    expect(grade(seenCard({ ease: MIN_EASE }), 'HARD').ease).toBe(MIN_EASE);
  });

  it('keeps ease to two decimals', () => {
    expect(grade(seenCard({ ease: 2.35 }), 'HARD').ease).toBe(2.2);
  });

  it('on the exam day and after, records the answer without rescheduling', () => {
    const card = seenCard({ dueDate: addDays(today, -1), intervalDays: 3 });
    for (const examDate of [today, addDays(today, -3)]) {
      expect(grade(card, 'GOOD', examDate)).toMatchObject({
        dueDate: card.dueDate,
        intervalDays: 3,
        lastGrade: 'GOOD',
        lastReviewedOn: today,
        reps: 5,
      });
    }
  });
});
