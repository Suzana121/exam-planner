import type { CalendarDay } from '../calendar/day.js';
import type { ExamWithCardCount } from '../exams/repository.js';
import { readinessOf } from '../scheduler/index.js';
import { activityFrom, activityOf, type DayAnswers } from './activity.js';
import type { ProgressRepository } from './repository.js';

export interface SummaryDeps {
  progress: ProgressRepository;
}

/** What a list shows about an exam next to its title. */
export interface ExamSummary {
  /** 0–100, see the scheduler's `readiness`. */
  readiness: number;
  answeredToday: number;
}

/** What a list shows about a learner: practised today, and for how many days in a row. */
export interface LearnerSummary {
  streak: number;
  answeredToday: number;
  /** Answers on each of the last seven days, oldest first, across all the learner's exams. */
  week: DayAnswers[];
}

/**
 * Readiness and today's activity for many exams (of one learner or a whole family) in two
 * queries, however many exams there are: progress, and answers per day.
 */
export async function summarizeExams(
  { progress }: SummaryDeps,
  exams: ExamWithCardCount[],
  today: CalendarDay,
) {
  const ids = exams.map((exam) => exam.id);
  const [states, answers] = await Promise.all([
    progress.listByExams(ids),
    progress.answersByDay(ids, activityFrom(today)),
  ]);
  const answersOf = Map.groupBy(answers, (row) => row.examId);
  const answeredToday = (examId: string) =>
    answersOf.get(examId)?.find((row) => row.day === today)?.answers ?? 0;

  const byExam = new Map<string, ExamSummary>(
    exams.map((exam) => [
      exam.id,
      {
        readiness: readinessOf(exam.cardCount, states.get(exam.id) ?? [], today, exam.examDate),
        answeredToday: answeredToday(exam.id),
      },
    ]),
  );

  return {
    exam: (examId: string): ExamSummary => byExam.get(examId)!,
    /** The last day any card of the exam was answered, or null before the first answer. */
    lastPracticedOn: (examId: string): CalendarDay | null =>
      (states.get(examId) ?? []).reduce<CalendarDay | null>(
        (last, state) =>
          last === null || state.lastReviewedOn > last ? state.lastReviewedOn : last,
        null,
      ),
    /** Across all the learner's exams: a day counts if any exam got an answer. */
    learner(ownerId: string): LearnerSummary {
      const own = exams.filter((exam) => exam.ownerId === ownerId);
      const rows = own.flatMap((exam) => answersOf.get(exam.id) ?? []);
      const activity = activityOf(rows, today);
      return {
        streak: activity.streak,
        answeredToday: activity.answeredToday,
        week: activity.days,
      };
    },
  };
}

export type ExamsSummary = Awaited<ReturnType<typeof summarizeExams>>;
