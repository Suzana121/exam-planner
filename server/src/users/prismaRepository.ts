import { nullOn, RECORD_NOT_FOUND, UNIQUE_VIOLATION } from '../db/prismaErrors.js';
import type { PrismaClient } from '../generated/prisma/client.js';
import { CHILD_ACCOUNT_TYPE, type UserRepository } from './repository.js';

export function createPrismaUserRepository(prisma: PrismaClient): UserRepository {
  return {
    findById: (id) => prisma.user.findUnique({ where: { id } }),

    findByEmail: (email) => prisma.user.findUnique({ where: { email } }),

    // The unique index is the source of truth, so two racing sign-ups cannot both win.
    createAdult: (data) => nullOn(UNIQUE_VIOLATION, prisma.user.create({ data })),

    createChild: (data) =>
      prisma.user.create({ data: { ...data, accountType: CHILD_ACCOUNT_TYPE } }),

    // Adults only: a child profile stays a pupil, so it matches no row here.
    setAccountType: (id, accountType) =>
      nullOn(
        RECORD_NOT_FOUND,
        prisma.user.update({ where: { id, parentId: null }, data: { accountType } }),
      ),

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
