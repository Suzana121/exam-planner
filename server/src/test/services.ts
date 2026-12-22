import { randomUUID } from 'node:crypto';
import type { Services } from '../app.js';
import { createPasswordHasher } from '../auth/passwords.js';
import { createSessionCookie } from '../auth/session.js';
import { createTokenService } from '../auth/tokens.js';
import type { User, UserRepository } from '../users/repository.js';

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
  };
}
