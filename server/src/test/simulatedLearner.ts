import { addDays, type CalendarDay } from '../calendar/day.js';
import {
  buildDailySession,
  gradeCard,
  SECONDS_PER_NEW_CARD,
  SECONDS_PER_REVIEW,
  type CardProgress,
  type DailySession,
  type Grade,
  type StudyCard,
} from '../scheduler/index.js';

/** mulberry32: a tiny seeded random generator, so every simulation run is the same. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SimulationOptions {
  cardCount: number;
  /** Days from the first day to the exam day. */
  daysUntilExam: number;
  dailyMinutes?: number;
  start?: CalendarDay;
  /** Day indexes (0 = first day) on which the learner does not practise. */
  skippedDays?: number[];
  /** Cards imported at the start of a given day index. */
  addCards?: { onDay: number; count: number };
  seed?: number;
}

export interface SimulatedDay {
  day: CalendarDay;
  session: DailySession;
  /** First answers only; requeued AGAIN cards come on top of the cap. */
  newAnswered: number;
  reviewsAnswered: number;
  requeued: number;
  /** Estimated seconds of the first answers, the part the cap limits. */
  seconds: number;
}

/**
 * Drives the scheduler day by day with a simulated learner. Each card gets a hidden difficulty;
 * the chance to recall it grows with every successful review. AGAIN answers go to the end of
 * the session (as the practice screen does) up to three more times.
 */
export function simulate(options: SimulationOptions) {
  const {
    cardCount,
    daysUntilExam,
    dailyMinutes = 15,
    start = '2027-01-01' as CalendarDay,
    skippedDays = [],
    addCards,
    seed = 42,
  } = options;
  const random = seededRandom(seed);
  const examDate = addDays(start, daysUntilExam);
  const exam = { examDate, dailyMinutes };
  const cards: StudyCard[] = [];
  const skill = new Map<string, number>();
  const progress = new Map<string, CardProgress>();
  /** Every day each card was answered on. */
  const answeredOn = new Map<string, CalendarDay[]>();
  const dueDates: CalendarDay[] = [];
  const days: SimulatedDay[] = [];

  const add = (count: number) => {
    for (let i = 0; i < count; i++) {
      const id = `card-${cards.length + 1}`;
      cards.push({ id });
      skill.set(id, 0.55 + random() * 0.35);
    }
  };

  function answer(cardId: string, retry: boolean): Grade {
    const reps = progress.get(cardId)?.reps ?? 0;
    const recall = retry ? 0.85 : 1 - (1 - skill.get(cardId)!) * 0.7 ** reps;
    if (random() > recall) return 'AGAIN';
    const roll = random();
    return roll < 0.15 ? 'HARD' : roll < 0.85 ? 'GOOD' : 'EASY';
  }

  function grade(cardId: string, value: Grade, day: CalendarDay) {
    const next = gradeCard(progress.get(cardId) ?? null, value, { cardId, today: day, examDate });
    progress.set(cardId, next);
    dueDates.push(next.dueDate);
    answeredOn.set(cardId, [...(answeredOn.get(cardId) ?? []), day]);
    return next;
  }

  add(cardCount);
  for (let index = 0; index <= daysUntilExam; index++) {
    const day = addDays(start, index);
    if (addCards?.onDay === index) add(addCards.count);
    if (skippedDays.includes(index)) continue;

    const session = buildDailySession({
      cards,
      progress: [...progress.values()],
      today: day,
      exam,
    });
    const queue = session.items.map((item) => ({ ...item, attempts: 0 }));
    const log = { day, session, newAnswered: 0, reviewsAnswered: 0, requeued: 0, seconds: 0 };
    while (queue.length > 0) {
      const item = queue.shift()!;
      if (item.attempts === 0 && item.kind === 'new') log.newAnswered++;
      if (item.attempts === 0 && item.kind === 'review') log.reviewsAnswered++;
      if (item.attempts > 0) log.requeued++;
      const result = grade(item.cardId, answer(item.cardId, item.attempts > 0), day);
      if (result.lastGrade === 'AGAIN' && item.attempts < 3) {
        queue.push({ ...item, attempts: item.attempts + 1 });
      }
    }
    log.seconds = log.newAnswered * SECONDS_PER_NEW_CARD + log.reviewsAnswered * SECONDS_PER_REVIEW;
    days.push(log);
  }

  return { cards, progress, answeredOn, dueDates, days, examDate, exam, start };
}
