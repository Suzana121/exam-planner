import { Router } from 'express';
import { z } from 'zod';
import { authOf } from '../auth/session.js';
import { daysBetween, type CalendarDay } from '../calendar/day.js';
import { EXAM_NOT_FOUND, type ExamAccess } from '../exams/access.js';
import { assertDateChangeAllowed, assertNotPast } from '../exams/dates.js';
import type { Exam, ExamRepository, ExamWithCardCount } from '../exams/repository.js';
import * as schemas from '../exams/schemas.js';
import { AppError } from '../http/errors.js';
import { validate } from '../http/validate.js';
import { summarizeExams, type ExamSummary, type SummaryDeps } from '../study/summary.js';

export interface ExamsDeps extends SummaryDeps {
  exams: ExamRepository;
  access: ExamAccess;
  /** Today in the app's time zone. Routes never read the clock themselves. */
  today: () => CalendarDay;
}

/**
 * Where shared material comes from: the teacher who wrote it, and whether it is still assigned
 * through a classroom (false once detached: the share stopped, the classroom was deleted or
 * the learner left).
 */
export interface ExamSource {
  teacherName: string;
  assigned: boolean;
}

/** What the API sends about an exam. `daysLeft` is 0 on the exam day, negative after it. */
export interface ExamBody {
  id: string;
  /** The learner the exam belongs to. */
  ownerId: string;
  title: string;
  examDate: CalendarDay;
  dailyMinutes: number;
  daysLeft: number;
  /** Null for the learner's own material. */
  from: ExamSource | null;
}

/** One exam on its own page: also what the viewer may change (decided here, not by the client). */
export interface ExamDetail extends ExamBody {
  /** Add, edit, delete and import cards (`access.canEditCards`). */
  canEditCards: boolean;
  /** True while the exam comes from an assignment: the teacher sets its title and date. */
  locked: boolean;
}

/** The one rule for "the teacher sets this exam's title and date". */
const isAssigned = (exam: Exam) => exam.assignmentId !== null;

export function sourceOf(exam: Exam): ExamSource | null {
  if (exam.deckOwnerId === exam.ownerId) return null;
  return { teacherName: exam.deckOwnerName, assigned: isAssigned(exam) };
}

export function toExamBody(exam: Exam, today: CalendarDay): ExamBody {
  return {
    id: exam.id,
    ownerId: exam.ownerId,
    title: exam.title,
    examDate: exam.examDate,
    dailyMinutes: exam.dailyMinutes,
    daysLeft: daysBetween(today, exam.examDate),
    from: sourceOf(exam),
  };
}

function toExamDetail(exam: Exam, today: CalendarDay, canEditCards: boolean): ExamDetail {
  return { ...toExamBody(exam, today), canEditCards, locked: isAssigned(exam) };
}

/** An exam in a list: its body, card count, readiness and today's answers. */
export function toExamListItem(exam: ExamWithCardCount, summary: ExamSummary, today: CalendarDay) {
  return { ...toExamBody(exam, today), cardCount: exam.cardCount, ...summary };
}

const lockedByTeacher = (teacherName: string) =>
  `את השם ואת התאריך של המבחן הזה קובע/ת ${teacherName}. אפשר לשנות כאן רק את זמן הלמידה היומי.`;
const SOURCE_SHARED = 'החומר הזה משותף עם כיתה. הפסיקו לשתף אותו בדף הכיתה, ואז אפשר למחוק.';

const listQuery = z.object({ learnerId: schemas.id.optional() });
const examParams = z.object({ id: schemas.id });

/** A learner's exams. Mount behind `requireAuth`. */
export function examsRouter({ exams, access, today, ...summaryDeps }: ExamsDeps): Router {
  const router = Router();

  // Each exam with its readiness and today's answers, and the learner's streak: the home
  // screen in one request.
  router.get('/', validate({ query: listQuery }), async (req, res) => {
    const owner = await access.learnerId(authOf(res).user, req.query.learnerId);
    const day = today();
    const list = await exams.listByOwners([owner]);
    const summary = await summarizeExams(summaryDeps, list, day);
    res.json({
      exams: list.map((exam) => toExamListItem(exam, summary.exam(exam.id), day)),
      learner: summary.learner(owner),
    });
  });

  router.post('/', validate({ body: schemas.createExamBody }), async (req, res) => {
    const { learnerId, ...data } = req.body;
    const day = today();
    assertNotPast(data.examDate, day);
    const ownerId = await access.learnerId(authOf(res).user, learnerId);
    const exam = await exams.create({ ...data, ownerId });
    res.status(201).json({ exam: toExamBody(exam, day) });
  });

  router.get('/:id', validate({ params: examParams }), async (req, res) => {
    const { user } = authOf(res);
    const exam = await access.exam(user, req.params.id);
    res.json({ exam: toExamDetail(exam, today(), access.canEditCards(user, exam)) });
  });

  router.patch(
    '/:id',
    validate({ params: examParams, body: schemas.updateExamBody }),
    async (req, res) => {
      const day = today();
      const { user } = authOf(res);
      const current = await access.exam(user, req.params.id);
      const { title, examDate } = req.body;
      // An assigned exam keeps the teacher's title and date. The client does not send them;
      // the same values sent back are not a change, so they are not refused.
      const changes =
        (title !== undefined && title !== current.title) ||
        (examDate !== undefined && examDate !== current.examDate);
      if (isAssigned(current) && changes) {
        throw new AppError(403, lockedByTeacher(current.deckOwnerName));
      }
      assertDateChangeAllowed(examDate, current.examDate, day);
      const exam = await exams.update(req.params.id, req.body);
      if (!exam) throw new AppError(404, EXAM_NOT_FOUND);
      res.json({ exam: toExamDetail(exam, day, access.canEditCards(user, exam)) });
    },
  );

  router.delete('/:id', validate({ params: examParams }), async (req, res) => {
    await access.exam(authOf(res).user, req.params.id);
    if ((await exams.delete(req.params.id)) === 'shared') throw new AppError(409, SOURCE_SHARED);
    res.status(204).end();
  });

  return router;
}
