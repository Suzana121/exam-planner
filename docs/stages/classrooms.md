# Classrooms (stage 7c)

Assignments (a deck shared with a class) are 7d, per-student progress is 7e.

- **Model:** `Classroom { id (uuid), teacherId, schoolName, subject, group?, joinCode @unique,
joinOpen, createdAt }`, `@@index([teacherId, createdAt])`. `Enrollment { classroomId,
learnerId, joinedAt }`, key `[classroomId, learnerId]`, `@@index([learnerId])`. Both cascade
  from their user and classroom. Migration `20261225150000_classrooms` (new tables only). The
  display name is "subject · group" with the school above; the same subject at two schools is
  two classrooms.
- **Join codes** (`classrooms/joinCode.ts`, pure): 6 characters from `JOIN_ALPHABET` (no
  0/O/1/I, 32^6 ≈ 1e9). `normalizeJoinCode` drops spaces and dashes and uppercases; look-alikes
  are not mapped, so the zod schema rejects them (400). `Services.classrooms.randomCode` is
  injected (`randomJoinCode`, crypto). Creating or renewing tries 5 fresh codes on a unique
  violation, then 503.
- **Repository** (`classrooms/repository.ts`, Prisma + in-memory twin in `test/services.ts`):
  the domain `Classroom` carries `teacherName` and `studentCount`, read in the same query
  (`withCountsQuery`, `relationLoadStrategy: 'join'`; both lists read both, kept as one include
  on purpose). `create` → `'taken'` on a taken code; `setCode` → `'taken'` or null (gone); `enroll` locks
  the classroom row (since 7d), so a repeated join returns the first `joinedAt` with
  `alreadyJoined` (safe under races), a deleted classroom or learner gives null.
  `findEnrollments(classroomId, learnerIds)` is one query for a whole family.
- **Access** (`classrooms/access.ts`): only `teacherId` manages a classroom (permissions never
  read `accountType`; any adult may create one, `requireAdult` keeps children out). `view`
  returns `teacher` or `learner` (the viewer's own enrollment, else a child's: three queries at
  most, the classroom and the family read in parallel). Leaving needs the teacher or
  `canManage(learner)`. Who may act for a learner is `createLearnerAccess(users)` in
  `users/access.ts` (`managedIds` = self + children, `canManage`, `learnerId`): built once in
  `createApp` and injected into `createExamAccess` and the classrooms router. Anything a viewer
  may not see is 404. Shared schema pieces (`patchOf`, `requiredText`, `idSchema`) are in
  `http/schemas.ts`.
- **API** (`routes/classrooms.ts`, behind `authenticate`):
  - `GET /api/classrooms[?learnerId]` → `{ teaching: TeacherClassroom[] (newest first; empty
for a child or when a guardian asks about a child), enrolled: LearnerClassroom[] (newest join
first) }`. Constant queries however many classrooms (a route test counts them).
  - `POST /api/classrooms` `{ schoolName 1–80, subject 1–80, group? 0–40, empty → null }` → 201
    `{ classroom: TeacherClassroom }`. `PATCH /:id` (any of those + `joinOpen`) and
    `POST /:id/code` → `{ classroom }`. `DELETE /:id` → 204.
  - `GET /:id` → teacher: `{ role: 'teacher', classroom: TeacherClassroom, students: [{ id,
displayName, joinedAt }] }` (oldest join first); learner or guardian: `{ role: 'learner',
classroom: LearnerClassroom, learnerId }` (`learnerId` = who is enrolled, for leaving).
  - `POST /join` `{ code, learnerId? }` → 200 `{ classroom: LearnerClassroom, alreadyJoined }`.
    404 unknown code, 403 closed, 409 own classroom or full. Someone already in gets 200 even
    when the classroom is closed or full.
  - `DELETE /:id/students/:learnerId` → 204 (teacher removes, learner or guardian leaves), 404
    when not enrolled.
  - `TeacherClassroom = { id, schoolName, subject, group, joinCode, joinOpen, studentCount,
createdAt }`; `LearnerClassroom = { id, schoolName, subject, group, teacherName, joinedAt }`.
    Both are `Pick<Classroom, …>`; separate whitelist mappers (`toTeacherClassroom` /
    `toLearnerClassroom`) so the code never reaches a learner.
- **Limits:** join is rate-limited per family (10) and per IP (30) in 15 minutes; only 403,
  404 (and 429) count, so typos (400) and 409s do not (`failureLimiter` with `counts`). Caps:
  `MAX_CLASSROOMS_PER_TEACHER` 100, `MAX_STUDENTS_PER_CLASSROOM` 300,
  each a 409 (checked before the write, so a race can pass a cap by one or two).
- **Privacy:** a teacher sees each student's `displayName` only (no email, exams or family); a
  learner never sees the code or other learners.
- **Tests:** `test/countCalls.ts` counts repository calls; `signUpGuardian(app, accountType)`.
- **Client:**
  - Shapes in `api/classrooms.ts` ("Mirrors ..."). Pure helpers in `classrooms/classrooms.ts`
    (tested): `classroomTitle`, `withJoined`, `codeFromLink`. `showsTeaching(session,
    teachingCount)` (TEACHER, or anyone who already teaches; never a child profile) is in
    `shell/nav.ts` next to `showsChildren`. `ClassroomCards.tsx` also has `SchoolAndTitle`,
    `NoClassroomsYet` and `ClassroomsStatus`, shared by Home and the classrooms screens.
  - Whose screen: `useLearnerParam()` (`{ learner, children, isSelf }` from `?learner=`) and
    `LearnerTabs({ pathFor, label })` (Home, Classrooms; the hook also in `NewExam`). Paths with
    `?learner=` come from one builder in `lib/paths.ts`.
  - Nav: "הכיתות שלי" in every role's sidebar; the tab bar is היום · הכיתות שלי · מבחן חדש,
    except for `showsChildren` (היום · הילדים · מבחן חדש).
  - `/classrooms[?learner=<id>][&code=]` (`pages/Classrooms.tsx`): a guardian picks whose
    classrooms are open with `LearnerTabs`; the join form and the list are that learner's
    (`listClassrooms(learnerId)`), so who joins is always the learner on screen; a join that
    ends after the pick changed is dropped by `useLoad`. Teaching list (its "+ כיתה חדשה" tile,
    or `NoClassroomsYet`) only on one's own view. The join panel is rendered once, a sticky side
    column from 64rem; on phones it comes first, and last for a teacher
    (`.class-list-layout[data-join='last']`, CSS `order`) unless a link brought a code.
  - `/classrooms/new` (guardian route, so not for child profiles), `/classrooms/:id`
    (`pages/ClassroomPage.tsx`): teacher view with the code in Secular One in a dashed box,
    copy code/link (`classrooms/useCopy.ts`; "הועתק" swaps in place, a failure shows the text
    to copy by hand), a `role="switch"` checkbox for `joinOpen`, "קוד חדש", inline details
    form, student rows (`.row-list`/`.row`, shared with the children page) and delete, each
    destructive step through `ConfirmAction`. `hooks/useSaving(fn)` → `[saving, error, run]`
    for saves outside a form (the switch, the account type select). Learner or
    guardian view: details and leaving. No tabs: one line says material and progress come later.
  - `/join?code=` (`pages/Join.tsx`) forwards to `/classrooms?code=`, which cleans the code
    (`codeFromLink`); nothing joins until "הצטרפות". Return path: `RequireSession` keeps
    `from` = path + query; `auth/returnPath.ts` (tested) only follows a path starting with one
    `/` (not `//` or `/\`), without control characters, and not `/login` or `/register`. Pages
    read it only through `useReturnPath()` and pass it on with `returnState(from)`: Login and
    Register to each other, `GuestOnly` to `/profiles`, which goes on to it.
  - Home: anyone who teaches (`showsTeaching`, counted from Home's own classrooms load, made
    for every adult) sees "הכיתות שלי" (up to `HOME_CLASSROOMS`, 4, plus "כל הכיתות") above the
    material list; other adults see nothing there.
  - Not done: the sidebar does not list the teacher's classes yet (design.md suggests it).
- **Decided in 7d** (see below): learners keep their exams when a classroom, an assignment or
  their membership ends. The limiter store is in memory: one instance only.
