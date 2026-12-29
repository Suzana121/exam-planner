# מתכנן למבחן · Exam Planner

A Hebrew flashcard app that plans your study days backward from the exam date, for students,
families and teachers.

![A student's home screen: 8 days left until a biology exam, today's plan and how ready each exam is](docs/images/home.png)

I built it for my husband and my nephews and nieces, and because I missed a tool like this when I
was a student. Most flashcard apps plan for long-term memory, so a card can come back a week after
the exam. This one knows the date.

## What it does

- **Plans each day.** You set the exam date and your daily minutes. The app spreads the new cards
  over the days left and brings every card back for a last check in the final two days. If you skip
  a day, the plan adjusts.
- **Makes cards from your material.** Type them, paste text, or import CSV and Excel files. You can
  also upload a PDF or Word summary: the app finds terms and definitions with fixed rules (no AI),
  and you approve each card.
- **Runs a short daily practice.** One card at a time, four answers from "again" to "easy", with
  keyboard shortcuts.
- **Shows how ready you are.** A readiness score, a forecast of the coming days and a streak.
- **Works for families.** A parent adds child profiles that open with a 4-digit PIN, and follows
  each child's progress.
- **Works for classes.** Students join with a code. A teacher shares cards, each student gets a
  personal plan, and the teacher sees who is falling behind and which cards are hard.

![The teacher's page: each student's readiness and streak, and the cards the class finds hard](docs/images/teacher-progress.png)

The people and data in the screenshots are made up.

**Next:** put the app online. For now it runs only on your computer.

## How it is built

- **Client:** React 19, TypeScript and Vite. The whole interface is right-to-left.
- **Server:** Node.js, Express 5 and TypeScript. zod checks the data in each request.
- **Database:** PostgreSQL, through Prisma (it turns TypeScript calls into database queries).
- **Tests:** Vitest and Supertest. GitHub Actions runs them on every pull request.

```mermaid
flowchart LR
  A[React screen] -->|"request with session cookie"| B[Express route]
  B --> C[Check input and access]
  C --> D[(PostgreSQL)]
  D -->|"cards and progress"| E[Scheduler]
  E -->|"cards for today"| A
```

## Run it

You need Node.js 22.22+, 24 or 26 (tested on 26) and Docker, with ports 4000, 5173 and 5432 free.

```bash
git clone https://github.com/Suzana121/exam-planner.git
cd exam-planner
npm install
cp server/.env.example server/.env
openssl rand -base64 48
```

Copy the text that the last command prints into `JWT_SECRET` in `server/.env`. It signs the login
sessions. The other values already match the Docker database. Then:

```bash
npm run db:up
npm run db:migrate
npm run dev
```

Open http://localhost:5173 and create an account. To try the import, use
[sample-cards.csv](client/public/sample-cards.csv).

## Tests

```bash
npm test
```

This needs no database. It covers the scheduler (including simulated learners who study, or skip
days, until the exam), the API routes, file import and the client's logic. The React screens have
no automated tests yet.

The database code has its own tests, which use a separate database:

```bash
docker compose exec db psql -U exam -d exam_planner -c "CREATE DATABASE exam_planner_test"
DATABASE_URL=postgresql://exam:exam@localhost:5432/exam_planner_test npx -w server prisma migrate deploy
npm run test:db -w server
```

## Decisions and challenges

**The plan is never saved.** A saved plan is wrong as soon as someone skips a day. So the app saves
only the answers and each card's state, and works out today's cards again on every request. The
scheduler is a pure function: it gets the cards and today's date, and does not read the clock or the
database. That is why a test can run a whole study period in a moment.
[How the scheduler works](server/src/scheduler/README.md)

**When there is not enough time, the app says so.** With 120 new cards, an exam tomorrow and 15
minutes a day, the plan cannot fit. Hiding that would be misleading, and ignoring the time limit
would break the user's choice. The app shows the most important cards, says how many minutes the
full plan needs, and lets the user decide.

**Hebrew in PDF files can be stored backward.** Some PDFs keep the letters in reverse order, so the
text comes out unreadable. The app looks for clues, such as final letters (ם, ן, ץ) at the wrong end
of a word, decides once for the whole document, and fixes the order without reversing English words
and numbers. [More about reading documents](docs/stages/cards-from-documents.md)

Notes on the other parts are in [docs/stages](docs/stages/).

## How I worked

I built this project with Claude Code, an AI coding tool. I decided what the product does, its rules
and its design.

## License

[MIT](LICENSE)
