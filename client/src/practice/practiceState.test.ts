import { describe, expect, it } from 'vitest';
import type { SessionCard, StudySession } from '../api/study';
import {
  initialPractice,
  needsReload,
  practiceReducer,
  requeue,
  type PracticeAction,
  type PracticeState,
} from './practiceState';

const card = (id: string): SessionCard => ({
  id,
  front: `front ${id}`,
  back: `back ${id}`,
  kind: 'new',
});

const session = (ids: string[], extra: Partial<StudySession> = {}): StudySession => ({
  phase: 'learning',
  cards: ids.map(card),
  minutes: ids.length,
  answeredToday: 0,
  overCapacity: null,
  moreNewCards: 0,
  totalCards: ids.length,
  ...extra,
});

const run = (state: PracticeState, ...actions: PracticeAction[]) =>
  actions.reduce(practiceReducer, state);

const ids = (state: PracticeState) => state.queue.map((c) => c.id);

/** Started, with the first card revealed. */
const started = (cardIds: string[]) =>
  run(initialPractice(session(cardIds)), { type: 'start' }, { type: 'reveal' });

const gradeNow = (
  state: PracticeState,
  reviewId: string,
): Extract<PracticeAction, { type: 'grade' }> => ({
  type: 'grade',
  turn: state.answered,
  grade: 'GOOD',
  reviewId,
});

describe('initialPractice', () => {
  it('opens on the intro when there are cards, on the finish when there are none', () => {
    expect(initialPractice(session(['a'])).stage).toBe('intro');
    expect(initialPractice(session([])).stage).toBe('done');
  });
});

describe('grading', () => {
  it('advances at once and keeps the answer pending with its id', () => {
    const state = started(['a', 'b']);
    const next = run(state, gradeNow(state, 'r1'));
    expect(ids(next)).toEqual(['b']);
    expect(next.answered).toBe(1);
    expect(next.revealed).toBe(false);
    expect(next.pending).toEqual([
      { reviewId: 'r1', card: card('a'), grade: 'GOOD', status: 'sending' },
    ]);
  });

  it('ignores a grade before the answer is shown', () => {
    const state = run(initialPractice(session(['a'])), { type: 'start' });
    expect(run(state, gradeNow(state, 'r1'))).toBe(state);
  });

  it('applies a double tap once: the second grade names a turn that is over', () => {
    const state = started(['a', 'b']);
    const tap = gradeNow(state, 'r1');
    const once = run(state, tap);
    const twice = run(once, { type: 'reveal' }, { ...tap, reviewId: 'r2' });
    expect(twice.pending.map((a) => a.reviewId)).toEqual(['r1']);
    expect(ids(twice)).toEqual(['b']);
  });
});

describe('requeue', () => {
  it('puts the card a few places later, never in place of the card on screen', () => {
    const queue = ['b', 'c', 'd', 'e', 'f'].map(card);
    expect(requeue(queue, card('a')).map((c) => c.id)).toEqual(['b', 'c', 'd', 'a', 'e', 'f']);
    expect(requeue(queue.slice(0, 1), card('a')).map((c) => c.id)).toEqual(['b', 'a']);
  });

  it('makes the card next when it is the only one left', () => {
    expect(requeue([], card('a')).map((c) => c.id)).toEqual(['a']);
  });

  it('does not add a card that is already queued', () => {
    const queue = [card('a'), card('b')];
    expect(requeue(queue, card('b'))).toBe(queue);
  });
});

describe('saving answers', () => {
  it('brings an "again" card back later when the server says so', () => {
    let state = started(['a', 'b', 'c', 'd', 'e']);
    state = run(state, { ...gradeNow(state, 'r1'), grade: 'AGAIN' });
    state = run(state, { type: 'saved', reviewId: 'r1', showAgain: true });
    expect(ids(state)).toEqual(['b', 'c', 'd', 'a', 'e']);
    expect(state.queue[3]?.kind).toBe('again');
    expect(state.pending).toEqual([]);
  });

  it('keeps a failed answer and resends it with the same id', () => {
    let state = started(['a', 'b']);
    state = run(state, gradeNow(state, 'r1'), { type: 'failed', reviewId: 'r1' });
    expect(state.pending[0]?.status).toBe('failed');
    state = run(state, { type: 'retry' });
    expect(state.pending).toEqual([
      { reviewId: 'r1', card: card('a'), grade: 'GOOD', status: 'sending' },
    ]);
    state = run(state, { type: 'saved', reviewId: 'r1', showAgain: false });
    expect(state.pending).toEqual([]);
  });

  it('drops an answer the server refused for good, says why, and carries on', () => {
    let state = started(['a', 'b']);
    state = run(state, gradeNow(state, 'r1'), {
      type: 'rejected',
      reviewId: 'r1',
      message: 'הכרטיסייה נמחקה',
      examOver: false,
    });
    expect(state.pending).toEqual([]);
    expect(state.notice).toBe('הכרטיסייה נמחקה');
    expect(state.error).toBeNull();
    expect(ids(state)).toEqual(['b']);
    expect(state.stage).toBe('practice');
  });

  it('ends practice when the exam passed during it', () => {
    let state = run(
      initialPractice(session(['a', 'b'], { moreNewCards: 5 })),
      { type: 'start' },
      { type: 'reveal' },
    );
    state = run(state, gradeNow(state, 'r1'), {
      type: 'rejected',
      reviewId: 'r1',
      message: 'המבחן הזה כבר עבר',
      examOver: true,
    });
    expect(state.stage).toBe('done');
    expect(state.session.phase).toBe('over');
    expect(state.queue).toEqual([]);
    // Nothing new can be learned once the exam has passed, so "learn more" is not offered.
    expect(state.session.moreNewCards).toBe(0);
    expect(needsReload(state)).toBe(false);
  });
});

describe('when the queue runs out', () => {
  it('reloads only after every answer is saved', () => {
    let state = started(['a']);
    state = run(state, gradeNow(state, 'r1'));
    expect(needsReload(state)).toBe(false);
    state = run(state, { type: 'saved', reviewId: 'r1', showAgain: false });
    expect(needsReload(state)).toBe(true);
  });

  it('does not reload when the last answer comes back as "again"', () => {
    let state = started(['a']);
    state = run(state, gradeNow(state, 'r1'), { type: 'saved', reviewId: 'r1', showAgain: true });
    expect(ids(state)).toEqual(['a']);
    expect(needsReload(state)).toBe(false);
  });

  it('carries on with cards the server still has, or finishes', () => {
    let state = started(['a']);
    state = run(state, gradeNow(state, 'r1'), { type: 'saved', reviewId: 'r1', showAgain: false });
    const more = run(state, { type: 'loaded', session: session(['x']), extra: false });
    expect(more.stage).toBe('practice');
    expect(ids(more)).toEqual(['x']);

    const none = run(state, {
      type: 'loaded',
      session: session([], { answeredToday: 1 }),
      extra: false,
    });
    expect(none.stage).toBe('done');
    expect(none.session.answeredToday).toBe(1);
  });

  it('never swaps out the card on screen', () => {
    const state = started(['a']);
    expect(run(state, { type: 'loaded', session: session(['x']), extra: true })).toBe(state);
  });
});

describe('continuing past the daily time', () => {
  it('replaces the intro queue with the whole plan and starts', () => {
    const intro = initialPractice(
      session(['a'], { overCapacity: { deferred: 2, minutesNeeded: 9 } }),
    );
    const all = run(intro, { type: 'loaded', session: session(['a', 'b', 'c']), extra: true });
    expect(all.stage).toBe('practice');
    expect(all.extra).toBe(true);
    expect(ids(all)).toEqual(['a', 'b', 'c']);
  });
});
