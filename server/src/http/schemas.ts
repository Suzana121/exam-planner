import { z } from 'zod';

// Building blocks for request schemas. Each caller passes its own Hebrew messages, which are
// shown to the user as they are.

const NO_CHANGES = 'לא נשלח שום שינוי. ערכו שדה ונסו שוב.';

/** A PATCH body: any of the fields, but at least one. */
export function patchOf<T extends z.ZodRawShape>(shape: T) {
  return z
    .object(shape)
    .partial()
    .refine((body) => Object.keys(body).length > 0, NO_CHANGES);
}

/** Trimmed text of 1 to `max` characters. */
export function requiredText(max: number, missing: string, tooLong: string) {
  return z.string({ error: missing }).trim().min(1, missing).max(max, tooLong);
}

/** An id in a path, query or body. Only its size is checked; the lookup decides the rest. */
export function idSchema(invalid: string) {
  return z.string({ error: invalid }).min(1, invalid).max(64, invalid);
}

/** An optional `?name=true|false` query flag, read as a boolean (absent = false). */
export function queryFlag(invalid: string) {
  return z
    .enum(['true', 'false'], { error: invalid })
    .optional()
    .transform((value) => value === 'true');
}
