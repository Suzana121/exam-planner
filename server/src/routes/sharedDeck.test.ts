import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { addDays, type CalendarDay } from '../calendar/day.js';
import { MAX_CARDS_PER_DECK } from '../exams/schemas.js';
import { signUpGuardian } from '../test/family.js';
import { createTestServices, TEST_TODAY } from '../test/services.js';

type Agent = Awaited<ReturnType<typeof signUpGuardian>>['agent'];

let services: ReturnType<typeof createTestServices>;
let app: ReturnType<typeof createApp>;
let today: CalendarDay;

beforeEach(() => {
  services = createTestServices();
  today = TEST_TODAY;
  services.study.today = () => today;
  app = createApp(services);
});

async function createExam(agent: Agent, title = 'אנגלית') {
  const { body } = await agent
    .post('/api/exams')
    .send({ title, examDate: addDays(TEST_TODAY, 10), dailyMinutes: 15 })
    .expect(201);
  return body.exam.id as string;
}

const importText = (agent: Agent, examId: string, text: string) =>
  agent.post(`/api/exams/${examId}/cards/import`).send({ text });

const answer = (agent: Agent, examId: string, cardId: string, reviewId = randomUUID()) =>
  agent.post(`/api/exams/${examId}/reviews`).send({ cardId, grade: 'GOOD', reviewId });

/**
 * A second exam for `ownerId` on the deck of `examId`. Decks get an API only in stage 7d, so the
 * repository makes it.
 */
async function examOnDeckOf(examId: string, ownerId: string, title = 'אנגלית') {
  const { deckId } = (await services.study.exams.findById(examId))!;
  const exam = await services.study.exams.create({
    ownerId,
    deckId,
    title,
    examDate: addDays(TEST_TODAY, 10),
    dailyMinutes: 15,
  });
  return exam.id;
}

/**
 * Two learners of different families, each with an exam on the same deck of three cards (the
 * first learner's).
 */
async function twoLearnersOneDeck() {
  const a = await signUpGuardian(app);
  const b = await signUpGuardian(app);
  const examA = await createExam(a.agent);
  const examB = await examOnDeckOf(examA, b.id);
  await importText(a.agent, examA, 'one – אחד\ntwo – שתיים\nthree – שלוש').expect(201);
  const { body } = await a.agent.get(`/api/exams/${examA}/cards`).expect(200);
  const cardIds = (body.cards as { id: string }[]).map((card) => card.id);
  return { a: a.agent, b: b.agent, examA, examB, cardIds };
}

describe('two exams on one deck', () => {
  it('see the same cards but keep separate progress, readiness and sessions', async () => {
    const { a, b, examA, examB, cardIds } = await twoLearnersOneDeck();
    const [first] = cardIds;

    const cardsB = await b.get(`/api/exams/${examB}/cards`).expect(200);
    expect(cardsB.body.cards.map((c: { id: string }) => c.id)).toEqual(cardIds);

    await answer(a, examA, first!).expect(200);

    const [progressA, progressB] = await Promise.all([
      a.get(`/api/exams/${examA}/progress`).expect(200),
      b.get(`/api/exams/${examB}/progress`).expect(200),
    ]);
    expect(progressA.body.progress.counts).toMatchObject({ total: 3, new: 2 });
    expect(progressB.body.progress.counts).toMatchObject({ total: 3, new: 3 });
    expect(progressA.body.progress.activity.answeredToday).toBe(1);
    expect(progressB.body.progress.activity.answeredToday).toBe(0);

    const [listA, listB] = await Promise.all([
      a.get('/api/exams').expect(200),
      b.get('/api/exams').expect(200),
    ]);
    expect(listA.body.exams[0]).toMatchObject({ cardCount: 3, answeredToday: 1 });
    expect(listB.body.exams[0]).toMatchObject({ cardCount: 3, answeredToday: 0, readiness: 0 });

    // Remembered again the next day, the card counts as ready, for the first learner only.
    today = addDays(TEST_TODAY, 1);
    await answer(a, examA, first!).expect(200);
    const [nextA, nextB] = await Promise.all([
      a.get('/api/exams').expect(200),
      b.get('/api/exams').expect(200),
    ]);
    expect(nextA.body.exams[0].readiness).toBeGreaterThan(0);
    expect(nextB.body.exams[0].readiness).toBe(0);

    const sessionB = await b.get(`/api/exams/${examB}/session`).expect(200);
    expect(sessionB.body.session.answeredToday).toBe(0);
    expect(sessionB.body.session.cards.every((c: { kind: string }) => c.kind === 'new')).toBe(true);
  });

  it('answers 409 for a review id already used for the same card in the other exam', async () => {
    const { a, b, examA, examB, cardIds } = await twoLearnersOneDeck();
    const reviewId = randomUUID();
    await answer(a, examA, cardIds[0]!, reviewId).expect(200);

    await answer(b, examB, cardIds[0]!, reviewId).expect(409);
    await answer(a, examA, cardIds[0]!, reviewId).expect(200, /"duplicate":true/);
  });

  it('let only the deck author change the cards', async () => {
    const { b, examB, cardIds } = await twoLearnersOneDeck();

    await importText(b, examB, 'four – ארבע').expect(403);
    await b.post(`/api/exams/${examB}/cards`).send({ front: 'x', back: 'y' }).expect(403);
    await b.delete(`/api/exams/${examB}/cards/${cardIds[0]}`).expect(403);
  });

  it('share the card limit and the duplicate check', async () => {
    // A learner has one exam per deck, so the second is the guardian's child's; the guardian
    // wrote the deck and manages both.
    const { agent, addChild } = await signUpGuardian(app);
    const child = await addChild('נועה');
    const first = await createExam(agent, 'מועד א');
    const second = await examOnDeckOf(first, child.id, 'מועד ב');
    await importText(agent, first, 'one – אחד').expect(201);

    const again = await importText(agent, second, 'one – אחד\ntwo – שתיים').expect(201);
    expect(again.body.added).toBe(1);

    const filler = Array.from({ length: MAX_CARDS_PER_DECK - 2 }, (_, i) => `w${i} – מילה ${i}`);
    for (let i = 0; i < filler.length; i += 2_000) {
      await importText(agent, second, filler.slice(i, i + 2_000).join('\n')).expect(201);
    }
    for (const learnerId of [undefined, child.id]) {
      const list = (await agent.get('/api/exams').query({ learnerId }).expect(200)).body.exams;
      expect(list.map((exam: { cardCount: number }) => exam.cardCount)).toEqual([
        MAX_CARDS_PER_DECK,
      ]);
    }
    await agent.post(`/api/exams/${first}/cards`).send({ front: 'more', back: 'עוד' }).expect(400);
  });

  it('keep the deck while one of them remains, and drop it with the last', async () => {
    const { a, b, examA, examB, cardIds } = await twoLearnersOneDeck();
    await answer(b, examB, cardIds[0]!).expect(200);

    await a.delete(`/api/exams/${examA}`).expect(204);
    const left = await b.get(`/api/exams/${examB}/cards`).expect(200);
    expect(left.body.cards).toHaveLength(3);
    expect((await b.get(`/api/exams/${examB}/progress`).expect(200)).body.progress.counts.new).toBe(
      2,
    );

    const { deckId } = (await services.study.exams.findById(examB))!;
    await b.delete(`/api/exams/${examB}`).expect(204);
    expect(await services.study.cards.count(deckId)).toBe(0);
  });
});

describe('deleting an exam', () => {
  it('removes its personal deck and cards', async () => {
    const { agent } = await signUpGuardian(app);
    const examId = await createExam(agent);
    await importText(agent, examId, 'one – אחד').expect(201);
    const { deckId } = (await services.study.exams.findById(examId))!;

    await agent.delete(`/api/exams/${examId}`).expect(204);

    expect(await services.study.cards.count(deckId)).toBe(0);
    expect(await services.study.cards.create(deckId, { front: 'a', back: 'b' })).toBeNull();
  });
});
