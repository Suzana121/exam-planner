/**
 * The exam-aware scheduler: pure functions, no database and no clock. See README.md.
 *
 * Guarantees (each one is tested in simulation.test.ts and the unit tests):
 * 1. Every card is introduced no later than examDate − BUFFER_DAYS (2), as long as the learner
 *    practises on the planned days and the plan fits in the daily time.
 * 2. Every card introduced before the last day gets at least one review in the final window
 *    (examDate−2 … examDate−1); no due date is ever on or after the exam day.
 * 3. New cards per day = cards not yet introduced ÷ introduction days left, rounded up,
 *    recomputed from the current state every day, so skipped days rebalance by themselves.
 * 4. A day's queue fits in `dailyMinutes` (20 s per new card, 10 s per review); cards answered
 *    AGAIN come back on top of it. What does not fit is reported and rolls to tomorrow.
 * 5. Answers update ease and interval SM-2 style, capped at the day before the exam.
 *    AGAIN brings the card back in the same session and keeps it due.
 * 6. Exam day: an optional "last look" at the weakest cards (half the daily time), nothing is
 *    rescheduled. After the exam: nothing is planned.
 * 7. Readiness (0–100) = share of all cards whose latest answer, on a day after the card was
 *    introduced, was GOOD/EASY and that are not overdue.
 * 8. "Learn more" brings MORE_NEW_CARDS new cards forward today; nothing about it is stored, so
 *    the following days' share shrinks by itself (guarantee 3).
 */
export { gradeCard, MIN_EASE } from './grade.js';
export { planNewCards } from './plan.js';
export {
  examProgress,
  forecast,
  readiness,
  readinessOf,
  type ExamProgress,
  type ForecastDay,
} from './progress.js';
export {
  buildDailySession,
  minutesFor,
  MORE_NEW_CARDS,
  SECONDS_PER_NEW_CARD,
  SECONDS_PER_REVIEW,
  type DailySession,
  type SessionItem,
  type SessionKind,
} from './session.js';
export { BUFFER_DAYS, examTimeline, phaseOf, type Phase } from './timeline.js';
export {
  comesBackToday,
  GRADES,
  isPass,
  type CardProgress,
  type ExamPlan,
  type Grade,
  type StudyCard,
} from './types.js';
