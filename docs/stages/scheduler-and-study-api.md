# Scheduler and study API (stage 4)

- **Scheduler** (`server/src/scheduler/`, explained in its `README.md`): pure functions of
  `(cards, progress, today, exam)`. `gradeCard`, `planNewCards`, `buildDailySession`,
  `examProgress` / `readiness` / `forecast`. Guarantees are listed in `index.ts` and tested in
  `simulation.test.ts` (seeded learner in `test/simulatedLearner.ts`). Key numbers: new cards end
  at `examDate − 2`; final window `examDate − 2 … − 1`; 20 s per new card, 10 s per review.
  Phases: `learning`, `finalReview`, `examDay` (optional last look, half the daily time, nothing
  rescheduled), `over` (nothing planned, new answers get 409).
- **Persistence:** `CardState` (key `[examId, cardId]` since 7a, `lastGrade`, `lastReviewedOn`)
  and `Review` (`id` = the client's reviewId, +`examId`, `reviewedOn` day, index
  `[examId, reviewedOn]` for stage 6 activity). `ProgressRepository` (`study/`): `listByExam`,
  `recordReview(input, next)` locks the exam row (joined to the card, so a card outside the
  exam's deck is null), replays a known reviewId (`duplicate` only for the same card and exam,
  else `conflict`), else computes `next` and writes state + review in one transaction. Throwing
  in `next` rolls back.
- **Access:** session and progress: owner or guardian (`access.exam`). Answers: the learner only
  (`access.learnerExam`, 403 for the guardian): reviews come from the learner's active profile.
- **API** (all under `/api/exams/:examId`):
  - `GET /session[?extra=true]` → `{ session: { phase, cards: [{ id, front, back, kind: 'new' |
'review' | 'again' }], minutes, answeredToday, overCapacity: { deferred, minutesNeeded } | null,
totalCards } }` (`totalCards`: all the exam's cards, so "nothing due" differs from "no cards").
    `extra=true` ignores the daily cap (the learner chose to keep going). `more=true` ("learn
    more", offered on the finish screen) adds `MORE_NEW_CARDS` (5) new cards past today's share
    and the cap; nothing is stored, the next days' share just shrinks. The session also has
    `moreNewCards` (what one "learn more" would add; 0 on the exam day and after it).
  - `POST /reviews` `{ cardId, grade: 'AGAIN'|'HARD'|'GOOD'|'EASY', reviewId: uuid }` →
    `{ review: { cardId, grade, showAgain, dueDate, duplicate } }`. 404 card not in exam, 403 not
    the learner, 409 exam over or reviewId reused for another card.
  - `GET /progress` → `{ progress: { phase, daysLeft, readiness, counts: { total, new, learning,
mastered, dueToday, overdue }, forecast: [{ day, newCards, reviews }] } }` (up to 7 days,
    ending the day before the exam). A card counts as mastered only once answered GOOD/EASY on
    a day after it was introduced; the forecast counts cards answered today on their next due day.
- **Stage 5 practice screen must:** generate one `crypto.randomUUID()` per answer and reuse it on
  retries (double taps are applied once); when `showAgain` is true, put the card back at the end
  of the local queue (the server also keeps it in the session as `kind: 'again'` after a reload);
  when `overCapacity` is set, say plainly that today's plan needs `minutesNeeded` minutes, that
  `deferred` cards move to tomorrow, and offer to continue (`?extra=true`); on `examDay` present
  the queue as an optional last look; on `over` show that the exam has passed. Refetch the
  session when the queue empties (it is recomputed from the state, so it may return more).
