import { z } from 'zod';
import { AccountType } from '../generated/prisma/enums.js';

// Messages are shown to the user as they are: plain Hebrew that says how to fix the input.

/** bcrypt ignores everything after 72 bytes, and a Hebrew letter takes two. */
const BCRYPT_MAX_BYTES = 72;

export const email = z
  .string({ error: 'חסר מייל. כתבו את כתובת המייל שלכם.' })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'כתובת המייל לא תקינה. בדקו שהיא נראית כמו name@example.com.' }));

/** A new password. Existing ones are only checked against their hash, see `secret`. */
export const newPassword = z
  .string({ error: 'חסרה סיסמה. בחרו סיסמה של 8 תווים לפחות.' })
  .min(8, 'הסיסמה קצרה מדי. בחרו סיסמה של 8 תווים לפחות.')
  .refine(
    (value) => Buffer.byteLength(value) <= BCRYPT_MAX_BYTES,
    'הסיסמה ארוכה מדי. בחרו סיסמה קצרה יותר.',
  );

/** A password or PIN typed to unlock a profile. */
const MISSING_SECRET = 'חסרה סיסמה. הקלידו אותה ונסו שוב.';
export const secret = z
  .string({ error: MISSING_SECRET })
  .min(1, MISSING_SECRET)
  .max(200, 'הסיסמה ארוכה מדי. בדקו אותה ונסו שוב.');

const MISSING_NAME = 'חסר שם. כתבו את השם שיופיע בפרופיל.';
export const displayName = z
  .string({ error: MISSING_NAME })
  .trim()
  .min(1, MISSING_NAME)
  .max(40, 'השם ארוך מדי. אפשר עד 40 תווים.');

export const pin = z
  .string({ error: 'חסר קוד. בחרו קוד של 4 ספרות.' })
  .regex(/^\d{4}$/, 'הקוד צריך להיות בדיוק 4 ספרות.');

const CHOOSE_ACCOUNT_TYPE = 'בחרו סוג חשבון: מה מתאר אתכם הכי טוב?';
export const accountType = z.enum(AccountType, { error: CHOOSE_ACCOUNT_TYPE });

const MISSING_PROFILE = 'לא נבחר פרופיל. בחרו פרופיל מהרשימה.';
export const userId = z.string({ error: MISSING_PROFILE }).min(1, MISSING_PROFILE);
