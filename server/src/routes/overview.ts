import { Router } from 'express';
import { authOf, requireGuardian } from '../auth/session.js';
import type { CalendarDay } from '../calendar/day.js';
import type { ExamRepository } from '../exams/repository.js';
import { summarizeExams, type SummaryDeps } from '../study/summary.js';
import type { UserRepository } from '../users/repository.js';
import { toExamListItem } from './exams.js';

export interface OverviewDeps extends SummaryDeps {
  users: UserRepository;
  exams: ExamRepository;
  today: () => CalendarDay;
}

/**
 * GET /api/overview: how each of the guardian's children is doing — practised today, streak,
 * and readiness per exam. Four queries for the whole family (children, their exams, and the
 * two summary queries), however many children and exams there are. Mount behind `requireAuth`.
 */
export function overviewRouter({ users, exams, today, ...summaryDeps }: OverviewDeps): Router {
  const router = Router();
  router.use(requireGuardian);

  router.get('/', async (_req, res) => {
    const day = today();
    // Only the guardian's own children: the family is the whole access rule here.
    const children = await users.listChildren(authOf(res).user.id);
    const list = await exams.listByOwners(children.map((child) => child.id));
    const summary = await summarizeExams(summaryDeps, list, day);
    const examsOf = Map.groupBy(list, (exam) => exam.ownerId);

    res.json({
      children: children.map((child) => ({
        id: child.id,
        displayName: child.displayName,
        ...summary.learner(child.id),
        exams: (examsOf.get(child.id) ?? []).map((exam) =>
          toExamListItem(exam, summary.exam(exam.id), day),
        ),
      })),
    });
  });

  return router;
}
