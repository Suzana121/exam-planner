# Sharing material (stage 7d)

A teacher shares one of their own exams' decks with a classroom; each learner studies it in an
exam of their own. Per-student progress for the teacher is 7e.

- **Model:** `Assignment { id, classroomId (Cascade), deckId (Restrict), title, examDate @db.Date,
  dailyMinutes, createdAt }`, `@@unique([classroomId, deckId])` (a deck is shared once per
  classroom), `@@index([deckId])`. `Exam.assignmentId?` (`onDelete: SetNull`, `@@index`). The
  exam key is `@@unique([deckId, ownerId])`: one exam per learner and deck, so a deck shared in
  two classrooms is still one exam (`exams.create` on a deck the owner already studies throws).
  Migrations `20261225160000_assignments` (a new table and a nullable column) and
  `20261225170000_exam_deck_owner_unique` (replaced `[assignmentId, ownerId]` and the `deckId`
  index, which the new key's leading column covers).
- **Detached, not deleted:** stopping a share, deleting the classroom and leaving it (or being
  removed) set the learner's `assignmentId` to null. The exam, its progress and the link to the
  teacher's deck stay, so the learner still gets the teacher's card edits, still cannot edit
  the cards, and may now rename or move the exam. Joining as a new member, the teacher sharing
  the deck again, or getting the exam back (below) attach that exam again instead of making a
  second one. `giveExams(tx, assignments, learnerIds)`: one `updateMany` per assignment attaches
  the detached exams on its deck (`assignmentId: null`), then `createMany({ skipDuplicates })`
  adds the rest; an exam attached through another classroom stays as it is. The deck's author
  is never among the learners (no joining one's own classroom; only the author shares).
- **Repository** (in `ClassroomRepository`, Prisma + in-memory twin; `createTestServices` gives
  both one store, a required argument):
  - `listAssignments(classroom)` / `findAssignment(classroom, id)` (latest exam date first,
    `cardCount`, `sourceExamId`: the teacher's exam on the deck; one joined query; they take
    `{ id, teacherId }` because Prisma cannot compare the exam owner with a column).
  - `listLearnerAssignments(classroomId, learnerId)` (`examId`: the learner's exam on the deck,
    whichever share it came through, or null; one query).
  - `createAssignment(classroom, { deckId, title, examDate, dailyMinutes })` (creates with the
    joined include, no re-read) → `'shared'` (P2002), `'tooMany'` (50, counted inside the lock,
    so no race passes it), or null (classroom or deck gone).
  - `updateAssignment(classroom, id, …)`: one `assignment.update({ where: { id, classroomId } })`
    with `nullOn(RECORD_NOT_FOUND)`. A new title or date goes to every learner's exam in the
    same transaction, under the lock; a patch of only `dailyMinutes` (the starting value) takes
    no lock and touches no exam.
  - `deleteAssignment(classroomId, id)`; `enroll(classroomId, learnerId, today)` gives a new
    member exams for open assignments (`examDate >= today`; `today` from
    `services.study.today()` in the route) and returns an existing member at once, changing
    nothing; `unenroll` detaches.
  - `giveExam(classroomId, assignmentId, learnerId)` → `{ examId, created }` (`created` false
    when their exam on the deck is already attached), `'notEnrolled'` or `'noAssignment'`.
  - **Lock:** every one of these writes (and `enroll`/`unenroll`) starts by locking the
    classroom row, then reads members or assignments. A join racing a share gets the exam
    either way (Prisma test). Answers lock exam rows only, so no deadlock. Raw row locks go
    through `lockRow(tx, 'Classroom' | 'Deck', id, strength = 'FOR NO KEY UPDATE')` in
    `db/locks.ts` (card imports too).
  - `exams.delete` reads the deck's author with the exam. Only for the author's own exam (the
    one case that can be refused) it locks the deck `FOR UPDATE` and returns `'shared'` if an
    assignment uses it. It deletes the deck only with `exams: { none }` and
    `assignments: { none }` (a learner's last exam on a shared deck leaves the deck).
- **Exam domain** gains `assignmentId`, `deckOwnerName` and `deckOwnerParentId`, read in the
  same joined query as the deck owner (`withSource`, also on create and update), so lists stay
  one query. `access.canEditCards(viewer, exam)` is synchronous: the learner's own material, or
  the viewer is the author or the author's guardian (`deckOwnerParentId`).
- **API:**
  - `/api/classrooms/:id/assignments` (`routes/assignments.ts`, teacher only via
    `access.teacher`, 404 for others): `GET` → `{ assignments: TeacherAssignment[] }`;
    `POST { examId, examDate?, dailyMinutes? }` → 201 `{ assignment }`;
    `PATCH /:assignmentId { title?, examDate?, dailyMinutes? }` → `{ assignment }`;
    `DELETE /:assignmentId` → 204. `TeacherAssignment = { id, title, examDate, dailyMinutes,
    cardCount, createdAt, sourceExamId, daysLeft }` (`daysLeft` from `daysBetween`, as exams).
  - POST: `access.teacher` and `access.exam` in parallel, then one 403 ("אפשר לשתף רק חומר
    שכתבתם…") unless the exam is the teacher's own and `canEditCards` (a child's exam, or
    someone else's material, is not theirs to share); date and minutes default to the exam's;
    409 without cards, already shared, or at 50.
  - **Date rules** (`exams/dates.ts`, outside the zod module): `assertNotPast` for a new exam or
    share; `assertDateChangeAllowed(newDate, currentDate, today)` for the exam and assignment
    PATCHes (a passed date sent back unchanged is fine, so clients send whole forms).
  - `POST /:assignmentId/exam { learnerId? }` (the learner, or a guardian naming the child,
    resolved like join) gives a deleted exam back through `giveExam`: 201 `{ exam: ExamBody }`
    when created or re-attached, 200 when it was already there; 404 for anyone not enrolled
    (the teacher included) and for an unknown assignment.
  - `GET /api/classrooms/:id` adds `assignments`: `TeacherAssignment[]` for the teacher,
    `[{ id, title, examDate, examId, daysLeft }]` for a learner or guardian (no code, no
    classmates).
  - Exams: every `ExamBody` (list, overview, create, patch) adds
    `from: { teacherName, assigned } | null` (null for one's own material, `assigned` false once
    detached). `GET /api/exams/:id` and `PATCH` return `ExamDetail` = body + `canEditCards` +
    `locked` (a boolean). `isAssigned(exam)` in `routes/exams.ts` is the one rule behind
    `locked`, `from.assigned` and the PATCH check. PATCH on an assigned exam: the client sends
    no title or date; 403 if they would change (the same values sent back are fine); minutes
    stay editable. DELETE of the teacher's source exam while shared: 409 "החומר הזה משותף עם
    כיתה…".
  - Join: whoever is already in a closed or full classroom gets 200 at once (no `enroll`), and
    `enroll` changes nothing for a member: a deleted exam comes back only through the route
    above.
- **Before account deletion (stage 7, C1):** a teacher's `Deck` cascades from `User`, but a
  learner's `Exam.deckId` and `Assignment.deckId` restrict, so deleting a teacher whose deck
  is shared fails on the foreign key. Today only child profiles can be deleted, and a child
  never teaches (a Prisma test deletes an enrolled child: its exams cascade, the assignment
  stays). Decide what learners keep (e.g. move the deck to a system owner, or copy it) before
  adult accounts can be deleted. Test cleanup deletes classrooms and learners before teachers.
- **Client:**
  - Shapes in `api/exams.ts` (`ExamSource`, `Exam.from`, `ExamDetail` from `getExam` and
    `updateExam`) and `api/classrooms.ts` (`TeacherAssignment`, `LearnerAssignment`, both views'
    `assignments`, `shareMaterial` / `updateAssignment` / `stopSharing` / `getExamBack`), marked
    "Mirrors ...".
  - Pure helpers in `classrooms/assignments.ts` (tested): `isOwnMaterialWithCards` (`from ===
    null`, with cards; also the share form's empty state), `shareableExams` (that, not past, not
    already a `sourceExamId` here), `sortAssignments` / `withAssignment` (the server's order),
    `sourcePrefix` (from `from.assigned`). Days left come from the server.
    `minExamDate(current, today)` in `lib/format.ts` (tested) is the date picker's `min` in
    `ExamForm` and the assignment edit (a passed date may stay).
  - `classrooms/Materials.tsx`: `TeacherMaterials` (the "חומרים" panel: rows with title, date
    and days left, card count, "עריכת הכרטיסיות" to `sourceExamId`, in-place edit of title and
    date sending the whole form, "הפסקת השיתוף" through `ConfirmAction`; then "שיתוף חומר":
    a select fed by `useOwnExams()`, date and minutes keyed by the picked exam so its values
    are the defaults, the exam id in a hidden field, an empty state linking to "מבחן חדש") and
    `LearnerMaterials` (links to the learner's own exam; a deleted one says "המבחן נמחק אצלך"
    with a "החזרה" button: `getExamBack`, then the row links to it and, on the learner's own
    screen, the shell's list is refreshed). A new share goes into the page's state with
    `withAssignment`; no reload. Progress stays a quiet line until 7e.
  - `components/MinutesField.tsx` is the minutes control, shared by `ExamForm` and the share form.
  - `classrooms/SourceChip.tsx`: the quiet chip "מהכיתה של / מהחומר של <bdi>teacher</bdi>" on
    Home's exam cards, the guardian's overview and the exam page. Not in the dark sidebar.
  - Exam page: `canEditCards` false shows the cards read-only (`CardSides`, no add form, row
    edit/delete or import) and says who writes them; practice, progress and "עריכת המבחן" stay.
    The delete prompt says the cards stay with the teacher whenever `from` is set. `ExamForm`
    shows a locked exam's title and date as read-only text with a hint naming the teacher, and
    `EditExam` sends only the minutes.
  - Joining refreshes the shell's exam list (the join may add exams); leaving does too (chips
    change). Join, leave, remove and delete-classroom prompts say the exams and progress stay.
- **Not done:** the import screen does not check `canEditCards` itself (a learner who types its
  address gets the server's 403 message); the share form has no unsaved-work guard; leaving one
  of two classrooms that share a deck detaches the exam though the other still shares it
  ("החזרה" there attaches it again); every exam read joins the deck's author, study routes
  included (card routes need it, so one shape stays).
