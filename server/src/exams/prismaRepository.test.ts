import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CalendarDay } from '../calendar/day.js';
import { createPrismaClient } from '../db.js';
import type { PrismaClient } from '../generated/prisma/client.js';
import { createPrismaCardRepository, createPrismaExamRepository } from './prismaRepository.js';
import type { CardRepository, ExamRepository } from './repository.js';

/**
 * Checks the Prisma repositories against a real Postgres, so the in-memory fakes used by the
 * route tests keep the same contract. Runs only when TEST_DATABASE_URL is set (`npm run test:db`).
 */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('Prisma exam and card repositories', () => {
  let prisma: PrismaClient;
  let exams: ExamRepository;
  let cards: CardRepository;
  let ownerId: string;
  const run = randomUUID();
  const day = (value: string) => value as CalendarDay;

  beforeAll(async () => {
    if (!url || !new URL(url).pathname.endsWith('_test')) {
      throw new Error('TEST_DATABASE_URL must point to a database whose name ends in _test');
    }
    prisma = createPrismaClient(url);
    exams = createPrismaExamRepository(prisma);
    cards = createPrismaCardRepository(prisma);
    const owner = await prisma.user.create({
      data: { email: `owner-${run}@example.com`, passwordHash: 'h', displayName: 'owner' },
    });
    ownerId = owner.id;
  });

  afterAll(async () => {
    // Exams and cards go with their owner (onDelete: Cascade).
    await prisma?.user.deleteMany({ where: { email: `owner-${run}@example.com` } });
    await prisma?.$disconnect();
  });

  it('stores the exam day exactly, and lists the nearest first with card counts', async () => {
    const late = await exams.create({
      ownerId,
      title: 'late',
      examDate: day('2027-06-30'),
      dailyMinutes: 10,
    });
    const soon = await exams.create({
      ownerId,
      title: 'soon',
      examDate: day('2027-01-01'),
      dailyMinutes: 10,
    });
    await cards.create(soon.id, { front: 'a', back: '1' });

    const list = await exams.listByOwners([ownerId]);

    expect(soon.examDate).toBe('2027-01-01');
    expect(list.map((e) => [e.title, e.examDate, e.cardCount])).toEqual([
      ['soon', '2027-01-01', 1],
      ['late', '2027-06-30', 0],
    ]);
    expect(await exams.update(late.id, { examDate: day('2027-02-02') })).toMatchObject({
      examDate: '2027-02-02',
      title: 'late',
    });
    expect(await exams.delete(late.id)).toBe(true);
    expect(await exams.update(late.id, { title: 'x' })).toBeNull();
    expect(await exams.delete(late.id)).toBe(false);
  });

  it('lists the exams of several learners in one call, with card counts', async () => {
    const sibling = await prisma.user.create({
      data: { email: `sibling-${run}@example.com`, passwordHash: 'h', displayName: 'sib' },
    });
    try {
      const mine = await exams.create({
        ownerId,
        title: 'm',
        examDate: day('2027-03-01'),
        dailyMinutes: 5,
      });
      const theirs = await exams.create({
        ownerId: sibling.id,
        title: 's',
        examDate: day('2027-02-01'),
        dailyMinutes: 5,
      });
      await cards.create(theirs.id, { front: 'a', back: '1' });
      await cards.create(theirs.id, { front: 'b', back: '2' });

      const list = await exams.listByOwners([ownerId, sibling.id]);

      expect(list.filter((e) => [mine.id, theirs.id].includes(e.id)).map((e) => e.title)).toEqual([
        's',
        'm',
      ]);
      expect(list.find((e) => e.id === theirs.id)?.cardCount).toBe(2);
      expect(list.find((e) => e.id === mine.id)?.cardCount).toBe(0);
      expect(await exams.listByOwners([])).toEqual([]);
    } finally {
      await prisma.user.delete({ where: { id: sibling.id } });
    }
  });

  it('adds cards in order in one transaction, and rolls back when the planner throws', async () => {
    const exam = await exams.create({
      ownerId,
      title: 'cards',
      examDate: day('2027-01-01'),
      dailyMinutes: 10,
    });
    const texts = Array.from({ length: 50 }, (_, i) => ({ front: `f${i}`, back: `b${i}` }));

    const seen: number[] = [];
    const added = await cards.addMany(exam.id, (existing) => {
      seen.push(existing.length);
      return texts;
    });
    await expect(
      cards.addMany(exam.id, () => {
        throw new Error('stop');
      }),
    ).rejects.toThrow('stop');
    await cards.addMany(exam.id, (existing) => {
      seen.push(existing.length);
      return [];
    });

    expect(added).toBe(50);
    expect(seen).toEqual([0, 50]);
    expect((await cards.listByExam(exam.id)).map((c) => c.front)).toEqual(
      texts.map((t) => t.front),
    );
    expect(await cards.count(exam.id)).toBe(50);
    expect(await cards.addMany('no-such-exam', () => [])).toBeNull();
    expect(await cards.create('no-such-exam', { front: 'a', back: 'b' })).toBeNull();
  });

  it('lets concurrent adds to one exam take turns, so both see each other', async () => {
    const exam = await exams.create({
      ownerId,
      title: 'race',
      examDate: day('2027-01-01'),
      dailyMinutes: 10,
    });
    const card = { front: 'same', back: 'card' };
    // Each planner adds the card only if it is not there yet: the lock makes one see the other.
    const addOnce = () =>
      cards.addMany(exam.id, (existing) =>
        existing.some((c) => c.front === card.front) ? [] : [card],
      );

    await Promise.all([addOnce(), addOnce()]);

    expect(await cards.listByExam(exam.id)).toHaveLength(1);
  });

  it('updates and deletes a card only through its own exam', async () => {
    const a = await exams.create({
      ownerId,
      title: 'a',
      examDate: day('2027-01-01'),
      dailyMinutes: 5,
    });
    const b = await exams.create({
      ownerId,
      title: 'b',
      examDate: day('2027-01-01'),
      dailyMinutes: 5,
    });
    const card = await cards.create(a.id, { front: 'x', back: 'y' });
    if (!card) throw new Error('setup failed');

    expect(await cards.update(b.id, card.id, { back: 'z' })).toBeNull();
    expect(await cards.delete(b.id, card.id)).toBe(false);
    expect(await cards.update(a.id, card.id, { back: 'z' })).toMatchObject({ back: 'z' });
    expect(await cards.delete(a.id, card.id)).toBe(true);
  });
});
