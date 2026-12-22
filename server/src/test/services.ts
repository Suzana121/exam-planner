import { randomUUID } from 'node:crypto';
import type { Services, StudyServices } from '../app.js';
import { createPasswordHasher } from '../auth/passwords.js';
import { createSessionCookie } from '../auth/session.js';
import { createTokenService } from '../auth/tokens.js';
import type { CalendarDay } from '../calendar/day.js';
import { createDocumentReader } from '../exams/import/documents/worker.js';
import type { Card, CardRepository, CardText, Exam, ExamRepository } from '../exams/repository.js';
import type { CardProgress, Grade } from '../scheduler/index.js';
import type { ProgressRepository } from '../study/repository.js';
import type { User, UserRepository } from '../users/repository.js';

/** The fixed "today" of route tests. */
export const TEST_TODAY = '2026-12-22' as CalendarDay;

/** Same contract as the Prisma repository, kept in a Map. */
export function createInMemoryUserRepository(): UserRepository {
  const users = new Map<string, User>();

  function insert(data: Pick<User, 'displayName' | 'passwordHash'> & Partial<User>): User {
    const user: User = {
      id: randomUUID(),
      email: null,
      parentId: null,
      // Strictly increasing, so "oldest first" is deterministic within one test.
      createdAt: new Date(Date.now() + users.size),
      ...data,
    };
    users.set(user.id, user);
    return user;
  }

  const repository: UserRepository = {
    findById: async (id) => users.get(id) ?? null,
    findByEmail: async (email) => [...users.values()].find((u) => u.email === email) ?? null,
    createAdult: async (data) =>
      [...users.values()].some((u) => u.email === data.email) ? null : insert(data),
    createChild: async (data) => insert(data),
    listChildren: async (parentId) =>
      [...users.values()]
        .filter((u) => u.parentId === parentId)
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
    listFamily: async (familyId) => {
      const guardian = users.get(familyId);
      const children = await repository.listChildren(familyId);
      return guardian ? [guardian, ...children] : children;
    },
    deleteChild: async (parentId, childId) =>
      users.get(childId)?.parentId === parentId && users.delete(childId),
  };
  return repository;
}

/** Same contracts as the Prisma repositories, kept in Maps that share one card store. */
export function createInMemoryStudyRepositories(): Omit<StudyServices, 'today'> {
  const exams = new Map<string, Exam>();
  const cards = new Map<string, Card>();
  const states = new Map<string, CardProgress>();
  const reviews = new Map<
    string,
    { cardId: string; examId: string; grade: Grade; reviewedOn: CalendarDay }
  >();
  let clock = Date.now();
  // Strictly increasing, so "oldest first" is deterministic within one test.
  const tick = () => new Date(clock++);

  const cardsOf = (examId: string) =>
    [...cards.values()]
      .filter((card) => card.examId === examId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  const statesOf = (examId: string) => cardsOf(examId).flatMap((card) => states.get(card.id) ?? []);

  /** The exams of these learners, each learner's nearest first (as Prisma orders them). */
  const examsOf = (ownerIds: string[]) =>
    [...exams.values()]
      .filter((exam) => ownerIds.includes(exam.ownerId))
      .sort(
        (a, b) =>
          a.examDate.localeCompare(b.examDate) || a.createdAt.getTime() - b.createdAt.getTime(),
      )
      .map((exam) => ({ ...exam, cardCount: cardsOf(exam.id).length }));

  function insertCards(examId: string, texts: CardText[]): Card[] {
    const created = texts.map(({ front, back }) => ({
      id: randomUUID(),
      examId,
      front,
      back,
      createdAt: tick(),
    }));
    for (const card of created) cards.set(card.id, card);
    return created;
  }

  const examRepository: ExamRepository = {
    listByOwners: async (ownerIds) => examsOf(ownerIds),
    findById: async (id) => exams.get(id) ?? null,
    create: async (data) => {
      const exam: Exam = { id: randomUUID(), createdAt: tick(), ...data };
      exams.set(exam.id, exam);
      return exam;
    },
    update: async (id, data) => {
      const exam = exams.get(id);
      if (!exam) return null;
      const updated = { ...exam, ...data };
      exams.set(id, updated);
      return updated;
    },
    delete: async (id) => {
      for (const card of cardsOf(id)) {
        states.delete(card.id);
        cards.delete(card.id);
      }
      for (const [reviewId, review] of reviews) if (review.examId === id) reviews.delete(reviewId);
      return exams.delete(id);
    },
  };

  const cardRepository: CardRepository = {
    listByExam: async (examId) => cardsOf(examId),
    count: async (examId) => cardsOf(examId).length,
    create: async (examId, text) => (exams.has(examId) ? insertCards(examId, [text])[0]! : null),
    addMany: async (examId, pick) => {
      if (!exams.has(examId)) return null;
      // Pick first, so a picker that throws leaves nothing behind, as a rolled-back transaction.
      return insertCards(examId, pick(cardsOf(examId))).length;
    },
    update: async (examId, cardId, data) => {
      const card = cards.get(cardId);
      if (card?.examId !== examId) return null;
      const updated = { ...card, ...data };
      cards.set(cardId, updated);
      return updated;
    },
    delete: async (examId, cardId) => {
      if (cards.get(cardId)?.examId !== examId) return false;
      states.delete(cardId);
      for (const [reviewId, review] of reviews)
        if (review.cardId === cardId) reviews.delete(reviewId);
      return cards.delete(cardId);
    },
  };

  const progressRepository: ProgressRepository = {
    listByExam: async (examId) => statesOf(examId),
    listByExams: async (examIds) => {
      const byExam = examIds.map((examId) => [examId, statesOf(examId)] as const);
      return new Map(byExam.filter(([, list]) => list.length > 0));
    },
    answersByDay: async (examIds, from) => {
      const counts = new Map<string, { examId: string; day: CalendarDay; answers: number }>();
      for (const { examId, reviewedOn } of reviews.values()) {
        if (!examIds.includes(examId) || reviewedOn < from) continue;
        const key = `${examId}:${reviewedOn}`;
        const row = counts.get(key) ?? { examId, day: reviewedOn, answers: 0 };
        row.answers += 1;
        counts.set(key, row);
      }
      return [...counts.values()];
    },
    recordReview: async ({ examId, cardId, reviewId, grade, reviewedOn }, next) => {
      if (cards.get(cardId)?.examId !== examId) return null;
      const seen = reviews.get(reviewId);
      if (seen) {
        return seen.cardId === cardId
          ? { status: 'duplicate', progress: states.get(cardId)!, grade: seen.grade }
          : { status: 'conflict' };
      }
      // Compute first, so a `next` that throws leaves nothing behind, as a rolled-back transaction.
      const progress = next(states.get(cardId) ?? null);
      states.set(cardId, progress);
      reviews.set(reviewId, { cardId, examId, grade, reviewedOn });
      return { status: 'recorded', progress, grade };
    },
  };

  return { exams: examRepository, cards: cardRepository, progress: progressRepository };
}

/**
 * Real bcrypt (at its minimum cost) and real JWTs, with users kept in memory.
 * Tests exercise the same code paths as production, minus the database.
 */
export function createTestServices(overrides: Partial<Services['auth']> = {}): Services {
  return {
    health: { pingDatabase: async () => {} },
    auth: {
      users: createInMemoryUserRepository(),
      passwords: createPasswordHasher(4),
      tokens: createTokenService('test-secret-that-is-at-least-32-characters', 3600),
      cookie: createSessionCookie({ secure: false }),
      rateLimit: { windowMs: 60_000, limit: 100 },
      ...overrides,
    },
    study: { ...createInMemoryStudyRepositories(), today: () => TEST_TODAY },
    documents: { reader: createDocumentReader(), rateLimit: { windowMs: 60_000, limit: 100 } },
  };
}
