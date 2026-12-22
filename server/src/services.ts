import type { Services } from './app.js';
import { createPasswordHasher } from './auth/passwords.js';
import { createSessionCookie, SESSION_MAX_AGE_SECONDS } from './auth/session.js';
import { createTokenService } from './auth/tokens.js';
import { todayIn } from './calendar/day.js';
import type { Env } from './config/env.js';
import {
  createPrismaCardRepository,
  createPrismaExamRepository,
} from './exams/prismaRepository.js';
import { createDocumentReader } from './exams/import/documents/worker.js';
import type { PrismaClient } from './generated/prisma/client.js';
import { createPrismaProgressRepository } from './study/prismaRepository.js';
import { createPrismaUserRepository } from './users/prismaRepository.js';

const BCRYPT_ROUNDS = 12;
const FIFTEEN_MINUTES = 15 * 60 * 1000;

/** The one place where the real implementations are chosen. Tests build their own. */
export function buildServices(env: Env, prisma: PrismaClient): Services {
  return {
    health: {
      pingDatabase: async () => {
        await prisma.$queryRaw`SELECT 1`;
      },
    },
    auth: {
      users: createPrismaUserRepository(prisma),
      passwords: createPasswordHasher(BCRYPT_ROUNDS),
      tokens: createTokenService(env.JWT_SECRET, SESSION_MAX_AGE_SECONDS),
      cookie: createSessionCookie({ secure: env.NODE_ENV === 'production' }),
      rateLimit: { windowMs: FIFTEEN_MINUTES, limit: 10 },
    },
    study: {
      exams: createPrismaExamRepository(prisma),
      cards: createPrismaCardRepository(prisma),
      progress: createPrismaProgressRepository(prisma),
      today: () => todayIn(env.APP_TIMEZONE, new Date()),
    },
    documents: {
      reader: createDocumentReader(),
      rateLimit: { windowMs: 10 * 60 * 1000, limit: 20 },
    },
  };
}
