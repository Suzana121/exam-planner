/**
 * A calendar day, independent of time zones: `YYYY-MM-DD`.
 *
 * Exams happen on a day, not at an instant, so the app never compares Dates for "which day".
 * "Today" is taken once, in the app's time zone (`todayIn`), and everything after that is day
 * arithmetic on these strings. ISO strings also sort and compare correctly as plain text.
 */
export type CalendarDay = string & { readonly __brand: 'CalendarDay' };

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Returns the day for a valid `YYYY-MM-DD` string (a real date, so no 2026-02-30), else null. */
export function parseCalendarDay(value: string): CalendarDay | null {
  const match = DAY_PATTERN.exec(value);
  if (!match) return null;
  const [, year, month, day] = match.map(Number) as [number, number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  const valid =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return valid ? (value as CalendarDay) : null;
}

/** The calendar day it is at `now` in the IANA time zone `timeZone`, e.g. Asia/Jerusalem. */
export function todayIn(timeZone: string, now: Date): CalendarDay {
  // en-CA formats dates as YYYY-MM-DD.
  const text = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  return text as CalendarDay;
}

/** True when `timeZone` is a zone name the runtime knows. */
export function isTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** Prisma maps `@db.Date` columns to a Date at midnight UTC. */
export function toDbDate(day: CalendarDay): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

export function fromDbDate(date: Date): CalendarDay {
  return date.toISOString().slice(0, 10) as CalendarDay;
}

export function addDays(day: CalendarDay, days: number): CalendarDay {
  return fromDbDate(new Date(toDbDate(day).getTime() + days * MS_PER_DAY));
}

/** Whole days from `from` to `to`: 1 for tomorrow, 0 for the same day, negative for the past. */
export function daysBetween(from: CalendarDay, to: CalendarDay): number {
  // Both are midnight UTC, which has no daylight saving, so the division is exact.
  return Math.round((toDbDate(to).getTime() - toDbDate(from).getTime()) / MS_PER_DAY);
}
