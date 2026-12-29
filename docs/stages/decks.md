# Decks and exams (stage 7a)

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
