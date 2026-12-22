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
cp server/.env.example server/.env
npm run db:up
npm run db:migrate
npm run dev
```

Open http://localhost:5173. The API runs on http://localhost:4000 (`GET /api/health`).

## Status

Work in progress. See the roadmap in [CLAUDE.md](CLAUDE.md).
