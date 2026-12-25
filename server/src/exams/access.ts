import type { RequestHandler, Response } from 'express';
import { authOf } from '../auth/session.js';
import { AppError } from '../http/errors.js';
import type { LearnerAccess } from '../users/access.js';
import type { User } from '../users/repository.js';
import type { Exam, ExamRepository } from './repository.js';

// "Not found" also for exams that exist but belong to someone else, so ids reveal nothing.
export const EXAM_NOT_FOUND = 'המבחן הזה לא נמצא. חזרו לרשימת המבחנים ובחרו אותו משם.';
export const CARD_NOT_FOUND = 'הכרטיסייה הזאת לא נמצאה. רעננו את הדף כדי לראות את הרשימה העדכנית.';
const NOT_THE_LEARNER =
  'רק מי שלומד למבחן יכול לענות על הכרטיסיות שלו. עברו לפרופיל של הלומד ונסו שוב.';
const NOT_THE_AUTHOR =
  'את הכרטיסיות במבחן הזה כתב מישהו אחר, ולכן אי אפשר לשנות אותן מכאן. אפשר לתרגל אותן כרגיל.';

/** Who may see and change a learner's exams: whoever may act for the learner. */
export function createExamAccess({
  exams,
  learners,
}: {
  exams: ExamRepository;
  learners: LearnerAccess;
}) {
  const { canManage, learnerId } = learners;

  return {
    /** The learner whose exams a request is about: the viewer, unless they name their child. */
    learnerId,

    /** The exam, if the viewer may manage it. */
    async exam(viewer: User, examId: string): Promise<Exam> {
      const exam = await exams.findById(examId);
      if (!exam || !(await canManage(viewer, exam.ownerId))) {
        throw new AppError(404, EXAM_NOT_FOUND);
      }
      return exam;
    },

    /**
     * Whether the viewer, who may manage `exam`, may also change its material (the cards): the
     * deck's author or the author's guardian, both read with the exam.
     */
    canEditCards(viewer: User, exam: Exam): boolean {
      return (
        exam.deckOwnerId === exam.ownerId ||
        exam.deckOwnerId === viewer.id ||
        exam.deckOwnerParentId === viewer.id
      );
    },

    /** The exam, if the viewer may also change its material (`canEditCards`). */
    async deck(viewer: User, examId: string): Promise<Exam> {
      const exam = await this.exam(viewer, examId);
      if (!this.canEditCards(viewer, exam)) throw new AppError(403, NOT_THE_AUTHOR);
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
