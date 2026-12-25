import { Prisma } from '../generated/prisma/client.js';

/** Tables whose rows are locked by id; a fixed list, so the name is never user input. */
type LockedTable = 'Classroom' | 'Deck';

/**
 * `FOR NO KEY UPDATE` does not block inserts that reference the row (a card, an exam, an
 * assignment), so writers take turns without stopping readers. `FOR UPDATE` also waits for
 * such inserts in progress (they hold a key share), for a delete that must see them all.
 */
type LockStrength = 'FOR NO KEY UPDATE' | 'FOR UPDATE';

/** Locks one row by id until the transaction ends. False when there is no such row. */
export async function lockRow(
  tx: Prisma.TransactionClient,
  table: LockedTable,
  id: string,
  strength: LockStrength = 'FOR NO KEY UPDATE',
): Promise<boolean> {
  const rows = await tx.$queryRaw<unknown[]>`
    SELECT id FROM ${Prisma.raw(`"${table}"`)} WHERE id = ${id} ${Prisma.raw(strength)}`;
  return rows.length > 0;
}
