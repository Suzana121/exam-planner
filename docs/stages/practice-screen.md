# Practice screen (stage 5)

- **Route** `/exams/:examId/practice` (`pages/Practice.tsx`), entered from the highlighter
  "תרגול" button on each own exam in the list and "לתרגול של היום" on the exam page
  (`TodayPractice` loads the session on its own, keyed by the card count). One page request:
  `getExam` + `getStudySession` in parallel.
- **State** lives in a pure reducer, `practice/practiceState.ts` (unit-tested with Vitest in
  `client/`, `npm test` runs it): `queue[0]` is the card on screen; `grade` advances at once and
  keeps a `PendingAnswer { reviewId, card, grade, status }`; `saved` with `showAgain` puts the
  card back `REQUEUE_GAP` (3) places later as `kind: 'again'`; `failed` keeps it for `retry`
  with the same reviewId; `rejected` (4xx) drops it with a `notice`, and a 409 ends practice as
  `over`. `needsReload` (queue empty, nothing pending) makes `usePractice` refetch the session.
- **usePractice** sends answers from the event handler (not an effect); a `gradedTurn` ref stops
  a double tap from sending twice, and the reducer checks `turn` too. Ids come from
  `lib/id.ts newId()` (randomUUID falls back to getRandomValues on plain-HTTP LAN addresses).
  Unsaved answers: `beforeunload` warns, and the "הפסקה" link asks before leaving.
- **Keyboard:** one window `keydown` listener via `useEffectEvent`: Space/Enter reveal (unless a
  button has focus, which handles them itself), 1–4 grade. Hints show only on
  `(hover: hover) and (pointer: fine)`.
- **Wording** shared with other screens is in `lib/format.ts`: `cardsText`, `aboutMinutesText`,
  `todayText`, `tomorrowText`, `sheetOf` (days on a tear-off sheet, used by `CountdownSheet`).
- **For stage 6 (dashboard):** reuse `sheetOf`/`CountdownSheet`/the `.sheet` classes for countdowns,
  `todayText` for "today" lines, `.button-today` for the call to practise, and
  `getStudySession` for today's count (progress is `GET /progress`, not yet in `api/study.ts`).
  Unsaved answers are not kept across a reload (leaving is guarded: see stage 7.0).
