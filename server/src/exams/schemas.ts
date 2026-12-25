import { z } from 'zod';
import { parseCalendarDay, type CalendarDay } from '../calendar/day.js';
import { idSchema, patchOf, requiredText } from '../http/schemas.js';

// Messages are shown to the user as they are: plain Hebrew that says how to fix the input.

export const TITLE_MAX = 100;
export const CARD_TEXT_MAX = 500;
export const DAILY_MINUTES = { min: 5, max: 60 } as const;
/** Keeps one exam's daily plan and its import checks fast. */
export const MAX_CARDS_PER_DECK = 5_000;
export const EXAM_FULL = 'במבחן הזה כבר יש את המספר המרבי של כרטיסיות. מחקו כמה כדי להוסיף חדשות.';

const MISSING_TITLE = 'חסר שם למבחן. כתבו למשל "מבחן בביולוגיה".';
export const title = z
  .string({ error: MISSING_TITLE })
  .trim()
  .min(1, MISSING_TITLE)
  .max(TITLE_MAX, `שם המבחן ארוך מדי. אפשר עד ${TITLE_MAX} תווים.`);

const BAD_DATE = 'תאריך המבחן לא תקין. בחרו תאריך מהלוח.';
/** Only the format is checked here; "not in the past" needs today, so routes check it. */
export const examDate = z.string({ error: BAD_DATE }).transform((value, ctx): CalendarDay => {
  const day = parseCalendarDay(value);
  if (!day) {
    ctx.addIssue({ code: 'custom', message: BAD_DATE });
    return z.NEVER;
  }
  return day;
});

const BAD_MINUTES = `זמן הלמידה היומי צריך להיות בין ${DAILY_MINUTES.min} ל-${DAILY_MINUTES.max} דקות.`;
export const dailyMinutes = z
  .number({ error: BAD_MINUTES })
  .int(BAD_MINUTES)
  .min(DAILY_MINUTES.min, BAD_MINUTES)
  .max(DAILY_MINUTES.max, BAD_MINUTES);

export const id = idSchema('הקישור לא תקין. חזרו לרשימת המבחנים ונסו שוב.');

export const createExamBody = z.object({
  title,
  examDate,
  dailyMinutes,
  /** A guardian may create the exam for one of their children. */
  learnerId: id.optional(),
});

export const updateExamBody = patchOf({ title, examDate, dailyMinutes });

export const examParams = z.object({ examId: id });
export const cardParams = z.object({ examId: id, cardId: id });

export const front = requiredText(
  CARD_TEXT_MAX,
  'חסר מושג. כתבו מה יופיע בצד הראשון של הכרטיסייה.',
  `המושג ארוך מדי. אפשר עד ${CARD_TEXT_MAX} תווים.`,
);
export const back = requiredText(
  CARD_TEXT_MAX,
  'חסרה הגדרה. כתבו מה יופיע בצד השני של הכרטיסייה.',
  `ההגדרה ארוכה מדי. אפשר עד ${CARD_TEXT_MAX} תווים.`,
);

export const createCardBody = z.object({ front, back });

export const updateCardBody = patchOf({ front, back });
