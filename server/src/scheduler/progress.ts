import { addDays, daysBetween, type CalendarDay } from '../calendar/day.js';
import { newCardsLeftToday, planNewCards } from './plan.js';
import { openReviews, splitDeck, upcomingReviewDays } from './deck.js';
import { minutesFor } from './session.js';
import {
  daysLeftUntil,
  effectiveDue,
  examTimeline,
  isCheckedForExam,
  phaseOf,
  type Phase,
  type Timeline,
} from './timeline.js';
import { isPass, type CardProgress, type ExamPlan, type StudyCard } from './types.js';

/** How many days `forecast` looks ahead, today included. */
export const FORECAST_DAYS = 7;

export interface ForecastDay {
  day: CalendarDay;
  newCards: number;
  reviews: number;
  /** The estimated time, as the session estimates it. */
  minutes: number;
}

export interface ExamProgress {
  phase: Phase;
  /** 0 on the exam day, negative after it. */
  daysLeft: number;
  /** 0–100, see `readiness`. */
  readiness: number;
  counts: {
    total: number;
    /** Not introduced yet. */
    new: number;
    /** Introduced, not mastered. */
    learning: number;
    mastered: number;
    /** Reviews due today, overdue ones included. */
    dueToday: number;
    overdue: number;
  };
  forecast: ForecastDay[];
}

interface Input {
  cards: StudyCard[];
  progress: CardProgress[];
  today: CalendarDay;
  exam: ExamPlan;
}

/**
 * Latest answer GOOD or EASY on a day after the card was introduced, and not overdue (or already
 * checked in the final window). A card met only today is still being learned, however it went:
 * remembering it a minute after reading it says little about the exam.
 */
function isMastered(p: CardProgress, timeline: Timeline, today: CalendarDay): boolean {
  return (
    isPass(p.lastGrade) &&
    p.lastReviewedOn > p.introducedOn &&
    (isCheckedForExam(p, timeline) || effectiveDue(p, timeline) >= today)
  );
}

/**
 * Readiness from the exam's card count and its progress alone, for lists of many exams that
 * do not load every card. Progress rows go with their card, so they are all of live cards.
 */
export function readinessOf(
  total: number,
  progress: CardProgress[],
  today: CalendarDay,
  examDate: CalendarDay,
): number {
  const timeline = examTimeline(examDate);
  return percent(progress.filter((p) => isMastered(p, timeline, today)).length, total);
}

/** The shared groundwork of the functions below. */
function analyse({ cards, progress, today, exam }: Input) {
  const timeline = examTimeline(exam.examDate);
  const { seen } = splitDeck(cards, progress);
  // On the exam day and after it nothing is due any more.
  const beforeExam = today < exam.examDate;
  const open = beforeExam ? openReviews(seen, today, timeline) : [];
  const reviewDays = beforeExam ? upcomingReviewDays(seen, today, timeline) : [];
  const mastered = seen.filter((p) => isMastered(p, timeline, today)).length;
  return { timeline, seen, open, reviewDays, mastered };
}

const percent = (part: number, total: number) => (total ? Math.round((100 * part) / total) : 0);

/**
 * Readiness, 0–100: the share of ALL the exam's cards that are mastered, i.e. whose latest
 * answer, on a day after the card was introduced, was GOOD or EASY and that are not overdue (or
 * were already checked in the final window). Cards never seen count against it: an unseen card
 * cannot be recalled in the exam.
 */
export function readiness(input: Input): number {
  return percent(analyse(input).mastered, input.cards.length);
}

/**
 * The expected work for the coming days (today first, the day before the exam last): new cards
 * by the even-spread plan, and reviews by today's known due dates. Cards answered today count
 * on the day they are due next (not today: today's answer was their review). Reviews that
 * future answers will create are not modelled, so later days are a lower bound.
 */
export function forecast(input: Input, analysis = analyse(input)): ForecastDay[] {
  const { cards, today, exam } = input;
  const { timeline, seen, reviewDays } = analysis;
  const reviewsOn = new Map<CalendarDay, number>();
  for (const day of reviewDays) reviewsOn.set(day, (reviewsOn.get(day) ?? 0) + 1);
  const introducedToday = seen.filter((p) => p.introducedOn === today).length;
  let notIntroduced = cards.length - seen.length;
  const length = Math.min(FORECAST_DAYS, daysLeftUntil(today, timeline.lastStudyDay));

  return Array.from({ length }, (_, offset) => {
    const day = addDays(today, offset);
    const newCards =
      offset === 0
        ? newCardsLeftToday(notIntroduced, introducedToday, day, exam.examDate)
        : planNewCards(notIntroduced, day, exam.examDate);
    notIntroduced -= newCards;
    const reviews = reviewsOn.get(day) ?? 0;
    return { day, newCards, reviews, minutes: minutesFor(newCards, reviews) };
  });
}

/** Everything the dashboard shows about one exam. */
export function examProgress(input: Input): ExamProgress {
  const { cards, today, exam } = input;
  const analysis = analyse(input);
  const { timeline, seen, open, mastered } = analysis;
  const due = open.filter((p) => effectiveDue(p, timeline) <= today);

  return {
    phase: phaseOf(today, timeline),
    daysLeft: daysBetween(today, exam.examDate),
    readiness: percent(mastered, cards.length),
    counts: {
      total: cards.length,
      new: cards.length - seen.length,
      learning: seen.length - mastered,
      mastered,
      dueToday: due.length,
      overdue: due.filter((p) => effectiveDue(p, timeline) < today).length,
    },
    forecast: forecast(input, analysis),
  };
}
