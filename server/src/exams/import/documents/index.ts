import { AppError } from '../../../http/errors.js';
import { extensionOf, OLE_MAGIC, PDF_MAGIC, startsWith, ZIP_MAGIC } from '../magic.js';
import { TOO_BIG, zipUnpackedSize } from '../zip.js';
import { numberBlocks, type Block, type BlockDraft } from './blocks.js';
import { docxHtmlToBlocks } from './docx.js';
import { pdfToBlocks } from './pdf.js';
import { MAX_DOCUMENT_CHARS, UNREADABLE_DOCUMENT, type DocumentReader } from './worker.js';

export type { Block } from './blocks.js';

export const MAX_DOCUMENT_MB = 10;
/** A .docx is a zip; real lecture notes, pictures included, unpack to far less. */
const MAX_DOCX_UNPACKED_BYTES = 60 * 1024 * 1024;

const WRONG_TYPE = 'אפשר להעלות רק קובץ PDF או Word (‎.docx‎). שמרו את המסמך באחד מהם ונסו שוב.';
export const OLD_DOC = 'קובצי ‎.doc‎ ישנים לא נתמכים. שמרו את הקובץ כ־‎.docx‎ ונסו שוב.';
export const SCANNED =
  'נראה שזה מסמך סרוק: יש בו תמונות של עמודים ולא טקסט, ולכן אי אפשר לקרוא ממנו מושגים. אם יש לכם את הקובץ המקורי (Word או PDF שנשמר מתוכנה), העלו אותו.';
const UNREADABLE_TEXT =
  'הטקסט בקובץ שמור בקידוד שאי אפשר לקרוא. נסו לשמור אותו שוב כ-PDF מתוך Word, או העלו את קובץ ה-Word עצמו.';
const EMPTY = 'לא מצאנו טקסט במסמך. בדקו שזה הקובץ הנכון ונסו שוב.';

/** The name says what the user meant; the bytes must agree, so a renamed file is caught. */
function formatOf(bytes: Uint8Array, fileName: string): 'pdf' | 'docx' {
  const extension = extensionOf(fileName);
  if (extension === 'doc' || (extension === 'docx' && startsWith(bytes, OLE_MAGIC))) {
    throw new AppError(400, OLD_DOC);
  }
  // Some producers put a few bytes before the header; the spec allows it in the first 1 KB.
  if (extension === 'pdf' && findPdfHeader(bytes)) return 'pdf';
  if (extension === 'docx' && startsWith(bytes, ZIP_MAGIC)) return 'docx';
  throw new AppError(400, WRONG_TYPE);
}

function findPdfHeader(bytes: Uint8Array): boolean {
  const end = Math.min(bytes.length - PDF_MAGIC.length, 1024);
  for (let i = 0; i <= end; i++) {
    if (startsWith(bytes, PDF_MAGIC, i)) return true;
  }
  return false;
}

export interface ExtractedDocument {
  blocks: Block[];
  /** Notes for the user: pages that look scanned, text left out. */
  warnings: string[];
}

/** Characters that mean the PDF's fonts carry no real text mapping. */
const GARBLED = /[\uE000-\uF8FF\uFFFD]|(?![\t\n\r\f\v])\p{Cc}/gu;

function pageList(pages: number[]): string {
  const shown = pages.slice(0, 5).join(', ');
  return pages.length > 5 ? `${shown} ועוד ${pages.length - 5}` : shown;
}

/** Cuts the blocks once their text passes MAX_DOCUMENT_CHARS. */
function capped(drafts: BlockDraft[]): { drafts: BlockDraft[]; cut: boolean } {
  let total = 0;
  for (let i = 0; i < drafts.length; i++) {
    total += drafts[i]!.text.length;
    if (total > MAX_DOCUMENT_CHARS) return { drafts: drafts.slice(0, i), cut: true };
  }
  return { drafts, cut: false };
}

/**
 * Reads an uploaded PDF or .docx into blocks of text, in memory only. Checks the type by name
 * and bytes, unpacks a .docx with a size cap before parsing it, and explains scans and other
 * files that hold no readable text.
 */
export async function extractDocument(
  bytes: Uint8Array,
  fileName: string,
  reader: DocumentReader,
): Promise<ExtractedDocument> {
  const format = formatOf(bytes, fileName);
  const warnings: string[] = [];
  let drafts: BlockDraft[];

  if (format === 'docx') {
    const size = zipUnpackedSize(
      Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length),
      MAX_DOCX_UNPACKED_BYTES,
    );
    if (size === null) throw new AppError(400, UNREADABLE_DOCUMENT);
    if (size === TOO_BIG) {
      throw new AppError(
        400,
        'המסמך גדול מדי אחרי פתיחה. מחקו ממנו תמונות או חלקו אותו לכמה קבצים ונסו שוב.',
      );
    }
    const raw = await reader.read('docx', bytes);
    if (raw.kind !== 'docx') throw new AppError(400, UNREADABLE_DOCUMENT);
    drafts = docxHtmlToBlocks(raw.html, MAX_DOCUMENT_CHARS);
  } else {
    const raw = await reader.read('pdf', bytes);
    if (raw.kind !== 'pdf') throw new AppError(400, UNREADABLE_DOCUMENT);
    const all = raw.pages
      .flat()
      .map((item) => item.str)
      .join('');
    const letters = all.replace(/\s/g, '').length;
    if (letters < 20) throw new AppError(400, SCANNED);
    const garbled = all.match(GARBLED)?.length ?? 0;
    if (garbled > letters * 0.3) throw new AppError(400, UNREADABLE_TEXT);

    const text = pdfToBlocks(raw.pages);
    drafts = text.blocks;
    const empty = text.emptyPages;
    if (empty.length === 1) {
      warnings.push(`בעמוד ${empty[0]} לא נמצא טקסט (אולי הוא סרוק), ולכן הוא לא נקרא.`);
    } else if (empty.length > 1) {
      warnings.push(`בעמודים ${pageList(empty)} לא נמצא טקסט (אולי הם סרוקים), ולכן הם לא נקראו.`);
    }
    if (raw.pages.length < raw.numPages) {
      warnings.push(
        `המסמך ארוך, ולכן קראנו רק את ${raw.pages.length} העמודים הראשונים מתוך ${raw.numPages}.`,
      );
    }
  }

  const { drafts: kept, cut } = capped(drafts);
  if (cut) warnings.push('המסמך ארוך, ולכן מוצג רק החלק הראשון שלו. אפשר לחלק אותו לכמה קבצים.');
  const blocks = numberBlocks(kept);
  if (blocks.length === 0) throw new AppError(400, format === 'pdf' ? SCANNED : EMPTY);
  return { blocks, warnings };
}
