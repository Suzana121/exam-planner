import { useEffect, useReducer, useRef, useState } from 'react';
import { ApiError, messageOf } from '../api/client';
import { newId } from '../lib/id';
import { getStudySession, postReview, type Grade, type StudySession } from '../api/study';
import { initialPractice, needsReload, practiceReducer, type PendingAnswer } from './practiceState';
import { useWarnBeforeUnload } from '../hooks/useWarnBeforeUnload';

/** Offline, a server error or a rate limit: the same answer may succeed later. */
const isRetryable = (err: unknown) =>
  !(err instanceof ApiError) ||
  err.status === 0 ||
  err.status === 408 ||
  err.status === 429 ||
  err.status >= 500;

/**
 * Runs a practice session: the reducer holds the queue, this sends the answers and reloads the
 * session when the queue runs out.
 */
export function usePractice(examId: string, first: StudySession) {
  const [state, dispatch] = useReducer(practiceReducer, first, initialPractice);
  /** Which "keep going" request is on its way, if any. */
  const [loading, setLoading] = useState<'all' | 'more' | null>(null);
  // The last turn an answer was sent for: a double tap within one render sends once. (The
  // reducer checks the turn too, so its state stays right whatever calls it.)
  const gradedTurn = useRef(-1);

  function send(answer: Pick<PendingAnswer, 'reviewId' | 'card' | 'grade'>) {
    const { reviewId, card, grade } = answer;
    postReview(examId, { cardId: card.id, grade, reviewId }).then(
      ({ review }) => dispatch({ type: 'saved', reviewId, showAgain: review.showAgain }),
      (err: unknown) =>
        dispatch(
          isRetryable(err)
            ? { type: 'failed', reviewId }
            : {
                type: 'rejected',
                reviewId,
                message: messageOf(err),
                examOver: err instanceof ApiError && err.status === 409,
              },
        ),
    );
  }

  function grade(value: Grade) {
    const card = state.queue[0];
    if (!card || !state.revealed || gradedTurn.current === state.answered) return;
    const reviewId = newId();
    gradedTurn.current = state.answered;
    dispatch({ type: 'grade', turn: state.answered, grade: value, reviewId });
    send({ reviewId, card, grade: value });
  }

  const failedAnswers = state.pending.filter((a) => a.status === 'failed');

  /** Sends failed answers again, with their original ids, and retries a failed reload. */
  function retry() {
    dispatch({ type: 'retry' });
    failedAnswers.forEach(send);
  }

  /**
   * `all`: "continue with everything", today's whole plan past the daily time. `more`: today's
   * plan is done and the learner wants more new cards. "More" is one batch: the reloads after it
   * ask for the plan again, so the day can end.
   */
  async function keepGoing(request: 'all' | 'more') {
    setLoading(request);
    try {
      const { session } = await getStudySession(examId, request);
      dispatch({ type: 'loaded', session, extra: request === 'all' || state.extra });
    } catch (err) {
      dispatch({ type: 'loadFailed', message: messageOf(err) });
    } finally {
      setLoading(null);
    }
  }

  // The queue is recomputed by the server, so an empty queue may still get more cards
  // (cards answered "again" earlier, or answers saved from another device).
  const reload = needsReload(state);
  const { extra } = state;
  useEffect(() => {
    if (!reload) return;
    const controller = new AbortController();
    getStudySession(examId, extra ? 'all' : 'plan', controller.signal).then(
      ({ session }) => dispatch({ type: 'loaded', session, extra }),
      (err: unknown) => {
        if (!controller.signal.aborted) dispatch({ type: 'loadFailed', message: messageOf(err) });
      },
    );
    return () => controller.abort();
  }, [reload, examId, extra]);

  // Closing the tab while an answer is unsaved would lose it: the browser asks first.
  const unsaved = state.pending.length > 0;
  useWarnBeforeUnload(unsaved);

  return {
    state,
    loading,
    failed: failedAnswers.length > 0,
    unsaved,
    start: () => dispatch({ type: 'start' }),
    reveal: () => dispatch({ type: 'reveal' }),
    grade,
    retry,
    loadAll: () => keepGoing('all'),
    learnMore: () => keepGoing('more'),
  };
}
