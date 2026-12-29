# Exams, cards and import (stage 3)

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
