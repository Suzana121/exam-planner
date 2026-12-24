import { describe, expect, it } from 'vitest';
import type { ExamProgress } from '../api/study';
import {
  adviceOf,
  finalSummaryText,
  forecastMinutesText,
  readinessText,
  streakText,
  todayStatusText,
  weekDaysText,
} from './insights';

const counts = (overrides: Partial<ExamProgress['counts']> = {}): ExamProgress['counts'] => ({
  total: 10,
  new: 4,
  learning: 3,
  mastered: 3,
  dueToday: 2,
  overdue: 0,
  ...overrides,
});
const session = (
  cards: number,
  overCapacity: { deferred: number; minutesNeeded: number } | null = null,
) => ({
  overCapacity,
  cards: Array.from({ length: cards }, (_, i) => ({
    id: String(i),
    front: '',
    back: '',
    kind: 'review' as const,
  })),
});

describe('adviceOf', () => {
  it('says how many minutes today needs when the plan does not fit', () => {
    const advice = adviceOf(
      { phase: 'learning', counts: counts() },
      session(5, { deferred: 8, minutesNeeded: 12 }),
    );
    expect(advice).toBe('כדי להספיק, כדאי לתרגל היום 12 דקות.');
  });

  it('points at overdue cards when today has practice', () => {
    expect(adviceOf({ phase: 'learning', counts: counts({ overdue: 3 }) }, session(4))).toBe(
      '3 כרטיסיות מחכות לחזרה מימים קודמים. התרגול של היום מחזיר אותן למסלול.',
    );
    expect(adviceOf({ phase: 'learning', counts: counts({ overdue: 1 }) }, session(1))).toMatch(
      /^כרטיסייה אחת מחכה/,
    );
  });

  it('says nothing when on track, after the exam, or with no cards', () => {
    expect(adviceOf({ phase: 'learning', counts: counts() }, session(3))).toBeNull();
    expect(
      adviceOf(
        { phase: 'over', counts: counts({ overdue: 5 }) },
        session(0, { deferred: 1, minutesNeeded: 9 }),
      ),
    ).toBeNull();
    expect(adviceOf({ phase: 'learning', counts: counts({ total: 0 }) }, null)).toBeNull();
  });

  it('suggests a last look on the exam day', () => {
    expect(adviceOf({ phase: 'examDay', counts: counts() }, session(2))).toMatch(/^היום המבחן/);
  });
});

describe('wording', () => {
  it('explains readiness with the counts behind it', () => {
    expect(readinessText(3, 10)).toMatch(/^3 מתוך 10 הכרטיסיות ידועות היטב/);
    expect(readinessText(0, 0)).toMatch(/כשיהיו כרטיסיות/);
  });

  it('speaks of the streak without scolding', () => {
    expect(streakText(0, 0)).toBe('עוד אין רצף. כל יום עם תרגול נספר.');
    expect(streakText(1, 4)).toBe('רצף של יום אחד, כולל היום.');
    expect(streakText(5, 0)).toBe('רצף של 5 ימים. תרגול היום ימשיך אותו.');
  });

  it('counts the days of the week with practice', () => {
    const week = (answers: number[]) =>
      answers.map((n, i) => ({ day: `2026-12-${17 + i}`, answers: n }));
    expect(weekDaysText(week([0, 0, 0, 0, 0, 0, 0]))).toBe('השבוע עוד אין ימי תרגול.');
    expect(weekDaysText(week([0, 0, 3, 0, 0, 0, 0]))).toBe('השבוע: יום תרגול אחד מתוך 7.');
    expect(weekDaysText(week([4, 0, 3, 9, 0, 1, 0]))).toBe('השבוע: 4 ימי תרגול מתוך 7.');
  });

  it('shows today’s status in words and a mark', () => {
    expect(todayStatusText(2)).toBe('היום: יש תרגול ✓');
    expect(todayStatusText(0)).toBe('היום: עוד אין תרגול');
  });

  it('shows a forecast day’s minutes, or a dash when nothing is planned', () => {
    expect(forecastMinutesText(0)).toBe('—');
    expect(forecastMinutesText(1)).toBe('בערך דקה');
  });

  it('closes a finished exam with what was done', () => {
    expect(finalSummaryText(80, 1234)).toBe(
      'המבחן עבר. המוכנות בסוף: 80%. בסך הכול: 1,234 תשובות בתרגול.',
    );
    expect(finalSummaryText(0, 0)).toMatch(/לא נשמרו תשובות/);
  });
});
