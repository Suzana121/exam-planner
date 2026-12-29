# Student progress for the teacher (stage 7e)

- **API:** `GET /api/classrooms/:id/assignments/:assignmentId/progress` (teacher only, 404 for
  others and for a material not shared in this classroom) → `{ progress: { assignment:
  TeacherAssignment, students: [{ id, displayName, joinedAt, examId | null, readiness | null,
  answeredToday, streak, lastPracticedOn | null }], hardCards: [{ cardId, front, back, again,
  learners }], hardFrom } }`. Students in join order; the client sorts.
- **Privacy:** only students enrolled now, and only their exam on the teacher's deck: streak,
  today's answers and readiness count that exam alone (`summarizeExams` given just those exams).
  A deleted exam is a row with `examId: null`.
- **Queries (7, constant; a route test counts them):** `access.teacher`, then `findAssignment` +
  `listStudents` in parallel, `ExamRepository.listOnDeck(deckId, ownerIds)` (the unique
  `[deckId, ownerId]` index), then `summarizeExams` (2) + `ProgressRepository.hardCards(deckId,
  examIds, from, limit)` in parallel. `hardCards` is one raw SQL query (`count(DISTINCT examId)`,
  joined to `Card` on the deck), because Prisma's groupBy cannot count distinct.
  `summarizeExams` also gives `lastPracticedOn(examId)` (max `CardState.lastReviewedOn`).
- **Pure:** `study/classProgress.ts`: `HARD_CARDS_DAYS` 14 (today included, `hardCardsFrom`),
  `HARD_CARDS_LIMIT` 5, `studentProgress(students, exams, summary)`.
- **Client:** `/classrooms/:id/materials/:assignmentId` (`pages/MaterialProgress.tsx`, lazy,
  under `RequireGuardian`), linked as "ההתקדמות" first in each `TeacherMaterials` row. One real
  `<table>` with explicit roles; in a narrow panel (container query, 34rem on `.students-panel`)
  rows stack as flex label/value lines (not `display: contents`, which drops cells from the
  accessibility tree). The hard-cards panel sits beside the table from 90rem. Wording and the
  sort (`byReadiness`: lowest first, deleted exams last, ties by name) in
  `classrooms/materialProgress.ts` (tested). `ReadinessMeter label={null}` drops its words under
  a column header. `whenText` moved to `lib/format.ts`.
- **Not done:** per-card drill-down per student; a guardian's view of a child's classroom
  material; detached learners (who left) are not listed.
