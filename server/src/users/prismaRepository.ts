import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import type { UserRepository } from './repository.js';

const UNIQUE_VIOLATION = 'P2002';

export function createPrismaUserRepository(prisma: PrismaClient): UserRepository {
  return {
    findById: (id) => prisma.user.findUnique({ where: { id } }),

    findByEmail: (email) => prisma.user.findUnique({ where: { email } }),

    createAdult: async (data) => {
      try {
        return await prisma.user.create({ data });
      } catch (err) {
        // The unique index is the source of truth, so two racing sign-ups cannot both win.
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === UNIQUE_VIOLATION) {
          return null;
        }
        throw err;
      }
    },

    createChild: (data) => prisma.user.create({ data }),

    listChildren: (parentId) =>
      prisma.user.findMany({ where: { parentId }, orderBy: { createdAt: 'asc' } }),

    listFamily: async (familyId) => {
      const family = await prisma.user.findMany({
        where: { OR: [{ id: familyId }, { parentId: familyId }] },
        orderBy: { createdAt: 'asc' },
      });
      // Children are always created after their guardian, but the order should not rely on it.
      return family.sort((a, b) => Number(b.id === familyId) - Number(a.id === familyId));
    },

    deleteChild: async (parentId, childId) => {
      const { count } = await prisma.user.deleteMany({ where: { id: childId, parentId } });
      return count > 0;
    },
  };
}
