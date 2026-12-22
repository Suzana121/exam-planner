import type { CalendarDay } from '../calendar/day.js';
import { daysLeftUntil, examTimeline } from './timeline.js';

/** An even share of `remaining` over `days`, rounded up; everything when no days are left. */
export function evenShare(remaining: number, days: number): number {
  if (remaining <= 0) return 0;
  return days <= 0 ? remaining : Math.ceil(remaining / days);
}

/**
 * How many new cards to introduce on `today`: the cards not yet introduced, spread evenly over
 * the days left until the introduction deadline (examDate − BUFFER_DAYS). Recomputed every day
 * from the current state, so a skipped day raises the following days' share a little instead of
 * piling up. Past the deadline (cards added late, or days skipped) every remaining card is due
 * today. On the exam day and after it nothing new is introduced.
 */
export function planNewCards(remaining: number, today: CalendarDay, examDate: CalendarDay): number {
  if (today >= examDate) return 0;
  return evenShare(remaining, daysLeftUntil(today, examTimeline(examDate).lastIntroductionDay));
}

/**
 * Today's new-card quota, given that `introducedToday` cards were already introduced today.
 * Counting them keeps the quota stable while the learner works through the day.
 */
export function newCardsLeftToday(
  notIntroduced: number,
  introducedToday: number,
  today: CalendarDay,
  examDate: CalendarDay,
): number {
  const quota = planNewCards(notIntroduced + introducedToday, today, examDate);
  return Math.min(notIntroduced, Math.max(0, quota - introducedToday));
}
