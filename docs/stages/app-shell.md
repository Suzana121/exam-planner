# Redesign: app shell and tokens (stage 7.0)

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
