import type { CalendarDay } from '../calendar/day.js';
import { openReviews, splitDeck } from './deck.js';
import { evenShare, newCardsLeftToday } from './plan.js';
import {
  daysLeftUntil,
  effectiveDue,
  examTimeline,
  isCheckedForExam,
  phaseOf,
  type Phase,
  type Timeline,
} from './timeline.js';
import {
  comesBackToday,
  isPass,
  type CardProgress,
  type ExamPlan,
  type StudyCard,
} from './types.js';

/** Time estimates behind the daily cap: reading a new card takes longer than recalling one. */
export const SECONDS_PER_NEW_CARD = 20;
export const SECONDS_PER_REVIEW = 10;
/** The exam-day "last look" uses at most this share of the daily time. */
export const LAST_LOOK_SHARE = 0.5;
/** "Learn more cards": how many new cards one such request adds beyond today's share. */
export const MORE_NEW_CARDS = 5;

/** `again` = answered AGAIN earlier today and asked again at the end of the session. */
export type SessionKind = 'new' | 'review' | 'again';

export interface SessionItem {
  cardId: string;
  kind: SessionKind;
}

export interface DailySession {
  phase: Phase;
  /** In the order to show them. */
  items: SessionItem[];
  /** Estimated time for `items`. */
  minutes: number;
  /** Cards already answered today. */
  answeredToday: number;
  /** Set when today's plan does not fit in the time left: what was left for tomorrow. */
  overCapacity: { deferred: number; minutesNeeded: number } | null;
  /**
   * How many new cards "learn more" would bring forward now: up to `MORE_NEW_CARDS` of the
   * cards never seen and not in `items`. 0 on the exam day and after it.
   */
  moreNewCards: number;
}

const costOf = (kind: SessionKind) =>
  kind === 'new' ? SECONDS_PER_NEW_CARD : kind === 'review' ? SECONDS_PER_REVIEW : 0;

const toMinutes = (seconds: number) => Math.ceil(seconds / 60);

/** The estimated minutes of a day's work: 20 s per new card, 10 s per review, rounded up. */
export const minutesFor = (newCards: number, reviews: number) =>
  toMinutes(newCards * SECONDS_PER_NEW_CARD + reviews * SECONDS_PER_REVIEW);

/** Most overdue first, then the weakest (lowest ease). */
function byUrgency(timeline: Timeline) {
  return (a: CardProgress, b: CardProgress) =>
    effectiveDue(a, timeline).localeCompare(effectiveDue(b, timeline)) || a.ease - b.ease;
}

/** Forgotten or hard cards first, then the lowest ease, then the most lapses. */
function byWeakness(a: CardProgress, b: CardProgress): number {
  return (
    Number(isPass(a.lastGrade)) - Number(isPass(b.lastGrade)) ||
    a.ease - b.ease ||
    b.lapses - a.lapses
  );
}

/**
 * Reviews for today. Before the final window: every card that is due. In the final window
 * every card that is not checked for the exam yet is a candidate, and the day takes at least
 * an even share of them (so the last day does not get all of them), and at least all that are due.
 */
function reviewsForToday(
  seen: CardProgress[],
  today: CalendarDay,
  timeline: Timeline,
  phase: Phase,
) {
  const open = openReviews(seen, today, timeline);
  const due = open.filter((p) => effectiveDue(p, timeline) <= today);
  if (phase !== 'finalReview') return due.sort(byUrgency(timeline));

  // Cards introduced today cannot be checked today (a check must come on a later day).
  const unchecked = seen.filter((p) => p.introducedOn < today && !isCheckedForExam(p, timeline));
  const checkedToday = seen.filter(
    (p) => p.lastReviewedOn === today && isCheckedForExam(p, timeline),
  ).length;
  const share =
    evenShare(unchecked.length + checkedToday, daysLeftUntil(today, timeline.lastStudyDay)) -
    checkedToday;
  const candidates = open.filter((p) => p.introducedOn < today).sort(byUrgency(timeline));
  return candidates.slice(0, Math.max(due.length, share));
}

/** Takes items in priority order while they fit in the budget; the rest wait for tomorrow. */
const secondsOf = (items: SessionItem[]) => items.reduce((sum, i) => sum + costOf(i.kind), 0);

function fitInBudget(items: SessionItem[], budgetSeconds: number) {
  let used = 0;
  let taken = 0;
  for (const item of items) {
    if (used + costOf(item.kind) > budgetSeconds) break;
    used += costOf(item.kind);
    taken++;
  }
  return items.slice(0, taken);
}

/**
 * Builds today's practice queue from the current state.
 *
 * Priority when the plan does not fit in the time left today:
 *  1. today's share of new cards (oldest first): a card never seen cannot be recalled in the
 *     exam, and the share is what keeps "every card introduced in time";
 *  2. due reviews, most overdue first, then the weakest;
 *  3. in the final window, the even share of not-yet-checked cards.
 * What does not fit is reported in `overCapacity` and comes back tomorrow, when the plan is
 * recomputed. `ignoreCap` (the learner chose to keep going) returns the whole plan.
 * `moreNew` (the learner asked to learn more today) adds that many new cards beyond today's
 * share, past the daily time too. Nothing is stored about it: tomorrow's share is recomputed
 * from the cards left, so the days ahead simply get fewer.
 * Cards answered AGAIN today always come last and cost nothing: their time was already counted.
 */
export function buildDailySession({
  cards,
  progress,
  today,
  exam,
  ignoreCap = false,
  moreNew = 0,
}: {
  cards: StudyCard[];
  progress: CardProgress[];
  today: CalendarDay;
  exam: ExamPlan;
  ignoreCap?: boolean;
  moreNew?: number;
}): DailySession {
  const timeline = examTimeline(exam.examDate);
  const phase = phaseOf(today, timeline);
  const { seen, fresh } = splitDeck(cards, progress);

  const answered = seen.filter((p) => p.lastReviewedOn === today);
  const introducedToday = answered.filter((p) => p.introducedOn === today).length;
  const spentSeconds =
    introducedToday * SECONDS_PER_NEW_CARD +
    (answered.length - introducedToday) * SECONDS_PER_REVIEW;
  const again: SessionItem[] = answered
    .filter((p) => comesBackToday(p.lastGrade))
    .map((p) => ({ cardId: p.cardId, kind: 'again' }));
  const empty = {
    phase,
    items: [],
    minutes: 0,
    answeredToday: answered.length,
    overCapacity: null,
    moreNewCards: 0,
  };

  if (phase === 'over') return empty;

  let planned: SessionItem[];
  if (phase === 'examDay') {
    planned = seen
      .filter((p) => p.lastReviewedOn !== today)
      .sort(byWeakness)
      .map((p) => ({ cardId: p.cardId, kind: 'review' }));
  } else {
    const newCount =
      newCardsLeftToday(fresh.length, introducedToday, today, exam.examDate) + moreNew;
    planned = [
      ...fresh.slice(0, newCount).map((card): SessionItem => ({ cardId: card.id, kind: 'new' })),
      ...reviewsForToday(seen, today, timeline, phase).map((p): SessionItem => ({
        cardId: p.cardId,
        kind: 'review',
      })),
    ];
  }

  const share = phase === 'examDay' ? LAST_LOOK_SHARE : 1;
  const budget = Math.max(0, exam.dailyMinutes * 60 * share - spentSeconds);
  const fitting = ignoreCap || moreNew > 0 ? planned : fitInBudget(planned, budget);
  const items = [...fitting, ...again];
  const deferred = planned.length - fitting.length;
  const newInQueue = fitting.filter((item) => item.kind === 'new').length;

  return {
    ...empty,
    items,
    minutes: toMinutes(secondsOf(fitting) + again.length * SECONDS_PER_REVIEW),
    // The exam-day last look is optional by design, so it is never "over capacity".
    overCapacity:
      deferred > 0 && phase !== 'examDay'
        ? { deferred, minutesNeeded: toMinutes(secondsOf(planned)) }
        : null,
    moreNewCards: phase === 'examDay' ? 0 : Math.min(MORE_NEW_CARDS, fresh.length - newInQueue),
  };
}
