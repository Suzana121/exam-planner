import { Prisma } from '../generated/prisma/client.js';

// Prisma error codes the repositories turn into ordinary results.
export const UNIQUE_VIOLATION = 'P2002';
export const FOREIGN_KEY_VIOLATION = 'P2003';
export const RECORD_NOT_FOUND = 'P2025';

/** Whether `err` is the Prisma error with the given code. */
export function isPrismaError(err: unknown, code: string): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === code;
}

/** Resolves to null instead of throwing when Prisma reports the given error code. */
export async function nullOn<T>(code: string, query: Promise<T>): Promise<T | null> {
  try {
    return await query;
  } catch (err) {
    if (isPrismaError(err, code)) return null;
    throw err;
  }
}
