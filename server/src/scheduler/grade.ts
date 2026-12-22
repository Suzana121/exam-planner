import { addDays, daysBetween, type CalendarDay } from '../calendar/day.js';
import { examTimeline } from './timeline.js';
import type { CardProgress, Grade } from './types.js';

export const START_EASE = 2.5;
export const MIN_EASE = 1.3;
const EASE_CHANGE: Record<Grade, number> = { AGAIN: -0.2, HARD: -0.15, GOOD: 0, EASY: 0.15 };
const HARD_FACTOR = 1.2;
const EASY_BONUS = 1.3;

/**
 * The SM-2 style interval, in days, before the exam is taken into account.
 * `previous` is 0 for a new card and after a lapse.
 */
function nextInterval(previous: number, grade: Exclude<Grade, 'AGAIN'>, ease: number): number {
  if (grade === 'HARD') return Math.max(1, Math.round(previous * HARD_FACTOR));
  if (grade === 'GOOD')
    return previous === 0 ? 1 : Math.max(previous + 1, Math.round(previous * ease));
  return previous === 0 ? 3 : Math.max(previous + 1, Math.round(previous * ease * EASY_BONUS));
}

const roundEase = (ease: number) => Math.max(MIN_EASE, Math.round(ease * 100) / 100);

/**
 * Applies an answer to a card and returns its new progress (`current` is null for a new card).
 *
 * - AGAIN is a lapse: the interval resets and the card is due today, so it comes back later in
 *   the same session (and, if skipped, is overdue tomorrow). Repeating AGAIN on the same day
 *   counts as one lapse: the ease penalty and the lapse are applied once per day.
 * - HARD / GOOD / EASY grow the interval as in SM-2, but the due date is capped at the day
 *   before the exam. The stored interval is the real gap (at least 1), so a capped card grows
 *   from there.
 * - On the exam day and after it the answer is recorded but nothing is rescheduled.
 */
export function gradeCard(
  current: CardProgress | null,
  grade: Grade,
  { cardId, today, examDate }: { cardId: string; today: CalendarDay; examDate: CalendarDay },
): CardProgress {
  const { lastStudyDay } = examTimeline(examDate);
  const previous = current ?? {
    cardId,
    ease: START_EASE,
    intervalDays: 0,
    // A card first answered on the exam day still gets a due date before it.
    dueDate: today < lastStudyDay ? today : lastStudyDay,
    reps: 0,
    lapses: 0,
    introducedOn: today,
  };
  const repeatedLapse =
    grade === 'AGAIN' && current?.lastGrade === 'AGAIN' && current.lastReviewedOn === today;
  const answered = {
    ...previous,
    ease: repeatedLapse ? previous.ease : roundEase(previous.ease + EASE_CHANGE[grade]),
    reps: previous.reps + 1,
    lapses: previous.lapses + (grade === 'AGAIN' && current && !repeatedLapse ? 1 : 0),
    lastGrade: grade,
    lastReviewedOn: today,
  };

  if (today > lastStudyDay) return answered;
  if (grade === 'AGAIN') return { ...answered, intervalDays: 0, dueDate: today };

  const wanted = addDays(today, nextInterval(previous.intervalDays, grade, answered.ease));
  const dueDate = wanted < lastStudyDay ? wanted : lastStudyDay;
  return { ...answered, dueDate, intervalDays: Math.max(1, daysBetween(today, dueDate)) };
}
