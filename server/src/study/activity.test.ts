import { describe, expect, it } from 'vitest';
import { todayIn, type CalendarDay } from '../calendar/day.js';
import {
  activityFrom,
  activityOf,
  currentStreak,
  lastDays,
  STREAK_LOOKBACK_DAYS,
  weekActivity,
  type DayAnswers,
} from './activity.js';

const d = (day: string) => day as CalendarDay;
const rows = (entries: Record<string, number>): DayAnswers[] =>
  Object.entries(entries).map(([day, answers]) => ({ day: d(day), answers }));

describe('lastDays', () => {
  it('counts back across a month and a year, oldest first', () => {
    expect(lastDays(d('2027-01-02'), 4)).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
  });

  it('crosses February in a leap year', () => {
    expect(lastDays(d('2028-03-01'), 2)).toEqual(['2028-02-29', '2028-03-01']);
  });
});

describe('weekActivity', () => {
  it('gives seven days ending today, with 0 for days without answers', () => {
    const week = weekActivity(rows({ '2026-12-20': 4, '2026-12-22': 2 }), d('2026-12-22'));
    expect(week).toEqual([
      { day: '2026-12-16', answers: 0 },
      { day: '2026-12-17', answers: 0 },
      { day: '2026-12-18', answers: 0 },
      { day: '2026-12-19', answers: 0 },
      { day: '2026-12-20', answers: 4 },
      { day: '2026-12-21', answers: 0 },
      { day: '2026-12-22', answers: 2 },
    ]);
  });

  it('adds up rows of the same day (several exams) and leaves out older days', () => {
    const week = weekActivity(
      [...rows({ '2026-12-22': 3, '2026-12-10': 9 }), ...rows({ '2026-12-22': 5 })],
      d('2026-12-22'),
    );
    expect(week.at(-1)).toEqual({ day: '2026-12-22', answers: 8 });
    expect(week.reduce((sum, day) => sum + day.answers, 0)).toBe(8);
  });

  it('is all zeros with no activity', () => {
    expect(weekActivity([], d('2026-12-22')).map((day) => day.answers)).toEqual([
      0, 0, 0, 0, 0, 0, 0,
    ]);
  });
});

describe('currentStreak', () => {
  const today = d('2026-12-22');

  it('is 0 with no activity', () => {
    expect(currentStreak([], today)).toBe(0);
  });

  it('counts consecutive days ending today', () => {
    expect(currentStreak(rows({ '2026-12-20': 1, '2026-12-21': 3, '2026-12-22': 2 }), today)).toBe(
      3,
    );
  });

  it('stays alive until the day ends: ending yesterday still counts', () => {
    expect(currentStreak(rows({ '2026-12-20': 1, '2026-12-21': 1 }), today)).toBe(2);
  });

  it('is 0 when the last answer was two days ago', () => {
    expect(currentStreak(rows({ '2026-12-19': 1, '2026-12-20': 1 }), today)).toBe(0);
  });

  it('stops at the first day without answers', () => {
    expect(
      currentStreak(
        rows({ '2026-12-18': 5, '2026-12-20': 1, '2026-12-21': 1, '2026-12-22': 1 }),
        today,
      ),
    ).toBe(3);
  });

  it('crosses a year boundary and ignores input order', () => {
    expect(
      currentStreak(rows({ '2027-01-01': 1, '2026-12-30': 1, '2026-12-31': 1 }), d('2027-01-01')),
    ).toBe(3);
  });

  it('ignores a day whose rows add up to nothing', () => {
    expect(currentStreak(rows({ '2026-12-21': 0, '2026-12-22': 1 }), today)).toBe(1);
  });

  it('counts the whole period the queries read', () => {
    const all = lastDays(today, STREAK_LOOKBACK_DAYS + 1).map((day) => ({ day, answers: 1 }));
    expect(all[0]!.day).toBe(activityFrom(today));
    expect(currentStreak(all, today)).toBe(STREAK_LOOKBACK_DAYS + 1);
  });
});

describe('activity at midnight in Jerusalem', () => {
  // 22:30 UTC on the 21st is 00:30 on the 22nd in Israel (UTC+2 in winter): the review is
  // stored on the 22nd, so it counts for "today" and keeps the streak going.
  const reviewedOn = todayIn('Asia/Jerusalem', new Date('2026-12-21T22:30:00Z'));

  it('puts an answer just after midnight on the new day', () => {
    expect(reviewedOn).toBe('2026-12-22');
    const activity = activityOf(rows({ '2026-12-21': 2, [reviewedOn]: 1 }), d('2026-12-22'));
    expect(activity.answeredToday).toBe(1);
    expect(activity.streak).toBe(2);
  });

  it('puts an answer just before midnight on the old day', () => {
    expect(todayIn('Asia/Jerusalem', new Date('2026-12-21T21:59:00Z'))).toBe('2026-12-21');
  });
});

describe('activityOf', () => {
  it('sums every answer for the final summary', () => {
    const activity = activityOf(rows({ '2026-11-01': 10, '2026-12-22': 2 }), d('2026-12-22'));
    expect(activity).toMatchObject({ answeredToday: 2, streak: 1, totalAnswers: 12 });
  });
});
