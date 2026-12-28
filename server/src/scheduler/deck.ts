import type { CalendarDay } from '../calendar/day.js';
import { effectiveDue, isCheckedForExam, type Timeline } from './timeline.js';
import type { CardProgress, StudyCard } from './types.js';

/**
 * Splits an exam's cards into those already seen (with their progress, in card order) and
 * those never seen. Progress of cards no longer in the exam is ignored.
 */
export function splitDeck(cards: StudyCard[], progress: CardProgress[]) {
  const byCard = new Map(progress.map((p) => [p.cardId, p]));
  return {
    seen: cards.flatMap((card) => byCard.get(card.id) ?? []),
    fresh: cards.filter((card) => !byCard.has(card.id)),
  };
}

/** Seen cards that still need a review before the exam and were not answered today. */
export function openReviews(seen: CardProgress[], today: CalendarDay, timeline: Timeline) {
  return seen.filter((p) => p.lastReviewedOn !== today && !isCheckedForExam(p, timeline));
}

/**
 * The days on which seen cards come up for review before the exam (today at the earliest).
 * A card answered today counts on the day it is due next, and not at all if that is today
 * (answered AGAIN): today's answer was its review.
 */
export function upcomingReviewDays(seen: CardProgress[], today: CalendarDay, timeline: Timeline) {
  return seen.flatMap((p) => {
    if (isCheckedForExam(p, timeline)) return [];
    const due = effectiveDue(p, timeline);
    if (p.lastReviewedOn === today && due <= today) return [];
    return [due < today ? today : due];
  });
}
