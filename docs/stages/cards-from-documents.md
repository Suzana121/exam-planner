# Cards from a document (stage 6b)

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
