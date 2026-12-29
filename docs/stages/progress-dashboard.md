# Progress dashboard (stage 6)

- **Activity** (`server/src/study/activity.ts`, pure, tested like the scheduler): answers per
  calendar day from `Review.reviewedOn` (already the Jerusalem day, so midnight is handled at
  write time). `weekActivity` (7 days, zero-filled), `currentStreak` (consecutive days ending
  today, or yesterday while today is still open), `activityOf`. Queries read back
  `STREAK_LOOKBACK_DAYS` (365); a longer streak shows as 366, and `totalAnswers` covers that year.
- **Batched summaries** (`study/summary.ts`): `summarizeExams(deps, exams, today)` gives each exam
  `{ readiness, answeredToday }` and each learner `{ streak, answeredToday }` in two queries
  however many exams: `ProgressRepository.listByExams` and `answersByDay(examIds, from)` (one
  `groupBy(examId, reviewedOn)` on the `[examId, reviewedOn]` index). Readiness comes from the
  scheduler's `readinessOf(cardCount, progress, …)`, so no card rows are loaded for lists.
  `ExamRepository.listByOwners(ids)` replaced `listByOwner`. A route test counts repository calls
  to keep `/api/overview` free of N+1.
- **API:** `GET /api/exams[?learnerId]` items add `readiness`, `answeredToday`, and the body adds
  `learner: { streak, answeredToday }` (Home makes one request). `GET /progress` adds
  `activity: { days, streak, answeredToday, totalAnswers }`; forecast days add `minutes`
  (`minutesFor` in `scheduler/session.ts`, the same estimate as the session). `GET /api/overview`
  (guardian only): `{ children: [{ id, displayName, streak, answeredToday, exams: [list item] }] }`,
  four queries for the family.
- **Client:** `/exams/:examId/progress` (`pages/ExamProgress.tsx`, linked as "ההתקדמות" from the
  exam page and from the guardian's overview) loads exam + progress + session in parallel.
  Wording lives in `progress/insights.ts` (unit-tested; neutral phrasing because guardians read
  it too). `ReadinessMeter` (number always in text, bar `aria-hidden`), `ActivityChart` (CSS
  columns, today in highlighter and labelled "היום", a visually hidden table; a table cannot
  shrink to 1 px, so the hidden wrapper is a div). `CountdownSheet` takes `today` text and
  handles the exam day and past exams via `sheetOf`.
- **Not done / for later:** the progress page makes three requests (exam, progress, session),
  so the deck is loaded twice on the server; a guardian opening a child's tab refetches what the
  overview already has; list routes read a year of daily counts per exam for the streak.
