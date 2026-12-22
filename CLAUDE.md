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

## Data model decisions

- An exam belongs to its learner (`Exam.ownerId`), even when a guardian created it for a child.
  Card progress (`CardState`, `Review`) therefore needs no user id.
- A child profile is a `User` with `parentId`; there is no separate role column to keep in sync.

## Decided for upcoming stages (from the skeleton review)

- **Calendar day:** add `APP_TIMEZONE` (default `Asia/Jerusalem`) and one `todayIn(tz)` helper.
  Every route and the scheduler derive "today" only from it, never from `new Date()` in UTC.
- **Stage 3:** consider a `shared/` workspace for zod schemas and types used by both sides.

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
  `/register` per IP; only failures count.
- **Tests:** route tests use `createTestServices()` (in-memory `UserRepository`, real bcrypt at
  cost 4, real JWTs). The Prisma repository has its own tests against `exam_planner_test`.
  Any new repository method goes in both implementations.
- **Client:** `apiFetch` (same-origin, cookie, throws `ApiError`, a 401 signs the app out);
  `AuthProvider` renders after the first `/me`; guards in `auth/guards.tsx`; forms use
  `useFormAction` (React 19 actions) and the `Field` / `PinField` components.
- **Before deploy (stage 7):** set `trust proxy` so rate limits see real IPs; make the Secure
  cookie not depend on NODE_ENV alone; consider server-side session revocation on logout.

## Roadmap

- [x] 1. Skeleton
- [x] 2. Auth (JWT, guardian/child)
- [ ] 3. Exams & cards, CSV/XLSX import
- [ ] 4. Exam-aware scheduler
- [ ] 5. Daily session screen
- [ ] 6. Dashboard
- [ ] 7. Deploy
