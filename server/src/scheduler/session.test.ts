import { describe, expect, it } from 'vitest';
import { addDays, type CalendarDay } from '../calendar/day.js';
import { buildDailySession } from './session.js';
import type { CardProgress } from './types.js';

const today = '2027-01-01' as CalendarDay;
const inDays = (n: number) => addDays(today, n);
const cards = (n: number, prefix = 'c') =>
  Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i + 1}` }));

function seen(cardId: string, overrides: Partial<CardProgress> = {}): CardProgress {
  return {
    cardId,
    ease: 2.5,
    intervalDays: 3,
    dueDate: today,
    reps: 2,
    lapses: 0,
    introducedOn: inDays(-5),
    lastGrade: 'GOOD',
    lastReviewedOn: inDays(-3),
    ...overrides,
  };
}

const ids = (session: ReturnType<typeof buildDailySession>) => session.items.map((i) => i.cardId);

describe('buildDailySession', () => {
  it('puts today’s share of new cards first, then reviews: most overdue, then the weakest', () => {
    const progress = [
      seen('r1', { dueDate: today, ease: 2.5 }),
      seen('r2', { dueDate: inDays(-4) }),
      seen('r3', { dueDate: today, ease: 1.5 }),
      seen('later', { dueDate: inDays(2) }),
    ];
    const session = buildDailySession({
      cards: [...cards(2, 'n'), ...progress.map((p) => ({ id: p.cardId }))],
      progress,
      today,
      exam: { examDate: inDays(20), dailyMinutes: 15 },
    });

    // 2 new cards over 19 introduction days: 1 today, the oldest.
    expect(session.items).toEqual([
      { cardId: 'n1', kind: 'new' },
      { cardId: 'r2', kind: 'review' },
      { cardId: 'r3', kind: 'review' },
      { cardId: 'r1', kind: 'review' },
    ]);
    expect(session.minutes).toBe(1); // 20 s + 3 × 10 s
    expect(session.overCapacity).toBeNull();
  });

  it('cuts the lowest priority first when over capacity, and reports what was left', () => {
    // 9 new cards over 3 introduction days: 3 today. 5 minutes = 300 s: the 3 new cards
    // (60 s) leave room for 24 of the 30 reviews.
    const progress = cards(30, 'r').map((c, i) => seen(c.id, { dueDate: inDays(-(i % 3)) }));
    const session = buildDailySession({
      cards: [...cards(9, 'n'), ...cards(30, 'r')],
      progress,
      today,
      exam: { examDate: inDays(4), dailyMinutes: 5 },
    });

    expect(session.items.filter((i) => i.kind === 'new')).toHaveLength(3);
    expect(session.items.filter((i) => i.kind === 'review')).toHaveLength(24);
    expect(session.overCapacity).toEqual({ deferred: 6, minutesNeeded: 6 });
    // The ones left for tomorrow are the least overdue.
    const kept = new Set(ids(session));
    const left = progress.filter((p) => !kept.has(p.cardId));
    expect(left.every((p) => p.dueDate === today)).toBe(true);
  });

  it('counts the work already done today against the cap', () => {
    const answered = cards(80, 'd').map((c) =>
      seen(c.id, { lastReviewedOn: today, dueDate: inDays(3) }),
    );
    const due = cards(20, 'r').map((c) => seen(c.id));
    const session = buildDailySession({
      cards: [...cards(80, 'd'), ...cards(20, 'r')],
      progress: [...answered, ...due],
      today,
      exam: { examDate: inDays(20), dailyMinutes: 15 },
    });
    // 80 reviews took 800 of 900 s: 10 more fit.
    expect(session.items).toHaveLength(10);
    expect(session.answeredToday).toBe(80);
    expect(session.overCapacity).toMatchObject({ deferred: 10 });
  });

  it('brings back cards answered AGAIN today at the end, on top of the cap', () => {
    const progress = [
      seen('a1', { lastGrade: 'AGAIN', lastReviewedOn: today, dueDate: today }),
      seen('r1'),
    ];
    const session = buildDailySession({
      cards: cards(1, 'a').concat(cards(1, 'r')),
      progress,
      today,
      exam: { examDate: inDays(20), dailyMinutes: 5 },
    });
    expect(session.items).toEqual([
      { cardId: 'r1', kind: 'review' },
      { cardId: 'a1', kind: 'again' },
    ]);
  });

  describe('learning more today (moreNew)', () => {
    // 8 cards, 14 days: 1 new card a day. Today's one was answered GOOD.
    const exam = { examDate: inDays(14), dailyMinutes: 1 };
    const progress = [
      seen('n1', { introducedOn: today, lastReviewedOn: today, dueDate: inDays(1) }),
    ];
    const deck = cards(8, 'n');

    it('has nothing left after today’s share, and says how many unseen cards remain', () => {
      const session = buildDailySession({ cards: deck, progress, today, exam });
      expect(session.items).toEqual([]);
      expect(session.moreNewCards).toBe(5);
    });

    it('brings the next new cards forward, past the daily time', () => {
      const session = buildDailySession({ cards: deck, progress, today, exam, moreNew: 5 });
      expect(ids(session)).toEqual(['n2', 'n3', 'n4', 'n5', 'n6']);
      expect(session.overCapacity).toBeNull();
      expect(session.moreNewCards).toBe(2);
    });

    it('stops at the cards that are left', () => {
      const almost = deck.slice(0, 3);
      const session = buildDailySession({ cards: almost, progress, today, exam, moreNew: 5 });
      expect(ids(session)).toEqual(['n2', 'n3']);
      expect(session.moreNewCards).toBe(0);
    });

    it('adds nothing on the exam day', () => {
      const session = buildDailySession({
        cards: deck,
        progress,
        today: inDays(14),
        exam,
        moreNew: 5,
      });
      expect(session.items.some((i) => i.kind === 'new')).toBe(false);
      expect(session.moreNewCards).toBe(0);
    });
  });

  it('treats a card due after a moved-forward exam as due on the last study day', () => {
    const progress = [seen('r1', { dueDate: inDays(30) })];
    const session = buildDailySession({
      cards: cards(1, 'r'),
      progress,
      today,
      exam: { examDate: inDays(1), dailyMinutes: 15 },
    });
    expect(ids(session)).toEqual(['r1']);
  });

  it('ignores progress of cards that are no longer in the exam', () => {
    const session = buildDailySession({
      cards: cards(1, 'n'),
      progress: [seen('deleted')],
      today,
      exam: { examDate: inDays(20), dailyMinutes: 15 },
    });
    expect(ids(session)).toEqual(['n1']);
  });

  describe('in the final window', () => {
    const examDate = inDays(2); // today is examDate − 2
    const progress = cards(10, 'r').map((c, i) =>
      seen(c.id, { dueDate: inDays(1), ease: 2 + i / 10 }),
    );

    it('checks an even share of the cards today even if they are due tomorrow', () => {
      const session = buildDailySession({
        cards: cards(10, 'r'),
        progress,
        today,
        exam: { examDate, dailyMinutes: 15 },
      });
      // 10 unchecked cards over 2 days: 5 today, the weakest first.
      expect(ids(session)).toEqual(['r1', 'r2', 'r3', 'r4', 'r5']);
    });

    it('does not ask again on the last day for a card already checked in the window', () => {
      const checked = progress.map((p, i) =>
        i < 5 ? { ...p, lastReviewedOn: today, lastGrade: 'GOOD' as const } : p,
      );
      const session = buildDailySession({
        cards: cards(10, 'r'),
        progress: checked,
        today: inDays(1),
        exam: { examDate, dailyMinutes: 15 },
      });
      expect(ids(session)).toEqual(['r6', 'r7', 'r8', 'r9', 'r10']);
    });
  });

  describe('on the exam day', () => {
    it('gives a last look at the weakest cards, within half the daily time', () => {
      const progress = [
        ...cards(60, 'g').map((c) => seen(c.id, { ease: 2.6 })),
        seen('weak', { lastGrade: 'HARD', ease: 2.6 }),
        seen('low', { ease: 1.4 }),
      ];
      const session = buildDailySession({
        cards: [...cards(60, 'g'), { id: 'weak' }, { id: 'low' }],
        progress,
        today,
        exam: { examDate: today, dailyMinutes: 10 },
      });
      // 5 minutes at 10 s a card.
      expect(session.items).toHaveLength(30);
      expect(ids(session).slice(0, 2)).toEqual(['weak', 'low']);
      expect(session.overCapacity).toBeNull();
    });
  });
});
