# מתכנן למבחן · Exam Planner

Flashcards that know when your exam is.

You enter an exam date and the material. Every day the app gives you a short review session,
10–15 minutes, and plans it backward from the exam date. Every card gets introduced before the
exam, every card gets reviewed in the last two days, and if you skip a day the plan rebalances
itself.

Ordinary flashcard apps schedule reviews for long-term memory and don't know your deadline. This
one does.

Built for Hebrew speakers (full RTL), for students and for kids whose parent manages their profile.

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
```

Route tests run without a database: they use in-memory repositories, with real bcrypt and real
JWTs. The Prisma repositories have their own tests that run against a separate database:

```bash
docker compose exec db psql -U exam -d exam_planner -c "CREATE DATABASE exam_planner_test"
DATABASE_URL=postgresql://exam:exam@localhost:5432/exam_planner_test npx -w server prisma migrate deploy
npm run test:db -w server
```

## Status

Work in progress. See the roadmap in [CLAUDE.md](CLAUDE.md).
