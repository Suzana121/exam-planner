import { addDays, type CalendarDay } from '../calendar/day.js';

/**
 * Daily activity from the review log: pure functions of `(answers per day, today)`, like the
 * scheduler. Days are calendar days in the app's time zone (a review's `reviewedOn`), so an
 * answer at 00:30 in Jerusalem already counts for the new day.
 */

/** How many days the activity chart shows, today included. */
export const ACTIVITY_DAYS = 7;

/**
 * How far back a streak is counted. Reading further would cost a query over the whole log for
 * a number nobody needs exactly: a streak this long is shown as at least this many days.
 */
export const STREAK_LOOKBACK_DAYS = 365;

export interface DayAnswers {
  day: CalendarDay;
  answers: number;
}

/** The first day the activity queries need: enough for the longest streak counted. */
export const activityFrom = (today: CalendarDay) => addDays(today, -STREAK_LOOKBACK_DAYS);

/** The last `count` days, oldest first, today last. */
export function lastDays(today: CalendarDay, count: number): CalendarDay[] {
  return Array.from({ length: count }, (_, i) => addDays(today, i - count + 1));
}

/** Answers on each of the last ACTIVITY_DAYS days, oldest first, 0 for a day without any. */
export function weekActivity(rows: Iterable<DayAnswers>, today: CalendarDay): DayAnswers[] {
  return weekOf(totalsByDay(rows), today);
}

function weekOf(byDay: Map<CalendarDay, number>, today: CalendarDay): DayAnswers[] {
  return lastDays(today, ACTIVITY_DAYS).map((day) => ({ day, answers: byDay.get(day) ?? 0 }));
}

/**
 * Consecutive days with at least one answer, ending today, or yesterday when nothing was
 * answered yet today (the streak is still alive until the day ends). 0 otherwise.
 */
export function currentStreak(rows: Iterable<DayAnswers>, today: CalendarDay): number {
  return streakOf(totalsByDay(rows), today);
}

function streakOf(byDay: Map<CalendarDay, number>, today: CalendarDay): number {
  const active = (day: CalendarDay) => (byDay.get(day) ?? 0) > 0;
  let day = active(today) ? today : addDays(today, -1);
  let streak = 0;
  while (active(day)) {
    streak += 1;
    day = addDays(day, -1);
  }
  return streak;
}

/** Answers per day, summed over every row of that day (rows of several exams merge). */
function totalsByDay(rows: Iterable<DayAnswers>): Map<CalendarDay, number> {
  const totals = new Map<CalendarDay, number>();
  for (const { day, answers } of rows) totals.set(day, (totals.get(day) ?? 0) + answers);
  return totals;
}

/** The summary the progress screen shows under the chart. */
export function activityOf(rows: DayAnswers[], today: CalendarDay) {
  const byDay = totalsByDay(rows);
  const days = weekOf(byDay, today);
  return {
    days,
    streak: streakOf(byDay, today),
    answeredToday: days.at(-1)!.answers,
    /**
     * Answers in the period the rows cover (STREAK_LOOKBACK_DAYS), for the final summary.
     * Preparing for one exam for over a year is not a case worth a second query.
     */
    totalAnswers: rows.reduce((sum, row) => sum + row.answers, 0),
  };
}
