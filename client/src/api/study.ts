import { apiFetch } from './client';
import { examApiPath } from './exams';

/** Mirrors SessionKind / phases in server/src/scheduler. */
export type Phase = 'learning' | 'finalReview' | 'examDay' | 'over';
export type CardKind = 'new' | 'review' | 'again';
export type Grade = 'AGAIN' | 'HARD' | 'GOOD' | 'EASY';

export interface SessionCard {
  id: string;
  front: string;
  back: string;
  kind: CardKind;
}

/** Mirrors the GET /api/exams/:examId/session body in server/src/routes/study.ts. */
export interface StudySession {
  phase: Phase;
  cards: SessionCard[];
  minutes: number;
  answeredToday: number;
  overCapacity: { deferred: number; minutesNeeded: number } | null;
  /** How many new cards "learn more" would bring forward now; 0 when none can. */
  moreNewCards: number;
  /** All the exam's cards, due today or not. */
  totalCards: number;
}

export interface ReviewResult {
  cardId: string;
  grade: Grade;
  /** The card comes back later in this session. */
  showAgain: boolean;
  dueDate: string;
  duplicate: boolean;
}

export interface DayAnswers {
  /** YYYY-MM-DD */
  day: string;
  answers: number;
}

/** Mirrors the GET /api/exams/:examId/progress body (server/src/scheduler/progress.ts + activity). */
export interface ExamProgress {
  phase: Phase;
  daysLeft: number;
  /** 0–100 */
  readiness: number;
  counts: {
    total: number;
    new: number;
    learning: number;
    mastered: number;
    dueToday: number;
    overdue: number;
  };
  /** From today up to the day before the exam, at most 7 days. */
  forecast: { day: string; newCards: number; reviews: number; minutes: number }[];
  activity: {
    /** The last 7 days, oldest first, today last. */
    days: DayAnswers[];
    streak: number;
    answeredToday: number;
    /** Every answer in the last year. */
    totalAnswers: number;
  };
}

const studyPath = (examId: string, rest: string) => `${examApiPath(examId)}/${rest}`;

/**
 * `plan`: today's plan within the daily time. `all`: the whole plan, past the daily time (the
 * learner chose to keep going). `more`: today's plan done, the learner asked for more new cards.
 */
export type SessionRequest = 'plan' | 'all' | 'more';

const SESSION_QUERY: Record<SessionRequest, string> = {
  plan: 'session',
  all: 'session?extra=true',
  more: 'session?more=true',
};

export const getStudySession = (examId: string, request: SessionRequest, signal?: AbortSignal) =>
  apiFetch<{ session: StudySession }>(studyPath(examId, SESSION_QUERY[request]), { signal });

/** `reviewId` is made once per answer and sent again on retry, so the server applies it once. */
export const postReview = (
  examId: string,
  body: { cardId: string; grade: Grade; reviewId: string },
) =>
  apiFetch<{ review: ReviewResult }>(studyPath(examId, 'reviews'), { method: 'POST', json: body });

export const getProgress = (examId: string, signal?: AbortSignal) =>
  apiFetch<{ progress: ExamProgress }>(studyPath(examId, 'progress'), { signal });
