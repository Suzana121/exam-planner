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
- Any new repository method goes in both implementations: Prisma and in-memory (`test/services.ts`).
- Prisma is pinned to 7.x on purpose (8.x has a different CLI); never run `npm audit fix --force`.
  The client is generated into `server/src/generated/` (git-ignored) by `postinstall`.

## Commands

- `npm run db:up` start Postgres (Docker) · `npm run db:migrate` apply migrations
- `npm run dev` API on :4000 (`API_PORT`) and client on :5173 · `npm test` · `npm run lint` · `npm run typecheck`
- `npm run test:db -w server` also runs the Prisma repository tests against `exam_planner_test`
- `npm run test:coverage` tests with minimum coverage (`vitest.config.ts`; never lower it)
- CI (`.github/workflows/ci.yml`, on PRs and pushes to `main`): lint, typecheck, `test:coverage`,
  migrations + `test:db` on a Postgres 17 service, build. Node 26, as locally.

## Folder map

- `client/src/pages/` one file per screen; `shell/` the frame and navigation around them
- `client/src/api/` typed requests to the server; `components/`, `hooks/`, `lib/` shared pieces
- `client/src/auth/`, `classrooms/`, `documents/`, `practice/`, `progress/` logic per feature
- `server/src/routes/` HTTP routes; `http/` validation, errors, uploads and rate limits
- `server/src/auth/`, `users/`, `exams/`, `classrooms/`, `study/` rules and repositories per feature
- `server/src/scheduler/` and `calendar/` pure planning and day logic; `test/` in-memory services
- `server/prisma/` schema and migrations; `docs/` design direction

## How data moves

Screen (`pages/`) → `useLoad` / `useFormAction` → `client/src/api/*` → `apiFetch` (session cookie) →
Express route → zod `validate` + access check → repository → Prisma → PostgreSQL. Answers come back as
JSON; the client keeps screen state only, nothing is stored in the browser.

## Details by area

Read the matching file in `docs/stages/` before changing that area, and record new decisions there,
not here (keep this file under 80 lines).

- `data-model.md`: who owns exams, decks and child profiles; read before any schema change
- `auth-and-api.md` (2): sessions, errors, validation, rate limits, **what to fix before deploy**
- `exams-and-import.md` (3): calendar days, repositories, access, CSV/Excel import
- `scheduler-and-study-api.md` (4): planning rules, sessions, reviews, progress
- `practice-screen.md` (5): queue state, saving answers, keyboard
- `progress-dashboard.md` (6): activity, streaks, summaries without N+1
- `cards-from-documents.md` (6b): PDF/Word reading, Hebrew order, detection rules
- `app-shell.md` (7.0): design tokens, navigation, unsaved-work guard
- `decks.md` (7a): decks against exams, locks
- `account-types.md` (7b): roles in the UI, registration
- `classrooms.md` (7c): join codes, access, privacy, limits
- `sharing-material.md` (7d): assignments, detached exams, **deleting a teacher**
- `student-progress.md` (7e): the teacher's progress page, hard cards

**Roadmap.** Done: stages 1–6, 6b and 7.0–7e. Next: 7, deploy (see the bold items above).
