import { describe, expect, it } from 'vitest';
import type { CalendarDay } from '../calendar/day.js';
import type { ExamWithCardCount } from '../exams/repository.js';
import { hardCardsFrom, studentProgress } from './classProgress.js';
import type { ExamsSummary } from './summary.js';

const today = '2027-01-10' as CalendarDay;
const joinedAt = new Date('2026-12-01T10:00:00Z');
const students = [
  { id: 'dana', displayName: 'דנה', joinedAt },
  { id: 'omer', displayName: 'עומר', joinedAt },
];
const exam = { id: 'exam-dana', ownerId: 'dana' } as ExamWithCardCount;
const summary: ExamsSummary = {
  exam: () => ({ readiness: 40, answeredToday: 6 }),
  learner: () => ({ streak: 3, answeredToday: 6, week: [] }),
  lastPracticedOn: () => today,
};

describe('studentProgress', () => {
  it("fills a row from the student's exam, in the students' order", () => {
    expect(studentProgress(students, [exam], summary)).toEqual([
      {
        id: 'dana',
        displayName: 'דנה',
        joinedAt,
        examId: 'exam-dana',
        readiness: 40,
        answeredToday: 6,
        streak: 3,
        lastPracticedOn: today,
      },
      {
        id: 'omer',
        displayName: 'עומר',
        joinedAt,
        examId: null,
        readiness: null,
        answeredToday: 0,
        streak: 0,
        lastPracticedOn: null,
      },
    ]);
  });
});

describe('hardCardsFrom', () => {
  it('starts the window 13 days before today, so it spans 14 days', () => {
    expect(hardCardsFrom(today)).toBe('2026-12-28');
  });
});
