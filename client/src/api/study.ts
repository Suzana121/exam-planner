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

const studyPath = (examId: string, rest: string) => `${examApiPath(examId)}/${rest}`;

/** `extra`: ignore the daily time, the learner chose to keep going. */
export const getStudySession = (examId: string, extra: boolean, signal?: AbortSignal) =>
  apiFetch<{ session: StudySession }>(studyPath(examId, extra ? 'session?extra=true' : 'session'), {
    signal,
  });

/** `reviewId` is made once per answer and sent again on retry, so the server applies it once. */
export const postReview = (
  examId: string,
  body: { cardId: string; grade: Grade; reviewId: string },
) =>
  apiFetch<{ review: ReviewResult }>(studyPath(examId, 'reviews'), { method: 'POST', json: body });
