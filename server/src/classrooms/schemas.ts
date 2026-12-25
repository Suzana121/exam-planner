import { z } from 'zod';
import { idSchema, patchOf, requiredText } from '../http/schemas.js';
import * as exam from '../exams/schemas.js';
import { isJoinCode, normalizeJoinCode } from './joinCode.js';

// Messages are shown to the user as they are: plain Hebrew that says how to fix the input.

export const SCHOOL_NAME_MAX = 80;
export const SUBJECT_MAX = 80;
export const GROUP_MAX = 40;
/** Keeps a teacher's list and a classroom's student list short enough to read. */
export const MAX_CLASSROOMS_PER_TEACHER = 100;
export const MAX_STUDENTS_PER_CLASSROOM = 300;
/** Keeps a classroom's materials list, and the exams a join creates, small. */
export const MAX_ASSIGNMENTS_PER_CLASSROOM = 50;

const schoolName = requiredText(
  SCHOOL_NAME_MAX,
  'חסר שם בית הספר. כתבו למשל "מכללת ספיר".',
  `שם בית הספר ארוך מדי. אפשר עד ${SCHOOL_NAME_MAX} תווים.`,
);
const subject = requiredText(
  SUBJECT_MAX,
  'חסר שם המקצוע. כתבו למשל "חדו"א 1".',
  `שם המקצוע ארוך מדי. אפשר עד ${SUBJECT_MAX} תווים.`,
);
const BAD_GROUP = `שם הקבוצה ארוך מדי. אפשר עד ${GROUP_MAX} תווים.`;
/** Optional: empty, null or missing means no group. */
const group = z
  .string({ error: BAD_GROUP })
  .trim()
  .max(GROUP_MAX, BAD_GROUP)
  .nullish()
  .transform((value) => value || null);
const joinOpen = z.boolean({ error: 'בחרו אם ההצטרפות לכיתה פתוחה או סגורה.' });

export const createClassroomBody = z.object({
  schoolName,
  subject,
  group,
});

export const updateClassroomBody = patchOf({ schoolName, subject, group, joinOpen });

const id = idSchema('הקישור לא תקין. חזרו לרשימת הכיתות ונסו שוב.');
/** Whose classrooms a request is about, wherever it comes from (query, path or body). */
const learnerId = idSchema('הפרופיל הזה לא נמצא. בחרו פרופיל מהמשפחה שלכם.');

const BAD_CODE = 'קוד כיתה הוא 6 אותיות ומספרים באנגלית, כמו K7M2QX.';
/** Spaces and dashes are forgiven; anything else that is not a code is a 400, not a guess. */
export const joinCode = z
  .string({ error: BAD_CODE })
  .max(20, BAD_CODE)
  .transform(normalizeJoinCode)
  .refine(isJoinCode, BAD_CODE);

export const joinBody = z.object({
  code: joinCode,
  /** A guardian may join for one of their children. */
  learnerId: learnerId.optional(),
});

export const listQuery = z.object({ learnerId: learnerId.optional() });
export const classroomParams = z.object({ id });
export const studentParams = z.object({ id, learnerId });

const assignmentId = idSchema('הקישור לא תקין. רעננו את דף הכיתה ונסו שוב.');
export const assignmentParams = z.object({ id, assignmentId });

/** Shares one of the teacher's own exams. The date and minutes default to that exam's. */
export const createAssignmentBody = z.object({
  examId: idSchema('בחרו את החומר שתרצו לשתף מתוך המבחנים שלכם.'),
  examDate: exam.examDate.optional(),
  dailyMinutes: exam.dailyMinutes.optional(),
});

export const updateAssignmentBody = patchOf({
  title: exam.title,
  examDate: exam.examDate,
  dailyMinutes: exam.dailyMinutes,
});

/** Gives a learner their exam for an assignment again. A guardian may do it for a child. */
export const giveExamBody = z.object({ learnerId: learnerId.optional() });
