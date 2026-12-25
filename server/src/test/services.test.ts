import { describe, expect, it } from 'vitest';
import { createInMemoryUserRepository } from './services.js';

// The in-memory twin keeps the Prisma repository's contract (see users/prismaRepository.test.ts).
describe('in-memory user repository', () => {
  it('changes an adult’s type and keeps a child profile a pupil', async () => {
    const users = createInMemoryUserRepository();
    const parent = await users.createAdult({
      email: 'dana@example.com',
      passwordHash: 'h',
      displayName: 'דנה',
      accountType: 'STUDENT',
    });
    if (!parent) throw new Error('setup failed');
    const child = await users.createChild({
      parentId: parent.id,
      passwordHash: 'h',
      displayName: 'ג',
    });

    expect(child.accountType).toBe('PUPIL');
    expect((await users.setAccountType(parent.id, 'PARENT'))?.accountType).toBe('PARENT');
    expect((await users.findById(parent.id))?.accountType).toBe('PARENT');
    expect(await users.setAccountType(child.id, 'TEACHER')).toBeNull();
    expect((await users.findById(child.id))?.accountType).toBe('PUPIL');
    expect(await users.setAccountType('no-such-user', 'PARENT')).toBeNull();
  });
});
