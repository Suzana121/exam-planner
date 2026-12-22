import * as XLSX from 'xlsx';
import { AppError } from '../../http/errors.js';
import { MAX_IMPORT_ROWS, tooManyRows, type RawRow } from './plan.js';
import { TOO_BIG, zipUnpackedSize } from './zip.js';

const WRONG_TYPE = 'אפשר להעלות רק קובץ CSV או Excel (xlsx, xls). שמרו את הקובץ באחד מהם ונסו שוב.';
const UNREADABLE = 'לא הצלחנו לקרוא את הקובץ. פתחו אותו ב-Excel, שמרו מחדש ונסו שוב.';

/** Real 2,000-row sheets unpack to well under 1 MB; anything far bigger is not a word list. */
const MAX_UNPACKED_BYTES = 10 * 1024 * 1024;

const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04]; // .xlsx
const OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]; // .xls

const startsWith = (buffer: Buffer, magic: number[]) =>
  magic.every((byte, i) => buffer[i] === byte);

/** First-row titles that mean "this is a header, not a card". */
const FRONT_HEADERS = new Set([
  'מושג',
  'מונח',
  'שאלה',
  'מילה',
  'front',
  'term',
  'question',
  'word',
]);
const BACK_HEADERS = new Set(['הגדרה', 'תשובה', 'פירוש', 'תרגום', 'back', 'definition', 'answer']);

type Format = 'csv' | 'xlsx' | 'xls';

/** The name says what the user meant; the bytes must agree, so a renamed file is caught. */
function formatOf(buffer: Buffer, fileName: string): Format {
  const extension = /\.([a-z]+)$/i.exec(fileName)?.[1]?.toLowerCase();
  if (extension === 'xlsx' && startsWith(buffer, ZIP_MAGIC)) return 'xlsx';
  if (extension === 'xls' && startsWith(buffer, OLE_MAGIC)) return 'xls';
  // A CSV is text: binary spreadsheets renamed to .csv are refused.
  const binary = startsWith(buffer, ZIP_MAGIC) || startsWith(buffer, OLE_MAGIC);
  if (extension === 'csv' && !binary) return 'csv';
  throw new AppError(400, WRONG_TYPE);
}

/**
 * Excel's "CSV UTF-8" starts with a byte-order mark; its plain "CSV" on a Hebrew Windows is
 * Windows-1255. Anything that is not valid UTF-8 is read as the latter.
 */
export function decodeCsv(buffer: Buffer): string {
  if (startsWith(buffer, [0xff, 0xfe])) return new TextDecoder('utf-16le').decode(buffer);
  try {
    // TextDecoder drops a UTF-8 byte-order mark by itself.
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1255').decode(buffer);
  }
}

function readWorkbook(buffer: Buffer, format: Format): XLSX.WorkBook {
  if (format === 'xlsx') {
    const size = zipUnpackedSize(buffer, MAX_UNPACKED_BYTES);
    if (size === null) throw new AppError(400, UNREADABLE);
    if (size === TOO_BIG) {
      throw new AppError(400, 'הקובץ גדול מדי. השאירו בו רק את המושגים וההגדרות ונסו שוב.');
    }
  }
  try {
    return format === 'csv'
      ? // raw: keep "3/4" as text instead of guessing it is a date.
        XLSX.read(decodeCsv(buffer), { type: 'string', raw: true, dense: true })
      : XLSX.read(buffer, {
          type: 'buffer',
          dense: true,
          // The range comes from the cells, not from the size the file claims for its sheet.
          nodim: true,
          sheets: 0,
          cellHTML: false,
          cellFormula: false,
        });
  } catch {
    throw new AppError(400, UNREADABLE);
  }
}

/**
 * Reads the first two columns of the first sheet as term and definition. Row numbers are the
 * spreadsheet's own, so the user can find a row in Excel. A header row is skipped.
 */
export function parseSpreadsheet(buffer: Buffer, fileName: string): RawRow[] {
  const workbook = readWorkbook(buffer, formatOf(buffer, fileName));
  const firstSheet = workbook.SheetNames[0];
  const sheet = firstSheet === undefined ? undefined : workbook.Sheets[firstSheet];
  if (!sheet?.['!ref']) return [];

  const range = XLSX.utils.decode_range(sheet['!ref']);
  // Blank rows are allowed between cards, but not so many that the sheet is not a word list.
  // Checked before reading, since every row in the range becomes an object.
  if (range.e.r - range.s.r + 1 > MAX_IMPORT_ROWS * 2) throw tooManyRows();
  // Only the first two columns hold cards.
  range.e.c = Math.min(range.e.c, range.s.c + 1);

  // raw: false gives each cell as Excel shows it, e.g. a number with its formatting.
  const cells = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: false,
    defval: '',
    blankrows: true,
    range,
  });

  const rows = cells.map((cell, index) => ({
    row: range.s.r + 1 + index,
    front: String(cell[0] ?? ''),
    back: String(cell[1] ?? ''),
  }));
  const header = rows.find((r) => r.front.trim() || r.back.trim());
  const isHeader =
    header !== undefined &&
    FRONT_HEADERS.has(header.front.trim().toLowerCase()) &&
    BACK_HEADERS.has(header.back.trim().toLowerCase());
  return isHeader ? rows.filter((r) => r !== header) : rows;
}
