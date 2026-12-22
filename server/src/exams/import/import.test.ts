import { deflateRawSync } from 'node:zlib';
import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { AppError } from '../../http/errors.js';
import { MAX_IMPORT_ROWS, planImport, type RawRow } from './plan.js';
import { decodeCsv, parseSpreadsheet } from './spreadsheet.js';
import { parsePastedText } from './text.js';
import { TOO_BIG, zipUnpackedSize } from './zip.js';

const texts = (rows: RawRow[]) => rows.map(({ front, back }) => [front.trim(), back.trim()]);

describe('parsePastedText', () => {
  it.each([
    ['hyphen', 'כלב-dog'],
    ['en dash', 'כלב – dog'],
    ['em dash', 'כלב—dog'],
    ['tab', 'כלב\tdog'],
    ['comma', 'כלב, dog'],
  ])('splits on a %s', (_name, line) => {
    expect(texts(parsePastedText(line))).toEqual([['כלב', 'dog']]);
  });

  it('splits at the first separator only, keeping the rest of the definition', () => {
    expect(texts(parsePastedText('מים – H2O, נוזל - שקוף'))).toEqual([['מים', 'H2O, נוזל - שקוף']]);
  });

  it('keeps a hyphenated term whole when the line has a clearer separator', () => {
    expect(texts(parsePastedText('דו-חיים – בעלי חיים שחיים במים וביבשה'))).toEqual([
      ['דו-חיים', 'בעלי חיים שחיים במים וביבשה'],
    ]);
  });

  it('skips blank lines but counts them in row numbers, with any line ending', () => {
    const rows = parsePastedText('א – 1\r\n\n  \nב – 2\rג – 3');

    expect(rows.map((r) => r.row)).toEqual([1, 4, 5]);
  });

  it('stops at the row limit instead of reading a huge paste to the end', () => {
    const text = Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => `${i}-x`).join('\n');

    expect(parsePastedText('\n'.repeat(1_000_000))).toEqual([]);
    expect(() => parsePastedText(text)).toThrow(/יותר מ-2,000 שורות/);
  });
});

describe('planImport', () => {
  const row = (n: number, front: string, back: string): RawRow => ({ row: n, front, back });

  it('drops empty rows and reports the ones to fix, in Hebrew, by row', () => {
    const preview = planImport(
      [row(1, 'א', '1'), row(2, '  ', ''), row(3, '', 'בלי מושג'), row(4, 'בלי הגדרה', ' ')],
      [],
      100,
    );

    expect(preview.cards).toEqual([row(1, 'א', '1')]);
    expect(preview.errors).toEqual([
      { row: 3, message: 'שורה 3: חסר מושג' },
      { row: 4, message: 'שורה 4: חסרה הגדרה' },
    ]);
  });

  it('reports a side longer than 500 characters', () => {
    const preview = planImport([row(1, 'א', 'ב'.repeat(501))], [], 100);

    expect(preview.errors[0]?.message).toBe('שורה 1: ההגדרה ארוכה מ-500 תווים');
  });

  it('skips cards the exam already has and repeats within the batch', () => {
    const preview = planImport(
      [row(1, ' א ', '1'), row(2, 'ב', '2'), row(3, 'ב', '2'), row(4, 'ב', '3')],
      [{ front: 'א', back: '1' }],
      100,
    );

    expect(texts(preview.cards)).toEqual([
      ['ב', '2'],
      ['ב', '3'],
    ]);
    expect(preview.duplicates.map((d) => d.row)).toEqual([1, 3]);
    expect(preview.duplicates[0]?.message).toBe('שורה 1: הכרטיסייה כבר קיימת');
  });

  it(`refuses more than ${MAX_IMPORT_ROWS} rows as a whole`, () => {
    const rows = Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => row(i + 1, `${i}`, 'x'));

    expect(() => planImport(rows, [], 10_000)).toThrow(/יותר מ-2,000 שורות/);
    expect(planImport(rows.slice(1), [], 10_000).cards).toHaveLength(MAX_IMPORT_ROWS);
  });

  it('refuses input with no cards at all', () => {
    expect(() => planImport([row(1, '', '')], [], 100)).toThrow(AppError);
  });

  it('refuses more cards than the exam has room for', () => {
    expect(() => planImport([row(1, 'א', '1'), row(2, 'ב', '2')], [], 1)).toThrow(/עוד 1/);
  });
});

function xlsxBuffer(rows: unknown[][], bookType: 'xlsx' | 'xls' = 'xlsx'): Buffer {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), 'מילים');
  return XLSX.write(workbook, { type: 'buffer', bookType }) as Buffer;
}

describe('parseSpreadsheet', () => {
  it('reads a UTF-8 CSV with a byte-order mark, skipping the header row', () => {
    const csv = Buffer.concat([
      Buffer.from([0xef, 0xbb, 0xbf]),
      Buffer.from('מושג,הגדרה\nשלום,hello\n"תפוח, עץ",3/4\n', 'utf8'),
    ]);

    const rows = parseSpreadsheet(csv, 'מילים.csv');

    expect(rows.map(({ row, front, back }) => [row, front, back])).toEqual([
      [2, 'שלום', 'hello'],
      // Quoted commas stay in the cell, and 3/4 stays text rather than becoming a date.
      [3, 'תפוח, עץ', '3/4'],
    ]);
  });

  it('reads Excel’s plain Hebrew CSV (Windows-1255) and semicolon separators', () => {
    // "שלום;עולם" in Windows-1255.
    const csv = Buffer.from([0xf9, 0xec, 0xe5, 0xed, 0x3b, 0xf2, 0xe5, 0xec, 0xed]);

    expect(decodeCsv(csv)).toBe('שלום;עולם');
    expect(texts(parseSpreadsheet(csv, 'words.CSV'))).toEqual([['שלום', 'עולם']]);
  });

  it('reads an XLSX built in memory, with numbers as Excel shows them', () => {
    const buffer = xlsxBuffer([['term', 'definition'], ['7 × 8', 56], [], ['כלב', 'dog']]);

    const rows = parseSpreadsheet(buffer, 'table.xlsx');

    expect(rows.map(({ row, front, back }) => [row, front, back])).toEqual([
      [2, '7 × 8', '56'],
      [3, '', ''],
      [4, 'כלב', 'dog'],
    ]);
  });

  it('reads an old-style XLS', () => {
    expect(texts(parseSpreadsheet(xlsxBuffer([['כלב', 'dog']], 'xls'), 'old.xls'))).toEqual([
      ['כלב', 'dog'],
    ]);
  });

  it.each([
    ['a PDF', Buffer.from('%PDF-1.7'), 'notes.pdf'],
    ['a spreadsheet renamed to .csv', xlsxBuffer([['a', 'b']]), 'table.csv'],
    ['text renamed to .xlsx', Buffer.from('a,b'), 'table.xlsx'],
    ['a file without an extension', Buffer.from('a,b'), 'table'],
  ])('refuses %s', (_name, buffer, name) => {
    expect(() => parseSpreadsheet(buffer, name)).toThrow(/רק קובץ CSV או Excel/);
  });

  it('ignores a sheet size the file claims but its cells do not fill', () => {
    const workbook = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([['כלב', 'dog']]);
    // Written into the file as <dimension ref="A1:C50000"/>: if it were trusted, the sheet
    // would be refused for having far too many rows.
    sheet['!ref'] = 'A1:C50000';
    XLSX.utils.book_append_sheet(workbook, sheet, 'x');
    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

    expect(texts(parseSpreadsheet(buffer, 'huge.xlsx'))).toEqual([['כלב', 'dog']]);
  });

  it('refuses a sheet with far more rows than a word list', () => {
    const rows = Array.from({ length: MAX_IMPORT_ROWS * 2 + 1 }, (_, i) => [`${i}`, 'x']);

    expect(() => parseSpreadsheet(xlsxBuffer(rows), 'long.xlsx')).toThrow(/יותר מ-2,000/);
  });

  it('refuses a broken XLSX with a hint instead of crashing', () => {
    const broken = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(100)]);

    expect(() => parseSpreadsheet(broken, 'broken.xlsx')).toThrow(/לא הצלחנו לקרוא/);
  });
});

/** A one-file zip whose headers claim `declaredSize` bytes, whatever the data really holds. */
function zipWith(content: Buffer, declaredSize: number): Buffer {
  const name = Buffer.from('xl/worksheets/sheet1.xml');
  const packed = deflateRawSync(content);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(8, 8); // deflated
  local.writeUInt32LE(packed.length, 18);
  local.writeUInt32LE(declaredSize, 22);
  local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(packed.length, 20);
  central.writeUInt32LE(declaredSize, 24);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt32LE(0, 42); // local header offset
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + name.length, 12);
  end.writeUInt32LE(local.length + name.length + packed.length, 16);
  return Buffer.concat([local, name, packed, central, name, end]);
}

describe('zipUnpackedSize', () => {
  it('measures a real workbook', () => {
    const size = zipUnpackedSize(xlsxBuffer([['a', 'b']]), 10_000_000);

    expect(size).toBeGreaterThan(1000);
    expect(size).toBeLessThan(100_000);
  });

  it('catches a zip bomb that lies about its size', () => {
    const bomb = zipWith(Buffer.alloc(20 * 1024 * 1024), 10);

    expect(bomb.length).toBeLessThan(100_000);
    expect(zipUnpackedSize(bomb, 10 * 1024 * 1024)).toBe(TOO_BIG);
    expect(() => parseSpreadsheet(bomb, 'bomb.xlsx')).toThrow(/גדול מדי/);
  });

  it('returns null for something that is not a zip', () => {
    expect(zipUnpackedSize(Buffer.from('not a zip at all, just text'), 1000)).toBeNull();
    expect(zipUnpackedSize(Buffer.alloc(5), 1000)).toBeNull();
  });
});
