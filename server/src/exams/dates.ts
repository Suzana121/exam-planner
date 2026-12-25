import type { CalendarDay } from '../calendar/day.js';
import { AppError } from '../http/errors.js';

// Date rules that need today, so they live outside the zod schemas (which check the format).
// Exams and assignments share the rules and the words.

const PAST_DATE = 'תאריך המבחן כבר עבר. בחרו את היום או תאריך מאוחר יותר.';

/** A 400 for an exam date before today: a new exam or a new share. */
export function assertNotPast(examDate: CalendarDay, today: CalendarDay): void {
  if (examDate < today) throw new AppError(400, PAST_DATE);
}

/**
 * A 400 for a changed date before today. A date that has passed may be sent back as it is (a
 * whole form), so an exam whose day has passed can still be renamed.
 */
export function assertDateChangeAllowed(
  newDate: CalendarDay | undefined,
  currentDate: CalendarDay,
  today: CalendarDay,
): void {
  if (newDate !== undefined && newDate !== currentDate) assertNotPast(newDate, today);
}
