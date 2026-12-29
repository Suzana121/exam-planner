# exam-planner

Hebrew (RTL) web app: flashcards scheduled backward from an exam date.
Monorepo with npm workspaces: `server/` (Express 5 + TypeScript + Prisma 7 + PostgreSQL) and
`client/` (React 19 + Vite). Design direction lives in `docs/design.md`.

## Always use these skills

The owner asked for this on every task in this repo, without being reminded:

- **Design:** `frontend-design:frontend-design` before building or restyling any screen; then
  `audit-suite:make-interfaces-feel-better` and `audit-suite:web-design-guidelines` to polish.
- **Clean, correct code:** `audit-suite:vercel-react-best-practices` when writing React.
  After finishing each stage, run `/simplify`, then `/code-review`.
- **Before a big stage:** `audit-suite:audit-as-backend-eng` / `audit-suite:audit-as-frontend-eng`
  on the plan.

## Live preview while developing

The owner wants to watch the app while it is being built. At the start of any UI or feature work,
open the Browser pane with `preview_start` using the `exam-planner` config in `.claude/launch.json`
(runs `npm run dev`), and check every visible change there, on desktop and at mobile width (375px).

## Conventions

- The scheduler in `server/src/scheduler/` stays pure (no DB, no clock reads: pass `today` in) and
  fully unit-tested. It is the core of the product.
- Inject dependencies into `createApp` so route tests run without a database (see `app.test.ts`).
- Validate every request body and env var with zod.
- UI copy is Hebrew, plain and active ("שמירה", not "שלח"). Errors say what happened and how to fix it.
- Prisma is pinned to 7.x on purpose (the `latest` tag is an 8.0 RC with a different CLI).
  The client is generated into `server/src/generated/` (git-ignored) by `postinstall`.

## Commands

- `npm run db:up` start Postgres (Docker) · `npm run db:migrate` apply migrations
- `npm run dev` API on :4000 (`API_PORT`) and client on :5173 · `npm test` · `npm run lint` · `npm run typecheck`
- `npm run test:db -w server` also runs the Prisma repository tests against `exam_planner_test`
- CI (`.github/workflows/ci.yml`, on PRs and pushes to `main`): lint, typecheck, `npm test`,
  migrations + `test:db` on a Postgres 17 service, build. Node 26, as locally.

## Data model decisions

- An exam belongs to its learner (`Exam.ownerId`), even when a guardian created it for a child.
  Card progress (`CardState`, `Review`) therefore needs no user id: it is keyed by exam.
- Cards belong to a `Deck` (the material), not to the exam (the learner's plan over a deck).
  See stage 7a.
- A child profile is a `User` with `parentId`. `User.accountType` (STUDENT, PUPIL, PARENT,
  TEACHER) only shapes what the app shows; permissions never read it: the guardian/child
  relation is `parentId`, `requireGuardian` means "not a child profile" (any adult may add
  child profiles), and a child profile is always `PUPIL`.

## Exams, cards and import (stage 3)

- **Calendar days** (`server/src/calendar/day.ts`): `CalendarDay` is a branded `YYYY-MM-DD`
  string; compare days as strings. `todayIn(tz, now)`, `parseCalendarDay`, `toDbDate` /
  `fromDbDate` (`@db.Date` = midnight UTC), `addDays`, `daysBetween`. "Today" comes only from
  `services.study.today()` (built from `APP_TIMEZONE`, default `Asia/Jerusalem`); route tests fix
  it at `TEST_TODAY`. The scheduler takes `today: CalendarDay` as an argument.
- **Repositories** (`server/src/exams/repository.ts`, Prisma + in-memory in `test/services.ts`):
  domain types never carry a `Date` for a day. `ExamRepository`: `listByOwners` (nearest first,
  with `cardCount`), `findById`, `create`, `update`, `delete`. `CardRepository` (by deck since
  7a): `listByDeck` (oldest first: `createdAt`, then `id`), `count`, `create`,
  `addMany(deckId, pick)` (locks the deck row, hands `pick` the current cards, inserts what it
  returns in one transaction), `update`/`delete` scoped by `deckId`. To read an exam's cards:
  `cards.listByDeck(exam.deckId)` after `access.exam(user, id)`; to change them,
  `requireDeckAccess` + `deckExamOf(res)`.
- **Access** (`exams/access.ts`): an exam is managed by its owner or the owner's guardian;
  everyone else gets 404. `access.learnerId(user, requested?)` resolves whose exams a request
  is about. API: `/api/exams[?learnerId]`, `/api/exams/:id`, `/api/exams/:examId/cards[/:cardId]`,
  `POST /api/exams/:examId/cards/import[?dryRun=true]`. Limits: 5,000 cards per deck, 2,000 rows
  and 1 MB per import.
- **Import:** pure parsing in `exams/import/` (`text.ts`, `spreadsheet.ts`, `plan.ts`). The import
  router is mounted in `createApp` before the global 10 kB JSON parser, because it parses its
  own (1 MB) bodies. Spreadsheets use SheetJS 0.20.3 from its official CDN tarball
  (`cdn.sheetjs.com`): the npm `xlsx` package stopped at 0.18.5, which has known prototype-
  pollution and ReDoS advisories, and `exceljs` cannot read `.xls`. Uploads are checked by
  extension and magic bytes; `.xlsx` is unpacked with a size cap first (`zip.ts`), SheetJS reads
  with `nodim` and only columns A:B. CSV text is decoded by us (UTF-8, else Windows-1255).
- **No `shared/` workspace (decided):** the client does not run zod, so sharing would only save
  a few mirrored types (`client/src/api/exams.ts`, marked "Mirrors ...") at the cost of a build
  step the server's `tsc` + `node dist` setup does not have. Revisit if the client starts
  validating with the server's schemas.
- **Client:** `useLoad(load, key)` for screen data (its `setData` only edits the data of the key
  it was made under: `updateFor`, tested), `PageStatus` for its loading/error page,
  `ConfirmAction` for "are you sure?", `apiFetch` takes `json` (serialized) or `body` (FormData).
  Paths live in `lib/paths.ts`, Hebrew dates and counts in `lib/format.ts`. Card text is wrapped
  in `<bdi>` so English or "7 × 8" keeps its direction.

## Auth and API conventions (stage 2)

- **Errors:** every API error is `{ error: string }` in plain Hebrew that says how to fix it; the
  client shows it as is. Throw `AppError(status, message)` from routes; zod schemas carry Hebrew
  messages (`server/src/auth/schemas.ts`); `http/errors.ts` maps AppError, ZodError and body-parser
  errors, anything else is a logged 500.
- **Validation:** `validate({ body, params })` from `http/validate.ts`; handlers read typed `req.body`.
- **Session:** JWT (jose, HS256, 7 days) in an httpOnly, SameSite=Lax `session` cookie, Secure when
  `NODE_ENV=production`. Claims `{ sub: activeProfileId, familyId: guardianId }`. `requireAuth`
  reloads the user on every request (deleted profiles lose access at once) and sets
  `res.locals.auth`; read it with `authOf(res)`. `requireGuardian` blocks child profiles.
  Protected routers are mounted behind `authenticate` in `createApp`, not inside the router.
- **Profiles:** a child unlocks with a 4-digit PIN (bcrypt hash in `passwordHash`); going back to
  the guardian needs the guardian password. `/switch` is limited per family, `/login` and
  `/register` per IP; only failures count. Every such limiter is `failureLimiter({ windowMs, limit,
  key: 'ip' | 'family', counts? })` in `http/rateLimit.ts` (owns `TOO_MANY_TRIES`, the headers).
- **Tests:** route tests use `createTestServices()` (in-memory `UserRepository`, real bcrypt at
  cost 4, real JWTs). The Prisma repository has its own tests against `exam_planner_test`.
  Any new repository method goes in both implementations.
- **Client:** `apiFetch` (same-origin, cookie, throws `ApiError`, a 401 signs the app out);
  `AuthProvider` renders after the first `/me`; guards in `auth/guards.tsx`; forms use
  `useFormAction` (React 19 actions) and the `Field` / `PinField` components.
- **Before deploy (stage 7):** set `trust proxy` so rate limits see real IPs; make the Secure
  cookie not depend on NODE_ENV alone; consider server-side session revocation on logout; check
  the `Origin` header on the multipart card import (SameSite=Lax alone lets a same-site form post).

## Scheduler and study API (stage 4)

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

## Practice screen (stage 5)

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

## Progress dashboard (stage 6)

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

## Cards from a document (stage 6b)

No AI or model: rule-based detection plus highlighting by hand. The file is never stored.

- **Extraction** (`server/src/exams/import/documents/`):
  - `worker.ts`: `createDocumentReader()` reads each file in its own `worker_thread`. Limits:
    512 MB heap, 20 s timeout, 2 running and 6 waiting, else 503.
    - pdfjs-dist 6.5.438 (legacy build) with `isEvalSupported:false`, no font faces or system
      fonts, `maxImageSize:1`, no XFA.
    - Font names come from `getOperatorList()`, cached per document, and give the bold hint.
    - mammoth 1.13.1 `convertToHtml` with `externalFileAccess:false`, no embedded style map,
      images dropped.
  - `index.ts` `extractDocument`:
    - Checks extension plus magic bytes (`import/magic.ts`, shared with `spreadsheet.ts`).
      `.doc` and OLE get `OLD_DOC`.
    - A `.docx` passes `zipUnpackedSize` (60 MB) first.
    - A PDF with fewer than 20 letters is `SCANNED`; one with over 30% private-use or control
      characters is unreadable.
    - Warns about empty pages and truncated reading.
  - `pdf.ts` (pure):
    - Builds lines by baseline. A gap over 2.5× the font size starts a table cell.
    - Text drawn twice counts as bold.
    - Drops page numbers and running headers.
    - Headings come from size (≥ 1.15× the weighted-median body size) or an all-bold line.
    - Wrapped lines are joined.
  - `docx.ts`: a regex tokenizer over mammoth's HTML. It stops past `MAX_DOCUMENT_CHARS`.
  - `bidi.ts`: whether a PDF's Hebrew is stored reversed is decided once per document
    (`hebrewOrderScore`: final-letter positions and common words, both ways round). `reorder`
    reverses Hebrew runs and keeps Latin and digit runs in order.
  - Output: `Block { id, kind: heading|paragraph|listItem|tableRow, text, page?, boldRanges?
(UTF-16), cells?, level? }`.
- **Detection** (`detect.ts`, pure, `detectCards(blocks, existingCards)`). Rules, in priority
  order: `table`, `glossary`, `boldTerm`, `separator`, `definition`, `heading`.
  - `table`: two-column rows; skips the header row (`FRONT_HEADERS`/`BACK_HEADERS`) and
    numbering cells.
  - `glossary`: entries under "מילון מונחים", "Glossary" etc., with looser term limits.
    Same-level bold terms are allowed, because PDFs set them that way.
  - `boldTerm`: a leading bold term.
  - `separator`: `:` or a spaced/long dash. "כלומר" after it counts as `definition`.
  - `definition`: Hebrew sentences (המונח…, מוגדר כ, פירושו/משמעו, נקרא, הוא/היא/הם) and
    English ones (refers to, means, is a/an/the).
  - `heading`: a heading followed by a short paragraph. This is the only low-confidence rule,
    and it starts unchecked.
  - Terms are limited by word and character count and by `STOP_WORDS`.
  - Dedupe is within the document and against the exam's cards (`cardKey`). At most
    `MAX_IMPORT_ROWS` suggestions; a back is shortened at 500 characters.
  - JS `\b` does not work next to Hebrew letters; use lookaheads.
- **API:**
  - `POST /api/exams/:examId/documents/analyze` (multipart, one `file`, 10 MB) returns
    `{ blocks, suggestions: [{ id, blockId, front, back, page?, rule, confidence }], warnings }`
    and saves nothing.
    - Access (owner or guardian) is checked before the body is read.
    - Then a rate limit of 20 per 10 minutes per user.
    - Mounted before the JSON parser.
  - Saving goes through the existing import route, which now also takes JSON
    `{ cards: [{ front, back }] }` (1–2,000).
  - Multipart parsing for both routes is `http/upload.ts` `singleFileUpload`.
- **Client** (`client/src/documents/`):
  - The import screen has a third form. `DocumentReview` replaces the page with the
    suggestions list and the document text (two columns from 52rem, tabs below that).
  - State lives in the pure `draftState.ts`, unit-tested. `problemOf` blocks empty or too-long
    sides.
  - Highlighting a selection shows "זה המושג" / "זו ההגדרה". On touch or keyboard, a "סימון"
    button sits by each block, with an inline field for the missing side.
  - The bottom bar "הוספת N כרטיסיות" saves.
  - `useWarnBeforeUnload` (shared with practice) and an in-app leave prompt guard unsaved cards.
  - Limits shown in hints are mirrored in `LIMITS`.
- **Tests:** fixtures are built in code (`server/src/test/documents.ts`: docx zips, PDFs via
  pdf-lib + fontkit with Assistant OFL font subsets in `test/fixtures/fonts/`), in both glyph
  orders.
- **Known gaps:**
  - PDF tables are found only by wide gaps; no ruling lines.
  - Niqqud is not considered when deciding reversal.
  - PDFs with mirrored glyphs are not handled.
  - Reversal is decided per document, not per page.
  - Password-protected PDFs get a message but are untested with a real file.
  - The client re-splits a marked paragraph with its own regex (`sideOf`) instead of an offset
    sent by the server.
  - All blocks re-render when a hand-made pick starts or ends.
  - Each file starts a fresh worker (about 100–300 ms) rather than a warm pool.
  - On phones the selection toolbar can sit near the system's own menu.

## Redesign: app shell and tokens (stage 7.0)

- **Look:** `docs/design.md` is the source. Tokens are CSS custom properties at the top of
  `client/src/styles.css` (`--page`, `--surface`, `--ink`, `--blue`, `--highlighter`,
  `--radius-*`, `--sidebar-width`, `--tabbar-height`); use them, not raw colours. Rubik
  (`@fontsource-variable/rubik`) for all text; Secular One only for the countdown number and the
  logo. Building blocks: `.page`, `.page-head` + `.back-link`, `.panel`, `.hero-panel`,
  `.button` (+ `-today` highlighter CTA, `-quiet`, `-large`, `-wide`, `-small`), `.chip`,
  `.segmented`/`.segment`.
- **AppShell** (`client/src/shell/`) is a layout route around the front page and every signed-in
  screen except `/profiles`. For a visitor it renders the page alone. Signed in, it adds a dark
  sidebar from 52rem (logo, main links, upcoming exams, account) and a bottom tab bar on phones
  (three links + an "החשבון" popover). Practice hides the tab bar (`data-focus`).
  Pages render `<div className="page">`; the shell owns `<main id="main">`.
- **Nav by role** (`shell/nav.ts`, unit-tested) comes from the account type since stage 7b
  (see below). Link only to routes that exist.
- **Own exams:** the shell loads `listExams()` once per profile (`useLoad` with
  `keepPrevious`). `useOwnExams()` returns `{ load, refresh }`. Home reads it instead of fetching
  again and refreshes on mount. Call `refresh()` after anything that changes the list: exam
  save and card import do, and the exam page does when its card count crosses zero.
- **Unsaved work** (`shell/leaveGuard.ts`): a page calls `useUnsavedGuard(unsaved)` (practice
  and document review do). The shell then asks before its links, sign-out
  (`useAskBeforeLeaving`) and the browser's back button. `BrowserRouter` has no blocker, so
  back is held with one extra history entry for the same address (marked `unsavedWorkGuard`,
  with the router's key and index copied). The entry is removed once the work is saved; leaving
  goes `history.go(-2)`. A page's own exit link keeps its own ask.
- **API:** the `learner` summary in `GET /api/exams` has `week: DayAnswers[]` (seven days) for
  Home's week chart.
- **Not done:** after leaving from a page's own link with work unsaved, the extra history entry
  stays, so going back returns to that page (it loads fresh).

## Decks and exams (stage 7a)

- **Model:** `Deck { ownerId (the author), title, subject?, cards, exams }`. `Card.deckId`
  (Cascade). `Exam.deckId` (`onDelete: Restrict`); `Exam.title` is what the API shows. API paths
  and shapes did not change, and the client did not either.
- **In 7a every deck made by the API is personal:** `exams.create(data)` makes exam + deck in
  one nested create (owner = the learner, title = the exam's). `exams.create({ ...data, deckId })`
  puts the exam on an existing deck; no route passes it yet (7d), tests use it to share a deck.
  `exams.delete` deletes the exam, then its deck if no other exam uses it.
- **Title:** `Exam.title` is the one the API shows. `Deck.title` is set only when the deck is
  created; renaming an exam does not touch it, and nothing shows it (7d left it so). `update` is one `exam.update`.
- **Domain `Exam`** carries `deckId` and `deckOwnerId`. `findById` and `listByOwners` read the
  deck with `relationLoadStrategy: 'join'` (generator preview feature `relationJoins`): one SQL
  query, where Prisma's default sends a second one for the include.
  `access.deck(viewer, examId)` = may manage the exam and the deck's author (403 otherwise);
  card reads call `access.exam`. Card writes, import and document analyze go through the
  middleware `requireDeckAccess(access)` and read the exam with `deckExamOf(res)`, both in
  `exams/access.ts` (`res.locals.deckExam` is typed next to `auth` in `auth/session.ts`); for
  uploads it runs before the body is read.
- **Locks** (`FOR NO KEY UPDATE`, which does not block inserts that reference the row): answers
  lock the exam (`OF e`; learners sharing a card never wait on each other); imports lock the deck
  (`MAX_CARDS_PER_DECK`, 5,000, and dedupe are per deck, across its exams).
- **Index:** `Card @@index([deckId, createdAt, id])` serves `listByDeck`'s order and covers the
  foreign key (migration `20261225130000_card_deck_order_index`).
- **Migration** `20261225120000_deck_exam_split` was written by hand: each exam got a deck with
  the exam's own id, so `Card.deckId` = the old `Card.examId`. Rehearsed on a copy first.

## Account types (stage 7b)

- **Schema:** `enum AccountType` and `User.accountType`, no DB default (every create names a
  type; `createChild` always sets `PUPIL`). Migration `20261225140000_account_type` backfilled
  `PUPIL` for child profiles, `PARENT` for adults with children, else `STUDENT`. The server's
  one list of types is Prisma's generated `AccountType` object (`z.enum(AccountType, …)`).
- **API:** `POST /api/auth/register` requires `accountType` (message: "בחרו סוג חשבון: …",
  which lists no labels). `PublicUser` (session `user` and `profiles`, `/api/children`) carries
  `accountType`. `PATCH /api/auth/me { accountType }` returns the session; a child profile
  gets a 403, checked in the route. `UserRepository.setAccountType` updates adults only
  (`parentId: null`) and returns null for a child or an unknown id, in both implementations
  (in-memory twin tested in `test/services.test.ts`).
- **Prisma errors:** `db/prismaErrors.ts` has the codes (`UNIQUE_VIOLATION`,
  `FOREIGN_KEY_VIOLATION`, `RECORD_NOT_FOUND`), `isPrismaError` and `nullOn(code, query)`;
  the exams, users and study repositories use it.
- **Client:** labels, tile copy, `icon` and `ownListTitle` per type in `lib/accountTypes.ts`
  (a teacher's Home list is "החומרים שלי"). Register shows "מי אתם?" as native radios in a
  `fieldset.choice-group.type-tiles` (tiles built on `.choice`), nothing preselected, no
  `required`: the form's `onSubmit` checks for a type before sending, stops the submit (what was
  typed stays) and shows its own message on the group; server errors go to the form's
  `FormError`. `shell/nav.ts`: `roleOf` is the account type or `child` (by `isChild`);
  `showsChildren` (a PARENT, or any adult with child profiles) adds "הילדים", and Home uses it
  too: a PARENT without children gets the family section as an invitation to add a profile.
  `accountMenu(session)` (`changeType`, `addChild`) is computed once per shell render and
  passed to both account areas. Since 7c every role also has "הכיתות שלי".
  "סוג החשבון" is a plain controlled `.field` select in the shell's account area (sidebar and
  the phone's "החשבון" popover), disabled while saving, hidden for child profiles.

## Classrooms (stage 7c)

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

## Sharing material (stage 7d)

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

## Student progress for the teacher (stage 7e)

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

## Roadmap

- [x] 1. Skeleton
- [x] 2. Auth (JWT, guardian/child)
- [x] 3. Exams & cards, CSV/XLSX import
- [x] 4. Exam-aware scheduler
- [x] 5. Daily session screen
- [x] 6. Dashboard
- [x] 6b. Cards from PDF/Word documents (rule-based)
- [ ] 7. Deploy
