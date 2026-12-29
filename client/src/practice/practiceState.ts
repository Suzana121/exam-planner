import type { Grade, SessionCard, StudySession } from '../api/study';

/**
 * The practice screen's state, kept pure so the queue, requeue and retry rules are unit-tested
 * (practiceState.test.ts). Network calls live in usePractice; this only records what happened.
 */

/** An answer on its way to the server, or one that failed and waits for a retry. */
export interface PendingAnswer {
  /** Made once per answer and sent again on every retry, so the server applies it once. */
  reviewId: string;
  card: SessionCard;
  grade: Grade;
  status: 'sending' | 'failed';
}

export interface PracticeState {
  stage: 'intro' | 'practice' | 'done';
  /** What is left today; `queue[0]` is the card on screen. */
  queue: SessionCard[];
  /** Counts answers given on this screen. Also names the current turn, see `grade`. */
  answered: number;
  revealed: boolean;
  pending: PendingAnswer[];
  /** The last session the server sent: what the intro and the finish say. */
  session: StudySession;
  /** The learner chose to keep going past the daily time. */
  extra: boolean;
  /** Why the queue could not be refilled: "try again" fixes it. */
  error: string | null;
  /** Why the server refused an answer for good (e.g. its card was deleted). Retrying won't help. */
  notice: string | null;
}

export type PracticeAction =
  | { type: 'start' }
  | { type: 'reveal' }
  /** `turn` is `answered` as the learner saw it: a second tap on the same card is ignored. */
  | { type: 'grade'; turn: number; grade: Grade; reviewId: string }
  | { type: 'saved'; reviewId: string; showAgain: boolean }
  | { type: 'failed'; reviewId: string }
  /**
   * The server refused the answer for a reason a retry cannot fix. `examOver`: the exam day
   * passed during practice, so practice ends.
   */
  | { type: 'rejected'; reviewId: string; message: string; examOver: boolean }
  | { type: 'retry' }
  | { type: 'loaded'; session: StudySession; extra: boolean }
  | { type: 'loadFailed'; message: string };

/** A card answered "again" comes back after this many other cards (sooner if fewer are left). */
const REQUEUE_GAP = 3;

export function initialPractice(session: StudySession, extra = false): PracticeState {
  return {
    stage: session.cards.length > 0 ? 'intro' : 'done',
    queue: session.cards,
    answered: 0,
    revealed: false,
    pending: [],
    session,
    extra,
    error: null,
    notice: null,
  };
}

/** Puts a card back later in the queue, never in place of the card on screen. */
export function requeue(queue: SessionCard[], card: SessionCard): SessionCard[] {
  if (queue.some((c) => c.id === card.id)) return queue;
  const at = Math.min(REQUEUE_GAP, queue.length);
  return [...queue.slice(0, at), card, ...queue.slice(at)];
}

const withoutAnswer = (pending: PendingAnswer[], reviewId: string) =>
  pending.filter((answer) => answer.reviewId !== reviewId);

export function practiceReducer(state: PracticeState, action: PracticeAction): PracticeState {
  switch (action.type) {
    case 'start':
      return state.stage === 'intro' ? { ...state, stage: 'practice' } : state;

    case 'reveal':
      return state.stage === 'practice' && state.queue.length > 0
        ? { ...state, revealed: true }
        : state;

    case 'grade': {
      const [card, ...rest] = state.queue;
      if (
        state.stage !== 'practice' ||
        !card ||
        !state.revealed ||
        action.turn !== state.answered
      ) {
        return state;
      }
      // Optimistic: the next card shows at once, the answer is saved behind it.
      return {
        ...state,
        queue: rest,
        answered: state.answered + 1,
        revealed: false,
        notice: null,
        pending: [
          ...state.pending,
          { reviewId: action.reviewId, card, grade: action.grade, status: 'sending' },
        ],
      };
    }

    case 'saved': {
      const answer = state.pending.find((a) => a.reviewId === action.reviewId);
      if (!answer) return state;
      return {
        ...state,
        pending: withoutAnswer(state.pending, action.reviewId),
        queue: action.showAgain
          ? requeue(state.queue, { ...answer.card, kind: 'again' })
          : state.queue,
      };
    }

    case 'failed':
      return {
        ...state,
        pending: state.pending.map((a) =>
          a.reviewId === action.reviewId ? { ...a, status: 'failed' } : a,
        ),
      };

    case 'rejected': {
      const pending = withoutAnswer(state.pending, action.reviewId);
      if (!action.examOver) return { ...state, pending, notice: action.message };
      return {
        ...state,
        pending,
        stage: 'done',
        queue: [],
        notice: action.message,
        session: {
          ...state.session,
          phase: 'over',
          cards: [],
          overCapacity: null,
          moreNewCards: 0,
        },
      };
    }

    case 'retry':
      return {
        ...state,
        error: null,
        pending: state.pending.map((a) =>
          a.status === 'failed' ? { ...a, status: 'sending' } : a,
        ),
      };

    case 'loaded':
      // A reload replaces the queue only before practice starts or once it ran out:
      // a card on screen is never swapped out.
      if (state.stage === 'practice' && state.queue.length > 0) return state;
      return {
        ...state,
        session: action.session,
        extra: action.extra,
        queue: action.session.cards,
        revealed: false,
        error: null,
        stage: action.session.cards.length > 0 ? 'practice' : 'done',
      };

    case 'loadFailed':
      return { ...state, error: action.message };
  }
}

/** The queue ran out and every answer is saved: time to ask the server what is left. */
export const needsReload = (state: PracticeState) =>
  state.stage === 'practice' &&
  state.queue.length === 0 &&
  state.pending.length === 0 &&
  state.error === null;
