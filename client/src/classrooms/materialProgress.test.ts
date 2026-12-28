import { describe, expect, it } from 'vitest';
import type { StudentProgress } from '../api/classrooms';
import {
  byReadiness,
  hardCardText,
  lastPractisedText,
  practisedTodayText,
  streakText,
} from './materialProgress';

const student = (over: Partial<StudentProgress>): StudentProgress => ({
  id: 'id',
  displayName: 'דנה',
  joinedAt: '2026-12-01T10:00:00Z',
  examId: 'exam',
  readiness: 50,
  answeredToday: 0,
  streak: 0,
  lastPracticedOn: null,
  ...over,
});

describe('practisedTodayText', () => {
  it('says how many practised today, out of how many', () => {
    const idle = student({});
    const busy = student({ answeredToday: 4 });
    expect(practisedTodayText([idle, idle])).toBe('היום עוד לא היה תרגול בחומר הזה.');
    expect(practisedTodayText([busy, idle, idle])).toBe('1 מתוך 3 תלמידים תרגלו היום.');
    expect(practisedTodayText([busy, busy])).toBe('כל התלמידים תרגלו היום.');
    expect(practisedTodayText([busy])).toBe('התלמיד היחיד בכיתה תרגל היום.');
  });
});

describe('streakText', () => {
  it('counts days', () => {
    expect([0, 1, 12].map(streakText)).toEqual(['אין', 'יום אחד', '12 ימים']);
  });
});

describe('lastPractisedText', () => {
  it('names today and yesterday, then the date', () => {
    expect(lastPractisedText(null, '2027-01-01')).toBe('עוד לא');
    expect(lastPractisedText('2027-01-01', '2027-01-01')).toBe('היום');
    expect(lastPractisedText('2026-12-31', '2027-01-01')).toBe('אתמול');
    expect(lastPractisedText('2026-12-22', '2027-01-01')).toMatch(/22/);
  });
});

describe('hardCardText', () => {
  it('counts answers and students', () => {
    expect(hardCardText(3, 2)).toBe('3 תשובות ׳שוב׳ אצל 2 תלמידים');
    expect(hardCardText(1, 1)).toBe('תשובת ׳שוב׳ אחת אצל תלמיד אחד');
  });
});

describe('byReadiness', () => {
  it('puts the lowest first, deleted exams last, ties by name', () => {
    const rows = [
      student({ id: 'gone', readiness: null, examId: null }),
      student({ id: 'high', readiness: 80 }),
      student({ id: 'yael', displayName: 'יעל', readiness: 10 }),
      student({ id: 'avi', displayName: 'אבי', readiness: 10 }),
    ];
    expect(byReadiness(rows).map((r) => r.id)).toEqual(['avi', 'yael', 'high', 'gone']);
    expect(rows[0]!.id).toBe('gone'); // not sorted in place
  });
});
