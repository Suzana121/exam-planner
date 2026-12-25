import type { RequestHandler, Response } from 'express';
import { authOf } from '../auth/session.js';
import { AppError } from '../http/errors.js';
import { isChild, type User, type UserRepository } from '../users/repository.js';
import type { Exam, ExamRepository } from './repository.js';

// "Not found" also for exams that exist but belong to someone else, so ids reveal nothing.
export const EXAM_NOT_FOUND = 'המבחן הזה לא נמצא. חזרו לרשימת המבחנים ובחרו אותו משם.';
export const CARD_NOT_FOUND = 'הכרטיסייה הזאת לא נמצאה. רעננו את הדף כדי לראות את הרשימה העדכנית.';
const NOT_THE_LEARNER =
  'רק מי שלומד למבחן יכול לענות על הכרטיסיות שלו. עברו לפרופיל של הלומד ונסו שוב.';
const LEARNER_NOT_FOUND = 'הפרופיל הזה לא נמצא. בחרו פרופיל מהמשפחה שלכם.';
const NOT_THE_AUTHOR =
  'את הכרטיסיות במבחן הזה כתב מישהו אחר, ולכן אי אפשר לשנות אותן מכאן. אפשר לתרגל אותן כרגיל.';

/**
 * Who may see and change a learner's exams: the learner, and the learner's guardian.
 * A child never reaches a sibling's exams; a guardian never reaches another family's.
 */
export function createExamAccess({
  exams,
  users,
}: {
  exams: ExamRepository;
  users: UserRepository;
}) {
  async function canManage(viewer: User, learnerId: string): Promise<boolean> {
    if (learnerId === viewer.id) return true;
    if (isChild(viewer)) return false;
    const learner = await users.findById(learnerId);
    return learner?.parentId === viewer.id;
  }

  return {
    /** The learner whose exams a request is about: the viewer, unless they name their child. */
    async learnerId(viewer: User, requested: string | undefined): Promise<string> {
      const learnerId = requested ?? viewer.id;
      if (!(await canManage(viewer, learnerId))) throw new AppError(404, LEARNER_NOT_FOUND);
      return learnerId;
    },

    /** The exam, if the viewer may manage it. */
    async exam(viewer: User, examId: string): Promise<Exam> {
      const exam = await exams.findById(examId);
      if (!exam || !(await canManage(viewer, exam.ownerId))) {
        throw new AppError(404, EXAM_NOT_FOUND);
      }
      return exam;
    },

    /**
     * The exam, if the viewer may also change its material (the cards): the deck's owner or
     * that owner's guardian. In stage 7a every deck is its learner's own, so this costs no
     * more than `exam`.
     */
    async deck(viewer: User, examId: string): Promise<Exam> {
      const exam = await this.exam(viewer, examId);
      if (exam.deckOwnerId !== exam.ownerId && !(await canManage(viewer, exam.deckOwnerId))) {
        throw new AppError(403, NOT_THE_AUTHOR);
      }
      return exam;
    },

    /**
     * The exam, if the viewer is its learner. Answers come from the learner's own profile: a
     * guardian may look at a child's progress (`exam`) but not answer for them (403).
     */
    async learnerExam(viewer: User, examId: string): Promise<Exam> {
      const exam = await this.exam(viewer, examId);
      if (exam.ownerId !== viewer.id) throw new AppError(403, NOT_THE_LEARNER);
      return exam;
    },
  };
}

export type ExamAccess = ReturnType<typeof createExamAccess>;

/**
 * Checks that the viewer may change the cards of `:examId` before an upload is read, so nobody
 * makes the server read a large body for an exam they cannot open. Read the exam with `deckExamOf`.
 */
export function requireDeckAccess(access: ExamAccess): RequestHandler<{ examId: string }> {
  return async (req, res, next) => {
    res.locals.deckExam = await access.deck(authOf(res).user, req.params.examId);
    next();
  };
}

/** The exam `requireDeckAccess` checked, like `authOf` for the session. */
export function deckExamOf(res: Response): Exam {
  if (!res.locals.deckExam) throw new Error('deckExamOf() used without requireDeckAccess');
  return res.locals.deckExam;
}
