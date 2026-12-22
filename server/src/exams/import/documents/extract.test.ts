import { describe, expect, it } from 'vitest';
import {
  buildDocx,
  buildEmptyPdf,
  buildPdf,
  buildZip,
  linesParagraph,
  paragraph,
  table,
  type PdfLine,
} from '../../../test/documents.js';
import { AppError } from '../../../http/errors.js';
import { detectCards } from './detect.js';
import { docxHtmlToBlocks } from './docx.js';
import { extractDocument, OLD_DOC, SCANNED } from './index.js';
import { createDocumentReader, DEFAULT_READER_OPTIONS } from './worker.js';

const reader = createDocumentReader();
const summarize = (blocks: { kind: string; text: string }[]) => blocks.map((b) => [b.kind, b.text]);

async function rejection(promise: Promise<unknown>): Promise<AppError> {
  const err = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(AppError);
  return err as AppError;
}

describe('docxHtmlToBlocks', () => {
  it('reads headings, paragraphs, lists, tables, bold and line breaks', () => {
    const blocks = docxHtmlToBlocks(
      '<h1>מבוא</h1><p><strong>תא</strong> &ndash; יחידה &amp; עוד</p><p>שורה א<br />שורה ב</p>' +
        '<ul><li>פריט <b>מודגש</b></li></ul><table><tr><td><p>מושג</p></td><td><p>הגדרה</p><p>המשך</p></td></tr></table>',
    );

    expect(blocks).toEqual([
      { kind: 'heading', text: 'מבוא', level: 1 },
      { kind: 'paragraph', text: 'תא &ndash; יחידה & עוד', boldRanges: [[0, 2]] },
      { kind: 'paragraph', text: 'שורה א' },
      { kind: 'paragraph', text: 'שורה ב' },
      { kind: 'listItem', text: 'פריט מודגש', boldRanges: [[5, 10]] },
      { kind: 'tableRow', text: 'מושג | הגדרה המשך', cells: ['מושג', 'הגדרה המשך'] },
    ]);
  });

  it('decodes numeric entities and drops invisible direction marks', () => {
    expect(docxHtmlToBlocks('<p>&#1488;&#x5D1; \u200Fג</p>')).toEqual([
      { kind: 'paragraph', text: 'אב ג' },
    ]);
  });
});

describe('extractDocument: Word', () => {
  it('reads a .docx and finds its cards', async () => {
    const file = buildDocx([
      paragraph('סיכום שיעור', 'Heading1'),
      paragraph([{ text: 'מיטוכונדריה', bold: true }, { text: ' – תחנת הכוח של התא' }]),
      paragraph('אוסמוזה מוגדרת כמעבר מים דרך קרום חדיר למחצה.'),
      linesParagraph(['כלב – dog', 'חתול – cat']),
      table([
        ['מושג', 'הגדרה'],
        ['ליזוזום', 'אברון שמפרק חומרים'],
      ]),
    ]);

    const { blocks, warnings } = await extractDocument(file, 'סיכום.docx', reader);

    expect(warnings).toEqual([]);
    expect(blocks[1]).toMatchObject({ id: 'b2', boldRanges: [[0, 11]] });
    expect(detectCards(blocks, []).suggestions.map((s) => [s.front, s.back, s.rule])).toEqual([
      ['מיטוכונדריה', 'תחנת הכוח של התא', 'boldTerm'],
      ['אוסמוזה', 'מעבר מים דרך קרום חדיר למחצה', 'definition'],
      ['כלב', 'dog', 'separator'],
      ['חתול', 'cat', 'separator'],
      ['ליזוזום', 'אברון שמפרק חומרים', 'table'],
    ]);
  });

  it('refuses an old .doc, even renamed to .docx', async () => {
    const ole = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]);

    expect((await rejection(extractDocument(ole, 'old.doc', reader))).message).toBe(OLD_DOC);
    expect((await rejection(extractDocument(ole, 'old.docx', reader))).message).toBe(OLD_DOC);
  });

  it('refuses a zip that unpacks to far more than a document (zip bomb)', async () => {
    const bomb = buildZip([{ name: 'word/document.xml', data: Buffer.alloc(70 * 1024 * 1024) }]);

    expect(bomb.length).toBeLessThan(200_000);
    expect((await rejection(extractDocument(bomb, 'bomb.docx', reader))).message).toMatch(
      /גדול מדי/,
    );
  });

  it('refuses a zip that is not a Word document', async () => {
    const zip = buildZip([{ name: 'hello.txt', data: 'hi' }]);

    expect((await rejection(extractDocument(zip, 'notes.docx', reader))).message).toMatch(
      /לא הצלחנו לקרוא/,
    );
  });

  it('says so when the document has no text', async () => {
    const err = await rejection(extractDocument(buildDocx([paragraph('')]), 'empty.docx', reader));

    expect(err.message).toMatch(/לא מצאנו טקסט/);
  });
});

describe('extractDocument: PDF', () => {
  const lines: PdfLine[] = [
    { text: 'סיכום ביולוגיה', size: 20 },
    { text: 'פוטוסינתזה: תהליך שבו צמחים הופכים אור לאנרגיה', gapBefore: 10 },
    { text: 'מים (H2O) הם חומר שקוף שנמצא בכל תא חי.', gapBefore: 10 },
    { text: 'מילון מונחים', size: 16, gapBefore: 10 },
    { text: 'אנזים – חלבון שמזרז תגובה', gapBefore: 4 },
    { text: 'Mitosis is the division of a cell nucleus', gapBefore: 10 },
    { text: '', cells: ['ריבוזום', 'אברון שמייצר חלבונים'], gapBefore: 10 },
  ];
  const expected = [
    ['heading', 'סיכום ביולוגיה'],
    ['paragraph', 'פוטוסינתזה: תהליך שבו צמחים הופכים אור לאנרגיה'],
    ['paragraph', 'מים (H2O) הם חומר שקוף שנמצא בכל תא חי.'],
    ['heading', 'מילון מונחים'],
    ['paragraph', 'אנזים – חלבון שמזרז תגובה'],
    ['paragraph', 'Mitosis is the division of a cell nucleus'],
    ['tableRow', 'ריבוזום | אברון שמייצר חלבונים'],
  ];

  it.each(['visual', 'logical'] as const)(
    'reads Hebrew in typed order whichever way the glyphs are stored (%s)',
    async (order) => {
      const { blocks } = await extractDocument(await buildPdf([lines], order), 'a.pdf', reader);

      expect(summarize(blocks)).toEqual(expected);
      expect(blocks.every((b) => b.page === 1)).toBe(true);
    },
  );

  it('sees bold fonts', async () => {
    const file = await buildPdf([
      [{ text: 'מושג מודגש', bold: true }, { text: 'וטקסט רגיל אחריו שאינו מודגש בכלל.' }],
    ]);

    const { blocks } = await extractDocument(file, 'bold.pdf', reader);

    expect(blocks.map((b) => [b.kind, b.text, b.level])).toEqual([
      ['heading', 'מושג מודגש', 2],
      ['paragraph', 'וטקסט רגיל אחריו שאינו מודגש בכלל.', undefined],
    ]);
  });

  it('explains a scan (pages without text)', async () => {
    expect(
      (await rejection(extractDocument(await buildEmptyPdf(2), 'scan.pdf', reader))).message,
    ).toBe(SCANNED);
  });

  it('warns about pages without text in an otherwise readable PDF', async () => {
    const file = await buildPdf([lines, [], lines]);

    const { warnings } = await extractDocument(file, 'mixed.pdf', reader);

    expect(warnings).toEqual(['בעמוד 2 לא נמצא טקסט (אולי הוא סרוק), ולכן הוא לא נקרא.']);
  });

  it('refuses a file whose bytes are not what its name says', async () => {
    const docx = buildDocx([paragraph('שלום')]);
    const pdf = await buildPdf([lines]);

    expect((await rejection(extractDocument(docx, 'renamed.pdf', reader))).message).toMatch(
      /רק קובץ PDF או Word/,
    );
    expect((await rejection(extractDocument(pdf, 'renamed.docx', reader))).message).toMatch(
      /רק קובץ PDF או Word/,
    );
    expect(
      (await rejection(extractDocument(Buffer.from('hello'), 'notes.txt', reader))).message,
    ).toMatch(/רק קובץ PDF או Word/);
  });

  it('refuses a broken PDF', async () => {
    const broken = Buffer.from('%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\n%%EOF');

    expect((await rejection(extractDocument(broken, 'broken.pdf', reader))).message).toMatch(
      /לא הצלחנו לקרוא/,
    );
  });

  it('refuses more pages than the limit', async () => {
    const small = createDocumentReader({
      ...DEFAULT_READER_OPTIONS,
      limits: { maxPages: 2, maxChars: 300_000 },
    });
    const file = await buildPdf([lines, lines, lines]);

    expect((await rejection(extractDocument(file, 'long.pdf', small))).message).toMatch(
      /במסמך יש 3 עמודים, ואפשר עד 2/,
    );
  });

  it('stops reading at the character limit and says how much was read', async () => {
    const small = createDocumentReader({
      ...DEFAULT_READER_OPTIONS,
      limits: { maxPages: 200, maxChars: 50 },
    });
    const file = await buildPdf([lines, lines, lines]);

    const { warnings } = await extractDocument(file, 'long.pdf', small);

    expect(warnings).toEqual(['המסמך ארוך, ולכן קראנו רק את 1 העמודים הראשונים מתוך 3.']);
  });

  it('gives up on a file that takes too long, and turns requests away when busy', async () => {
    const slow = createDocumentReader({
      ...DEFAULT_READER_OPTIONS,
      timeoutMs: 1,
      maxRunning: 1,
      maxWaiting: 0,
    });
    const file = await buildPdf([lines]);

    const [first, second] = await Promise.allSettled([
      extractDocument(file, 'a.pdf', slow),
      extractDocument(file, 'b.pdf', slow),
    ]);

    expect(first).toMatchObject({ status: 'rejected', reason: { status: 400 } });
    expect((first as PromiseRejectedResult).reason.message).toMatch(/כבד מדי/);
    expect(second).toMatchObject({ status: 'rejected', reason: { status: 503 } });
  });
});
