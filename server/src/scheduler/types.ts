import type { CalendarDay } from '../calendar/day.js';

export const GRADES = ['AGAIN', 'HARD', 'GOOD', 'EASY'] as const;
/** How well the learner knew the card: AGAIN = forgot, HARD/GOOD/EASY = remembered. */
export type Grade = (typeof GRADES)[number];

/** True for the grades that count as "remembered". */
export const isPass = (grade: Grade): boolean => grade === 'GOOD' || grade === 'EASY';

/** A card answered this way is shown again later in the same session. */
export const comesBackToday = (grade: Grade): boolean => grade === 'AGAIN';

/**
 * What the scheduler knows about a card the learner has already seen.
 * A card with no progress yet is a new card.
 */
export interface CardProgress {
  cardId: string;
  /** SM-2 ease factor: how fast the interval grows. Never below MIN_EASE. */
  ease: number;
  /** Days between the last review and `dueDate`. */
  intervalDays: number;
  /** The day the card should be seen next. Always before the exam day. */
  dueDate: CalendarDay;
  reps: number;
  lapses: number;
  /** The day the card was first answered. */
  introducedOn: CalendarDay;
  lastGrade: Grade;
  lastReviewedOn: CalendarDay;
}

/** A card as the scheduler needs it. Lists of cards are given oldest first. */
export interface StudyCard {
  id: string;
}

/** The exam the plan works back from. */
export interface ExamPlan {
  examDate: CalendarDay;
  /** The daily time budget the learner chose. */
  dailyMinutes: number;
}
