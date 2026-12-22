import { Router } from 'express';
import { z } from 'zod';
import { authOf } from '../auth/session.js';
import { daysBetween, type CalendarDay } from '../calendar/day.js';
import { EXAM_NOT_FOUND, type ExamAccess } from '../exams/access.js';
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

/** What the API sends about an exam. `daysLeft` is 0 on the exam day, negative after it. */
export interface ExamBody {
  id: string;
  /** The learner the exam belongs to. */
  ownerId: string;
  title: string;
  examDate: CalendarDay;
  dailyMinutes: number;
  daysLeft: number;
}

export function toExamBody(exam: Exam, today: CalendarDay): ExamBody {
  return {
    id: exam.id,
    ownerId: exam.ownerId,
    title: exam.title,
    examDate: exam.examDate,
    dailyMinutes: exam.dailyMinutes,
    daysLeft: daysBetween(today, exam.examDate),
  };
}

/** An exam in a list: its body, card count, readiness and today's answers. */
export function toExamListItem(exam: ExamWithCardCount, summary: ExamSummary, today: CalendarDay) {
  return { ...toExamBody(exam, today), cardCount: exam.cardCount, ...summary };
}

function assertNotPast(examDate: CalendarDay | undefined, today: CalendarDay): void {
  if (examDate !== undefined && examDate < today) {
    throw new AppError(400, 'תאריך המבחן כבר עבר. בחרו את היום או תאריך מאוחר יותר.');
  }
}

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
    const exam = await access.exam(authOf(res).user, req.params.id);
    res.json({ exam: toExamBody(exam, today()) });
  });

  router.patch(
    '/:id',
    validate({ params: examParams, body: schemas.updateExamBody }),
    async (req, res) => {
      const day = today();
      const current = await access.exam(authOf(res).user, req.params.id);
      // An exam whose day has passed keeps its date; only a new date must not be in the past.
      if (req.body.examDate !== current.examDate) assertNotPast(req.body.examDate, day);
      const exam = await exams.update(req.params.id, req.body);
      if (!exam) throw new AppError(404, EXAM_NOT_FOUND);
      res.json({ exam: toExamBody(exam, day) });
    },
  );

  router.delete('/:id', validate({ params: examParams }), async (req, res) => {
    await access.exam(authOf(res).user, req.params.id);
    await exams.delete(req.params.id);
    res.status(204).end();
  });

  return router;
}
