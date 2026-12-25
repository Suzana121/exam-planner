import { randomUUID } from 'node:crypto';
import type { Services, StudyServices } from '../app.js';
import { createPasswordHasher } from '../auth/passwords.js';
import { createSessionCookie } from '../auth/session.js';
import { createTokenService } from '../auth/tokens.js';
import type { CalendarDay } from '../calendar/day.js';
import { randomJoinCode } from '../classrooms/joinCode.js';
import type {
  Classroom,
  ClassroomRepository,
  EnrolledClassroom,
} from '../classrooms/repository.js';
import { createDocumentReader } from '../exams/import/documents/worker.js';
import type { Card, CardRepository, CardText, Exam, ExamRepository } from '../exams/repository.js';
import type { CardProgress, Grade } from '../scheduler/index.js';
import type { ProgressRepository } from '../study/repository.js';
import { CHILD_ACCOUNT_TYPE, type User, type UserRepository } from '../users/repository.js';

/** The fixed "today" of route tests. */
export const TEST_TODAY = '2026-12-22' as CalendarDay;

/** Same contract as the Prisma repository, kept in a Map. */
export function createInMemoryUserRepository(): UserRepository {
  const users = new Map<string, User>();

  function insert(
    data: Pick<User, 'displayName' | 'passwordHash' | 'accountType'> & Partial<User>,
  ): User {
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
    createChild: async (data) => insert({ ...data, accountType: CHILD_ACCOUNT_TYPE }),
    setAccountType: async (id, accountType) => {
      const user = users.get(id);
      if (!user || user.parentId !== null) return null;
      const updated = { ...user, accountType };
      users.set(id, updated);
      return updated;
    },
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
  type StoredExam = Omit<Exam, 'deckOwnerId'>;
  const exams = new Map<string, StoredExam>();
  const decks = new Map<string, { id: string; ownerId: string; title: string }>();
  const cards = new Map<string, Card>();
  /** Progress by exam, then by card, as the (examId, cardId) primary key. */
  const states = new Map<string, Map<string, CardProgress>>();
  const reviews = new Map<
    string,
    { cardId: string; examId: string; grade: Grade; reviewedOn: CalendarDay }
  >();
  let clock = Date.now();
  // Strictly increasing, so "oldest first" is deterministic within one test.
  const tick = () => new Date(clock++);
  /** As Prisma returns it: with the deck owner joined in. */
  const toExam = (exam: StoredExam): Exam => ({
    ...exam,
    deckOwnerId: decks.get(exam.deckId)!.ownerId,
  });

  const cardsOf = (deckId: string) =>
    [...cards.values()]
      .filter((card) => card.deckId === deckId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  const statesOf = (examId: string) => {
    const exam = exams.get(examId);
    if (!exam) return [];
    const byCard = states.get(examId);
    return cardsOf(exam.deckId).flatMap((card) => byCard?.get(card.id) ?? []);
  };

  /** The exams of these learners, each learner's nearest first (as Prisma orders them). */
  const examsOf = (ownerIds: string[]) =>
    [...exams.values()]
      .filter((exam) => ownerIds.includes(exam.ownerId))
      .sort(
        (a, b) =>
          a.examDate.localeCompare(b.examDate) || a.createdAt.getTime() - b.createdAt.getTime(),
      )
      .map((exam) => ({ ...toExam(exam), cardCount: cardsOf(exam.deckId).length }));

  function insertCards(deckId: string, texts: CardText[]): Card[] {
    const created = texts.map(({ front, back }) => ({
      id: randomUUID(),
      deckId,
      front,
      back,
      createdAt: tick(),
    }));
    for (const card of created) cards.set(card.id, card);
    return created;
  }

  /** Removes progress and reviews that match, as the database cascades do. */
  function dropProgress(match: (row: { examId: string; cardId: string }) => boolean) {
    for (const [examId, byCard] of states) {
      for (const cardId of byCard.keys()) if (match({ examId, cardId })) byCard.delete(cardId);
    }
    for (const [reviewId, review] of reviews) if (match(review)) reviews.delete(reviewId);
  }

  const examRepository: ExamRepository = {
    listByOwners: async (ownerIds) => examsOf(ownerIds),
    findById: async (id) => {
      const exam = exams.get(id);
      return exam ? toExam(exam) : null;
    },
    create: async ({ deckId, ...data }) => {
      if (deckId === undefined) {
        deckId = randomUUID();
        decks.set(deckId, { id: deckId, ownerId: data.ownerId, title: data.title });
      } else if (!decks.has(deckId)) {
        throw new Error(`No deck ${deckId}`);
      }
      const exam: StoredExam = { id: randomUUID(), deckId, createdAt: tick(), ...data };
      exams.set(exam.id, exam);
      return toExam(exam);
    },
    update: async (id, data) => {
      const exam = exams.get(id);
      if (!exam) return null;
      const updated = { ...exam, ...data };
      exams.set(id, updated);
      return toExam(updated);
    },
    delete: async (id) => {
      const exam = exams.get(id);
      if (!exam) return false;
      dropProgress((row) => row.examId === id);
      exams.delete(id);
      if (![...exams.values()].some((other) => other.deckId === exam.deckId)) {
        for (const card of cardsOf(exam.deckId)) cards.delete(card.id);
        decks.delete(exam.deckId);
      }
      return true;
    },
  };

  const cardRepository: CardRepository = {
    listByDeck: async (deckId) => cardsOf(deckId),
    count: async (deckId) => cardsOf(deckId).length,
    create: async (deckId, text) => (decks.has(deckId) ? insertCards(deckId, [text])[0]! : null),
    addMany: async (deckId, pick) => {
      if (!decks.has(deckId)) return null;
      // Pick first, so a picker that throws leaves nothing behind, as a rolled-back transaction.
      return insertCards(deckId, pick(cardsOf(deckId))).length;
    },
    update: async (deckId, cardId, data) => {
      const card = cards.get(cardId);
      if (card?.deckId !== deckId) return null;
      const updated = { ...card, ...data };
      cards.set(cardId, updated);
      return updated;
    },
    delete: async (deckId, cardId) => {
      if (cards.get(cardId)?.deckId !== deckId) return false;
      dropProgress((row) => row.cardId === cardId);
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
      const exam = exams.get(examId);
      if (!exam || cards.get(cardId)?.deckId !== exam.deckId) return null;
      const byCard = states.get(examId) ?? new Map<string, CardProgress>();
      const seen = reviews.get(reviewId);
      if (seen) {
        return seen.cardId === cardId && seen.examId === examId
          ? { status: 'duplicate', progress: byCard.get(cardId)!, grade: seen.grade }
          : { status: 'conflict' };
      }
      // Compute first, so a `next` that throws leaves nothing behind, as a rolled-back transaction.
      const progress = next(byCard.get(cardId) ?? null);
      byCard.set(cardId, progress);
      states.set(examId, byCard);
      reviews.set(reviewId, { cardId, examId, grade, reviewedOn });
      return { status: 'recorded', progress, grade };
    },
  };

  return { exams: examRepository, cards: cardRepository, progress: progressRepository };
}

/**
 * Same contract as the Prisma classroom repository. Users come from `users`, so a deleted
 * learner drops out of every list, as the database cascades do.
 */
export function createInMemoryClassroomRepository(users: UserRepository): ClassroomRepository {
  type Stored = Omit<Classroom, 'teacherName' | 'studentCount'>;
  const classrooms = new Map<string, Stored>();
  /** By classroom, then learner, as the (classroomId, learnerId) primary key. */
  const enrollments = new Map<string, Map<string, Date>>();
  let clock = Date.now();
  // Strictly increasing, so "newest first" is deterministic within one test.
  const tick = () => new Date(clock++);
  // Kept from the start: these joins happen inside one query in Postgres, so tests that count
  // repository calls must not see them.
  const findUser = users.findById;

  /**
   * A user lookup for one repository call: each user is read once, as one SQL query reads each
   * row once, however many classrooms share a teacher or a learner.
   */
  function usersOnce() {
    const seen = new Map<string, Promise<User | null>>();
    return (id: string) => {
      let user = seen.get(id);
      if (!user) seen.set(id, (user = findUser(id)));
      return user;
    };
  }
  type FindUser = ReturnType<typeof usersOnce>;

  /** The learners of a classroom who still exist, with when they joined. */
  async function membersOf(classroomId: string) {
    const rows = [...(enrollments.get(classroomId) ?? [])];
    const learners = await Promise.all(rows.map(([id]) => findUser(id)));
    return rows.flatMap(([, joinedAt], i) => {
      const learner = learners[i];
      return learner ? [{ learner, joinedAt }] : [];
    });
  }

  /** Counted from the map; a deleted learner does not count (onDelete: Cascade). */
  async function countMembers(classroomId: string, find: FindUser) {
    const ids = [...(enrollments.get(classroomId)?.keys() ?? [])];
    return (await Promise.all(ids.map(find))).filter(Boolean).length;
  }

  async function toClassroom(stored: Stored, find = usersOnce()): Promise<Classroom | null> {
    const [teacher, studentCount] = await Promise.all([
      find(stored.teacherId),
      countMembers(stored.id, find),
    ]);
    if (!teacher) return null; // gone with its teacher (onDelete: Cascade)
    return { ...stored, teacherName: teacher.displayName, studentCount };
  }

  const read = async (stored: Stored | undefined) => (stored ? toClassroom(stored) : null);
  const all = async (list: Stored[]) => {
    const find = usersOnce();
    const found = await Promise.all(list.map((stored) => toClassroom(stored, find)));
    return found.filter((c): c is Classroom => c !== null);
  };
  const codeTaken = (joinCode: string, except?: string) =>
    [...classrooms.values()].some((c) => c.joinCode === joinCode && c.id !== except);

  return {
    listTeaching: async (teacherId) =>
      all(
        [...classrooms.values()]
          .filter((c) => c.teacherId === teacherId)
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
      ),
    countTeaching: async (teacherId) =>
      [...classrooms.values()].filter((c) => c.teacherId === teacherId).length,
    listEnrolled: async (learnerId) => {
      const find = usersOnce();
      if (!(await find(learnerId))) return [];
      const list: EnrolledClassroom[] = [];
      for (const [classroomId, members] of enrollments) {
        const joinedAt = members.get(learnerId);
        const stored = classrooms.get(classroomId);
        const classroom = joinedAt && stored && (await toClassroom(stored, find));
        if (classroom) list.push({ ...classroom, joinedAt });
      }
      return list.sort((a, b) => b.joinedAt.getTime() - a.joinedAt.getTime());
    },
    findById: async (id) => read(classrooms.get(id)),
    findByCode: async (joinCode) =>
      read([...classrooms.values()].find((c) => c.joinCode === joinCode)),
    create: async (data) => {
      if (codeTaken(data.joinCode)) return 'taken';
      const stored: Stored = { id: randomUUID(), joinOpen: true, createdAt: tick(), ...data };
      const classroom = await toClassroom(stored);
      // An unknown teacher is an error, as the foreign key makes it in Postgres.
      if (!classroom) throw new Error(`No teacher ${data.teacherId}`);
      classrooms.set(stored.id, stored);
      return classroom;
    },
    update: async (id, data) => {
      const stored = classrooms.get(id);
      if (!stored) return null;
      const updated = { ...stored, ...data };
      classrooms.set(id, updated);
      return toClassroom(updated);
    },
    setCode: async (id, joinCode) => {
      const stored = classrooms.get(id);
      if (!stored) return null;
      if (codeTaken(joinCode, id)) return 'taken';
      const updated = { ...stored, joinCode };
      classrooms.set(id, updated);
      return toClassroom(updated);
    },
    delete: async (id) => {
      enrollments.delete(id);
      return classrooms.delete(id);
    },
    listStudents: async (classroomId) =>
      (await membersOf(classroomId))
        .sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime())
        .map(({ learner, joinedAt }) => ({
          id: learner.id,
          displayName: learner.displayName,
          joinedAt,
        })),
    enroll: async (classroomId, learnerId) => {
      if (!classrooms.has(classroomId) || !(await findUser(learnerId))) return null;
      const members = enrollments.get(classroomId) ?? new Map<string, Date>();
      const existing = members.get(learnerId);
      if (existing) return { joinedAt: existing, alreadyJoined: true };
      const joinedAt = tick();
      members.set(learnerId, joinedAt);
      enrollments.set(classroomId, members);
      return { joinedAt, alreadyJoined: false };
    },
    findEnrollments: async (classroomId, learnerIds) => {
      const members = enrollments.get(classroomId);
      return learnerIds.flatMap((learnerId) => {
        const joinedAt = members?.get(learnerId);
        return joinedAt ? [{ learnerId, joinedAt }] : [];
      });
    },
    unenroll: async (classroomId, learnerId) =>
      enrollments.get(classroomId)?.delete(learnerId) ?? false,
  };
}

/**
 * Real bcrypt (at its minimum cost) and real JWTs, with users kept in memory.
 * Tests exercise the same code paths as production, minus the database.
 */
export function createTestServices(overrides: Partial<Services['auth']> = {}): Services {
  const users = overrides.users ?? createInMemoryUserRepository();
  return {
    health: { pingDatabase: async () => {} },
    auth: {
      users,
      passwords: createPasswordHasher(4),
      tokens: createTokenService('test-secret-that-is-at-least-32-characters', 3600),
      cookie: createSessionCookie({ secure: false }),
      rateLimit: { windowMs: 60_000, limit: 100 },
      ...overrides,
    },
    study: { ...createInMemoryStudyRepositories(), today: () => TEST_TODAY },
    documents: { reader: createDocumentReader(), rateLimit: { windowMs: 60_000, limit: 100 } },
    classrooms: {
      classrooms: createInMemoryClassroomRepository(users),
      randomCode: () => randomJoinCode(),
      // As in production, so the limit itself is tested.
      joinRateLimit: {
        perFamily: { windowMs: 60_000, limit: 10 },
        perIp: { windowMs: 60_000, limit: 30 },
      },
    },
  };
}
