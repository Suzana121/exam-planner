# מתכנן למבחן · Exam Planner

Flashcards that know when your exam is.

You enter an exam date and the material. Every day the app gives you a short review session,
10–15 minutes, and plans it backward from the exam date. Every card gets introduced before the
exam, every card gets reviewed in the last two days, and if you skip a day the plan rebalances
itself.

Ordinary flashcard apps schedule reviews for long-term memory and don't know your deadline. This
one does.

Built for Hebrew speakers (full RTL), for students and for kids whose parent manages their profile.

## Features

- **Accounts and family profiles.** A guardian signs up with email and password and adds child
  profiles that unlock with a 4-digit PIN. A guardian manages the children's exams and sees their
  progress, but only the learner answers cards.
- **Exams and cards.** Each exam has a date and a daily time budget (5–60 minutes). Cards are
  written one by one, pasted as text, or imported from CSV, XLS or XLSX, with a preview that
  flags bad rows and duplicates before anything is saved.
- **Cards from a document.** Upload a summary or worksheet as PDF or Word (.docx) and the app
  suggests term/definition cards with plain rules, no AI: "מושג – הגדרה" lines, bold terms,
  definition sentences ("X הוא…", "X is a…"), two-column tables and glossary sections. It also
  repairs reversed Hebrew from PDFs. Each suggestion says why it was found. You edit or uncheck
  suggestions, and you can mark more terms by highlighting them in the text. Nothing is saved,
  the file included, until you add the cards.
- **Exam-aware scheduler.** New cards are spread evenly up to two days before the exam. Reviews
  follow SM-2 but are capped before the exam day. Every card is checked once more in the last two
  days. Skipped days rebalance by themselves. When the plan does not fit in the daily time, the
  app says how many minutes today needs.
- **Daily practice.** One card at a time, with four answers (שוב / קשה / טוב / קל), a card flip,
  keyboard shortcuts, retries that are applied once, and a tear-off calendar sheet when the day
  is done.
- **Progress.** Each exam has a progress page with a countdown, readiness from 0 to 100 with a
  plain explanation, card counts, a 7-day activity chart (with a text table for screen readers),
  a forecast of the coming days and the current streak. When the plan is behind, it gives one
  sentence on what to do today. The home screen shows readiness and today's status for each
  exam, and a guardian sees each child's day at a glance.

## Stack

- **Server:** Node.js, Express 5, TypeScript, Prisma 7, PostgreSQL, zod, JWT
- **Client:** React 19, Vite, TypeScript
- **Tests:** Vitest, Supertest

## Running locally

Requires Node 22+ and Docker.

```bash
npm install
cp server/.env.example server/.env   # then set JWT_SECRET: openssl rand -base64 48
npm run db:up
npm run db:migrate
npm run dev
```

Open http://localhost:5173. The API runs on http://localhost:4000 (`GET /api/health`).

"Today" follows `APP_TIMEZONE` (default `Asia/Jerusalem`). Spreadsheet import uses SheetJS, which
`npm install` fetches from its official CDN (`cdn.sheetjs.com`), as SheetJS documents. A sample
file to import is at `client/public/sample-cards.csv`.

## How the scheduler works

See [server/src/scheduler/README.md](server/src/scheduler/README.md): it plans backward from the
exam date, so every card is seen in time and checked again in the last two days.

## Tests

```bash
npm test
npm run test:coverage   # also measures coverage; CI fails below the minimum
```

Route tests run without a database: they use in-memory repositories, with real bcrypt and real
JWTs. The Prisma repositories have their own tests that run against a separate database:

```bash
docker compose exec db psql -U exam -d exam_planner -c "CREATE DATABASE exam_planner_test"
DATABASE_URL=postgresql://exam:exam@localhost:5432/exam_planner_test npx -w server prisma migrate deploy
npm run test:db -w server
```

## Status

The MVP (stages 1–6) is complete; deployment is next. See the roadmap in [CLAUDE.md](CLAUDE.md);
design decisions for each part are in [docs/stages](docs/stages/).
