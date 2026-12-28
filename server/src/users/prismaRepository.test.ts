import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from '../db.js';
import type { PrismaClient } from '../generated/prisma/client.js';
import { createPrismaUserRepository } from './prismaRepository.js';
import type { UserRepository } from './repository.js';

/**
 * Checks the Prisma repository against a real Postgres, so the in-memory fake used by the
 * route tests keeps the same contract. Runs only when TEST_DATABASE_URL is set (`npm run test:db`).
 */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('Prisma user repository', () => {
  let prisma: PrismaClient;
  let users: UserRepository;
  // A unique suffix keeps runs independent; cleanup removes only what this run created.
  const run = randomUUID();
  const email = (name: string) => `${name}-${run}@example.com`;

  beforeAll(() => {
    if (!url || !new URL(url).pathname.endsWith('_test')) {
      throw new Error('TEST_DATABASE_URL must point to a database whose name ends in _test');
    }
    prisma = createPrismaClient(url);
    users = createPrismaUserRepository(prisma);
  });

  afterAll(async () => {
    // Children go with their guardian (onDelete: Cascade).
    await prisma?.user.deleteMany({ where: { email: { endsWith: `-${run}@example.com` } } });
    await prisma?.$disconnect();
  });

  const adult = (name: string) => ({
    email: email(name),
    passwordHash: 'hash',
    displayName: name,
    accountType: 'STUDENT' as const,
  });

  it('returns null instead of throwing when the email is taken', async () => {
    expect(await users.createAdult(adult('dana'))).not.toBeNull();

    expect(await users.createAdult(adult('dana'))).toBeNull();
  });

  it('makes child profiles pupils and changes an adult’s type', async () => {
    const parent = await users.createAdult(adult('types'));
    if (!parent) throw new Error('setup failed');
    const child = await users.createChild({
      parentId: parent.id,
      passwordHash: 'h',
      displayName: 'ג',
    });

    expect(child.accountType).toBe('PUPIL');
    expect((await users.setAccountType(parent.id, 'PARENT'))?.accountType).toBe('PARENT');
    expect((await users.findById(parent.id))?.accountType).toBe('PARENT');
    expect(await users.setAccountType('no-such-user', 'PARENT')).toBeNull();
  });

  it('keeps a child profile a pupil', async () => {
    const parent = await users.createAdult(adult('pupil'));
    if (!parent) throw new Error('setup failed');
    const child = await users.createChild({
      parentId: parent.id,
      passwordHash: 'h',
      displayName: 'ג',
    });

    expect(await users.setAccountType(child.id, 'TEACHER')).toBeNull();
    expect((await users.findById(child.id))?.accountType).toBe('PUPIL');
  });

  it('lists children oldest first and deletes only the parent’s own', async () => {
    const parent = await users.createAdult(adult('parent'));
    const other = await users.createAdult(adult('other'));
    if (!parent || !other) throw new Error('setup failed');
    const first = await users.createChild({
      parentId: parent.id,
      passwordHash: 'h',
      displayName: 'א',
    });
    await users.createChild({ parentId: parent.id, passwordHash: 'h', displayName: 'ב' });

    expect((await users.listChildren(parent.id)).map((c) => c.displayName)).toEqual(['א', 'ב']);
    expect((await users.listFamily(parent.id)).map((u) => u.displayName)).toEqual([
      'parent',
      'א',
      'ב',
    ]);
    expect(await users.deleteChild(other.id, first.id)).toBe(false);
    expect(await users.deleteChild(parent.id, first.id)).toBe(true);
    expect(await users.findById(first.id)).toBeNull();
  });
});
