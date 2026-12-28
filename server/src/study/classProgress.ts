import { addDays, type CalendarDay } from '../calendar/day.js';
import type { Student } from '../classrooms/repository.js';
import type { ExamWithCardCount } from '../exams/repository.js';
import type { ExamsSummary } from './summary.js';

/**
 * What a classroom's teacher sees of one shared material (stage 7e): each student's exam on the
 * teacher's deck, and the cards the class finds hard. Pure, like the scheduler.
 */

/** The hard cards are counted over the last two weeks, today included. */
export const HARD_CARDS_DAYS = 14;
export const HARD_CARDS_LIMIT = 5;

/** The first day of the hard-cards window. */
export const hardCardsFrom = (today: CalendarDay) => addDays(today, 1 - HARD_CARDS_DAYS);

export interface StudentProgress {
  id: string;
  displayName: string;
  joinedAt: Date;
  /** Null when the student deleted the exam; then the numbers below are null or 0. */
  examId: string | null;
  readiness: number | null;
  answeredToday: number;
  /** Days in a row with answers in this exam only, not the student's other exams. */
  streak: number;
  lastPracticedOn: CalendarDay | null;
}

/**
 * One row per student, in the order given (join order). `exams` are the students' exams on the
 * material's deck, and `summary` was made from exactly those, so streaks count this exam only.
 */
export function studentProgress(
  students: Student[],
  exams: ExamWithCardCount[],
  summary: ExamsSummary,
): StudentProgress[] {
  const examOf = new Map(exams.map((exam) => [exam.ownerId, exam]));
  return students.map(({ id, displayName, joinedAt }) => {
    const student = { id, displayName, joinedAt };
    const exam = examOf.get(id);
    if (!exam) {
      return {
        ...student,
        examId: null,
        readiness: null,
        answeredToday: 0,
        streak: 0,
        lastPracticedOn: null,
      };
    }
    return {
      ...student,
      examId: exam.id,
      ...summary.exam(exam.id),
      streak: summary.learner(id).streak,
      lastPracticedOn: summary.lastPracticedOn(exam.id),
    };
  });
}
