import { addDays, daysBetween, type CalendarDay } from '../calendar/day.js';
import { isPass, type CardProgress } from './types.js';

/** New cards are all introduced by `examDate − BUFFER_DAYS`. */
export const BUFFER_DAYS = 2;
/** The final window is the last FINAL_WINDOW_DAYS days before the exam: examDate−2 … examDate−1. */
export const FINAL_WINDOW_DAYS = 2;

/**
 * - `learning`: new cards are introduced and reviewed.
 * - `finalReview`: the last two days; every card gets one more check.
 * - `examDay`: a short "last look" at the weakest cards, nothing is rescheduled.
 * - `over`: the exam has passed; nothing is planned.
 */
export type Phase = 'learning' | 'finalReview' | 'examDay' | 'over';

/** The key days of an exam, all derived from its date. */
export function examTimeline(examDate: CalendarDay) {
  return {
    examDate,
    /** The last day a new card may be introduced on. */
    lastIntroductionDay: addDays(examDate, -BUFFER_DAYS),
    finalWindowStart: addDays(examDate, -FINAL_WINDOW_DAYS),
    /** The last day anything can be due: the day before the exam. */
    lastStudyDay: addDays(examDate, -1),
  };
}

export type Timeline = ReturnType<typeof examTimeline>;

export function phaseOf(today: CalendarDay, timeline: Timeline): Phase {
  if (today > timeline.examDate) return 'over';
  if (today === timeline.examDate) return 'examDay';
  if (today >= timeline.finalWindowStart) return 'finalReview';
  return 'learning';
}

/** Days left from `today` to `last`, both included; 0 once `last` has passed. */
export function daysLeftUntil(today: CalendarDay, last: CalendarDay): number {
  return Math.max(0, daysBetween(today, last) + 1);
}

/**
 * The due date as the current exam date allows it: a card scheduled for a later day (the exam
 * was moved earlier) is due on the last study day.
 */
export function effectiveDue(progress: CardProgress, timeline: Timeline): CalendarDay {
  return progress.dueDate < timeline.lastStudyDay ? progress.dueDate : timeline.lastStudyDay;
}

/**
 * A card is checked for the exam once it was answered GOOD or EASY inside the final window, on
 * a day after it was introduced. A checked card is not due again before the exam.
 */
export function isCheckedForExam(progress: CardProgress, timeline: Timeline): boolean {
  return (
    isPass(progress.lastGrade) &&
    progress.lastReviewedOn >= timeline.finalWindowStart &&
    progress.lastReviewedOn > progress.introducedOn
  );
}
