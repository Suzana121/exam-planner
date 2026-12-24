import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp, type Services } from '../app.js';
import { addDays } from '../calendar/day.js';
import { lastDays } from '../study/activity.js';
import { signUpGuardian } from '../test/family.js';
import { createTestServices, TEST_TODAY } from '../test/services.js';

type Agent = ReturnType<typeof request.agent>;

let services: Services;
let app: ReturnType<typeof createApp>;

beforeEach(() => {
  services = createTestServices();
  app = createApp(services);
});

/** An exam for `learnerId` (created by the guardian) with `count` cards. */
async function examFor(guardian: Agent, learnerId: string, title: string, count: number) {
  const { body } = await guardian
    .post('/api/exams')
    .send({ title, examDate: addDays(TEST_TODAY, 10), dailyMinutes: 15, learnerId })
    .expect(201);
  const text = Array.from({ length: count }, (_, i) => `w${i} – מ${i}`).join('\n');
  if (count > 0) await guardian.post(`/api/exams/${body.exam.id}/cards/import`).send({ text });
  return body.exam.id as string;
}

/** The learner answers every card in today's session GOOD. */
async function practise(learner: Agent, examId: string) {
  const { body } = await learner.get(`/api/exams/${examId}/session`).expect(200);
  for (const card of body.session.cards) {
    await learner
      .post(`/api/exams/${examId}/reviews`)
      .send({ cardId: card.id, grade: 'GOOD', reviewId: randomUUID() })
      .expect(200);
  }
  return body.session.cards.length as number;
}

describe('GET /api/overview', () => {
  it('shows each child with practised today, streak and readiness per exam', async () => {
    const family = await signUpGuardian(app);
    const noa = await family.addChild('נועה');
    const omer = await family.addChild('עומר');
    const math = await examFor(family.agent, noa.id, 'חשבון', 2);
    await examFor(family.agent, noa.id, 'אנגלית', 0);
    const answered = await practise(noa.agent, math);

    const { body } = await family.agent.get('/api/overview').expect(200);

    expect(answered).toBe(1); // 2 cards over 8 introduction days: 1 today
    expect(body.children).toEqual([
      {
        id: noa.id,
        displayName: 'נועה',
        streak: 1,
        answeredToday: 1,
        week: expect.any(Array),
        exams: [
          expect.objectContaining({ id: math, title: 'חשבון', readiness: 50, answeredToday: 1 }),
          expect.objectContaining({
            title: 'אנגלית',
            cardCount: 0,
            readiness: 0,
            answeredToday: 0,
          }),
        ],
      },
      {
        id: omer.id,
        displayName: 'עומר',
        streak: 0,
        answeredToday: 0,
        week: expect.any(Array),
        exams: [],
      },
    ]);
  });

  it('shows only the guardian’s own children', async () => {
    const family = await signUpGuardian(app);
    const other = await signUpGuardian(app);
    const stranger = await other.addChild('זר');
    await examFor(other.agent, stranger.id, 'סוד', 1);

    const { body } = await family.agent.get('/api/overview').expect(200);
    expect(body).toEqual({ children: [] });
  });

  it('is for guardians only', async () => {
    const family = await signUpGuardian(app);
    const child = await family.addChild('נועה');

    await child.agent.get('/api/overview').expect(403);
    await request(app).get('/api/overview').expect(401);
  });

  it('reads the same number of times for one exam or many (no query per exam)', async () => {
    const family = await signUpGuardian(app);
    const noa = await family.addChild('נועה');
    const calls = countCalls(services);
    await examFor(family.agent, noa.id, 'א', 1);

    calls.reset();
    await family.agent.get('/api/overview').expect(200);
    const withOne = calls.total();

    const omer = await family.addChild('עומר');
    for (const title of ['ב', 'ג']) await examFor(family.agent, noa.id, title, 2);
    await examFor(family.agent, omer.id, 'ד', 1);
    calls.reset();
    await family.agent.get('/api/overview').expect(200);

    expect(calls.total()).toBe(withOne);
  });
});

describe('GET /api/exams with progress', () => {
  it('gives each exam its readiness and today’s answers, and the learner’s streak', async () => {
    const family = await signUpGuardian(app);
    const noa = await family.addChild('נועה');
    const math = await examFor(family.agent, noa.id, 'חשבון', 4);
    await practise(noa.agent, math);

    const own = await noa.agent.get('/api/exams').expect(200);
    const viaGuardian = await family.agent.get(`/api/exams?learnerId=${noa.id}`).expect(200);

    expect(own.body.exams).toEqual([
      expect.objectContaining({ id: math, cardCount: 4, readiness: 25, answeredToday: 1 }),
    ]);
    expect(own.body.learner).toEqual({
      streak: 1,
      answeredToday: 1,
      // Seven days, oldest first, today last.
      week: lastDays(TEST_TODAY, 7).map((day) => ({ day, answers: day === TEST_TODAY ? 1 : 0 })),
    });
    expect(viaGuardian.body).toEqual(own.body);
  });
});

/** Counts the calls to every repository method, i.e. the queries a request makes. */
function countCalls({ study, auth }: Services) {
  let count = 0;
  for (const repository of [study.exams, study.cards, study.progress, auth.users]) {
    const methods = repository as unknown as Record<string, (...args: unknown[]) => unknown>;
    for (const [name, method] of Object.entries(methods)) {
      methods[name] = (...args) => {
        count += 1;
        return method(...args);
      };
    }
  }
  return { reset: () => (count = 0), total: () => count };
}
