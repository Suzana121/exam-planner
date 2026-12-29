import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { addDays, type CalendarDay } from '../calendar/day.js';
import { signUpGuardian } from '../test/family.js';
import { createTestServices, TEST_TODAY } from '../test/services.js';

type Agent = Awaited<ReturnType<typeof signUpGuardian>>['agent'];

let app: ReturnType<typeof createApp>;
let today: CalendarDay;

beforeEach(() => {
  const services = createTestServices();
  today = TEST_TODAY;
  services.study.today = () => today;
  app = createApp(services);
});

/** Creates an exam `daysAway` days from today with `count` cards, for the agent's own profile. */
async function examWithCards(
  agent: Agent,
  {
    daysAway,
    count,
    dailyMinutes = 15,
    learnerId,
  }: {
    daysAway: number;
    count: number;
    dailyMinutes?: number;
    learnerId?: string;
  },
) {
  const { body } = await agent
    .post('/api/exams')
    .send({ title: 'אנגלית', examDate: addDays(TEST_TODAY, daysAway), dailyMinutes, learnerId })
    .expect(201);
  const path = `/api/exams/${body.exam.id}`;
  if (count > 0) {
    const text = Array.from({ length: count }, (_, i) => `word${i + 1} – מילה ${i + 1}`).join('\n');
    await agent.post(`${path}/cards/import`).send({ text }).expect(201);
  }
  return path;
}

const answer = (
  agent: Agent,
  exam: string,
  cardId: string,
  grade: string,
  reviewId = randomUUID(),
) => agent.post(`${exam}/reviews`).send({ cardId, grade, reviewId });

describe('GET /api/exams/:id/session', () => {
  it('returns today’s share of new cards with their text', async () => {
    const { agent } = await signUpGuardian(app);
    // Exam in 3 days: introduction days are today and tomorrow, so 2 of the 4 cards today.
    const exam = await examWithCards(agent, { daysAway: 3, count: 4 });

    const { body } = await agent.get(`${exam}/session`).expect(200);

    expect(body.session).toEqual({
      phase: 'learning',
      cards: [
        { id: expect.any(String), front: 'word1', back: 'מילה 1', kind: 'new' },
        { id: expect.any(String), front: 'word2', back: 'מילה 2', kind: 'new' },
      ],
      minutes: 1,
      answeredToday: 0,
      overCapacity: null,
      moreNewCards: 2,
      totalCards: 4,
    });
  });

  it('brings more new cards forward on request, once today’s plan is done', async () => {
    const { agent } = await signUpGuardian(app);
    // 8 cards, exam in 14 days: 1 new card a day.
    const exam = await examWithCards(agent, { daysAway: 14, count: 8 });
    const first = await agent.get(`${exam}/session`).expect(200);
    await answer(agent, exam, first.body.session.cards[0].id, 'GOOD').expect(200);

    const done = await agent.get(`${exam}/session`).expect(200);
    const more = await agent.get(`${exam}/session?more=true`).expect(200);

    expect(done.body.session).toMatchObject({ cards: [], moreNewCards: 5 });
    expect(more.body.session.cards.map((c: { front: string }) => c.front)).toEqual([
      'word2',
      'word3',
      'word4',
      'word5',
      'word6',
    ]);
    expect(more.body.session.moreNewCards).toBe(2);
    expect((await agent.get(`${exam}/session?more=1`)).status).toBe(400);
  });

  it('reports over capacity when the exam is too close, and gives the rest on request', async () => {
    const { agent } = await signUpGuardian(app);
    const exam = await examWithCards(agent, { daysAway: 1, count: 60, dailyMinutes: 5 });

    const capped = await agent.get(`${exam}/session`).expect(200);
    const extra = await agent.get(`${exam}/session?extra=true`).expect(200);

    // 5 minutes at 20 s a new card: 15 now, 45 left; all 60 take 20 minutes.
    expect(capped.body.session.cards).toHaveLength(15);
    expect(capped.body.session.overCapacity).toEqual({ deferred: 45, minutesNeeded: 20 });
    expect(extra.body.session.cards).toHaveLength(60);
    expect((await agent.get(`${exam}/session?extra=yes`)).status).toBe(400);
  });

  it('is empty once the exam has passed', async () => {
    const { agent } = await signUpGuardian(app);
    const exam = await examWithCards(agent, { daysAway: 0, count: 3 });
    today = addDays(TEST_TODAY, 1);

    const { body } = await agent.get(`${exam}/session`).expect(200);

    expect(body.session).toMatchObject({ phase: 'over', cards: [], overCapacity: null });
  });
});

describe('POST /api/exams/:id/reviews', () => {
  it('schedules the card and applies a repeated request only once', async () => {
    const { agent } = await signUpGuardian(app);
    const exam = await examWithCards(agent, { daysAway: 10, count: 1 });
    const [card] = (await agent.get(`${exam}/session`)).body.session.cards;
    const reviewId = randomUUID();

    const first = await answer(agent, exam, card.id, 'GOOD', reviewId).expect(200);
    const again = await answer(agent, exam, card.id, 'EASY', reviewId).expect(200);

    expect(first.body.review).toEqual({
      cardId: card.id,
      grade: 'GOOD',
      showAgain: false,
      dueDate: addDays(TEST_TODAY, 1),
      duplicate: false,
    });
    expect(again.body.review).toEqual({ ...first.body.review, duplicate: true });
    const { body } = await agent.get(`${exam}/progress`).expect(200);
    // Met only today: still being learned, however it went.
    expect(body.progress.counts).toMatchObject({ new: 0, learning: 1, mastered: 0 });
  });

  it('brings a card answered AGAIN back in today’s session', async () => {
    const { agent } = await signUpGuardian(app);
    const exam = await examWithCards(agent, { daysAway: 10, count: 1 });
    const [card] = (await agent.get(`${exam}/session`)).body.session.cards;

    const res = await answer(agent, exam, card.id, 'AGAIN').expect(200);

    expect(res.body.review).toMatchObject({ showAgain: true, dueDate: TEST_TODAY });
    const { body } = await agent.get(`${exam}/session`);
    expect(body.session.cards).toEqual([{ ...card, kind: 'again' }]);
    expect(body.session.answeredToday).toBe(1);
  });

  it.each([
    [{ grade: 'MAYBE' }, /הדירוג לא תקין/],
    [{ reviewId: 'not-a-uuid' }, /מזהה תקין/],
  ])('rejects %j', async (change, message) => {
    const { agent } = await signUpGuardian(app);
    const exam = await examWithCards(agent, { daysAway: 10, count: 1 });
    const [card] = (await agent.get(`${exam}/session`)).body.session.cards;

    const res = await agent
      .post(`${exam}/reviews`)
      .send({ cardId: card.id, grade: 'GOOD', reviewId: randomUUID(), ...change });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(message);
  });

  it('refuses a card of another exam, and a review id used for another card', async () => {
    const { agent } = await signUpGuardian(app);
    const english = await examWithCards(agent, { daysAway: 10, count: 2 });
    const other = await examWithCards(agent, { daysAway: 10, count: 1 });
    const [first, second] = (await agent.get(`${english}/cards`)).body.cards;
    const reviewId = randomUUID();
    await answer(agent, english, first.id, 'GOOD', reviewId).expect(200);

    const wrongExam = await answer(agent, other, first.id, 'GOOD');
    const reused = await answer(agent, english, second.id, 'GOOD', reviewId);

    expect(wrongExam.status).toBe(404);
    expect(wrongExam.body.error).toMatch(/הכרטיסייה הזאת לא נמצאה/);
    expect(reused.status).toBe(409);
  });

  it('refuses new answers after the exam day but accepts them on the day itself', async () => {
    const { agent } = await signUpGuardian(app);
    const exam = await examWithCards(agent, { daysAway: 0, count: 1 });
    const { body } = await agent.get(`${exam}/cards`);

    const reviewId = randomUUID();
    await answer(agent, exam, body.cards[0].id, 'GOOD', reviewId).expect(200);
    today = addDays(TEST_TODAY, 1);
    const late = await answer(agent, exam, body.cards[0].id, 'GOOD');
    // A retry of the answer given on the exam day is still acknowledged.
    const retry = await answer(agent, exam, body.cards[0].id, 'GOOD', reviewId);

    expect(retry.body.review).toMatchObject({ duplicate: true });
    expect(late.status).toBe(409);
    expect(late.body.error).toMatch(/המבחן הזה כבר עבר/);
  });
});

describe('who may study', () => {
  it('lets a guardian look at a child’s session and progress, but only the child answers', async () => {
    const guardian = await signUpGuardian(app);
    const child = await guardian.addChild('נועה');
    const exam = await examWithCards(guardian.agent, {
      daysAway: 10,
      count: 1,
      learnerId: child.id,
    });
    const [card] = (await guardian.agent.get(`${exam}/session`).expect(200)).body.session.cards;
    await guardian.agent.get(`${exam}/progress`).expect(200);

    const byGuardian = await answer(guardian.agent, exam, card.id, 'GOOD');
    const byChild = await answer(child.agent, exam, card.id, 'GOOD');

    expect(byGuardian.status).toBe(403);
    expect(byGuardian.body.error).toMatch(/עברו לפרופיל של הלומד/);
    expect(byChild.status).toBe(200);
  });

  it('keeps another family out of every study route', async () => {
    const owner = await signUpGuardian(app);
    const stranger = await signUpGuardian(app);
    const exam = await examWithCards(owner.agent, { daysAway: 10, count: 1 });
    const [card] = (await owner.agent.get(`${exam}/session`)).body.session.cards;

    await stranger.agent.get(`${exam}/session`).expect(404);
    await stranger.agent.get(`${exam}/progress`).expect(404);
    await answer(stranger.agent, exam, card.id, 'GOOD').expect(404);
  });

  it('requires signing in', async () => {
    const { agent } = await signUpGuardian(app);
    const exam = await examWithCards(agent, { daysAway: 10, count: 1 });

    await request(app).get(`${exam}/session`).expect(401);
  });
});

describe('GET /api/exams/:id/progress', () => {
  it('returns readiness, counts and a forecast', async () => {
    const { agent } = await signUpGuardian(app);
    const exam = await examWithCards(agent, { daysAway: 5, count: 6 });

    const { body } = await agent.get(`${exam}/progress`).expect(200);

    // 6 new cards over 4 introduction days: 2, 2, 1, 1; the forecast ends the day before the exam.
    expect(body.progress).toEqual({
      phase: 'learning',
      daysLeft: 5,
      readiness: 0,
      counts: { total: 6, new: 6, learning: 0, mastered: 0, dueToday: 0, overdue: 0 },
      forecast: [2, 2, 1, 1, 0].map((newCards, i) => ({
        day: addDays(TEST_TODAY, i),
        newCards,
        reviews: 0,
        minutes: newCards > 0 ? 1 : 0,
      })),
      activity: {
        days: [6, 5, 4, 3, 2, 1, 0].map((back) => ({
          day: addDays(TEST_TODAY, -back),
          answers: 0,
        })),
        streak: 0,
        answeredToday: 0,
        totalAnswers: 0,
      },
    });
  });

  it('counts answers per day over the last week and the streak', async () => {
    const { agent } = await signUpGuardian(app);
    const exam = await examWithCards(agent, { daysAway: 20, count: 10 });
    const answerOne = async () => {
      const [card] = (await agent.get(`${exam}/session`)).body.session.cards;
      await answer(agent, exam, card.id, 'GOOD').expect(200);
    };

    await answerOne(); // today
    today = addDays(TEST_TODAY, 1);
    await answerOne();
    await answerOne();
    today = addDays(TEST_TODAY, 3); // a day skipped
    await answerOne();

    const { body } = await agent.get(`${exam}/progress`).expect(200);
    expect(body.progress.activity).toEqual({
      days: [0, 0, 0, 1, 2, 0, 1].map((answers, i) => ({ day: addDays(today, i - 6), answers })),
      streak: 1,
      answeredToday: 1,
      totalAnswers: 4,
    });

    // The next day, before practising, the streak is still alive.
    today = addDays(TEST_TODAY, 4);
    const next = await agent.get(`${exam}/progress`).expect(200);
    expect(next.body.progress.activity).toMatchObject({ streak: 1, answeredToday: 0 });
  });
});
