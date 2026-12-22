import { readFileSync } from 'node:fs';
import { crc32, deflateRawSync } from 'node:zlib';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, type PDFFont, type PDFPage } from 'pdf-lib';
import { reorder, reorderText } from '../exams/import/documents/bidi.js';

/**
 * Builds the PDF and Word files the document tests read, in code, so each test shows exactly
 * what its file holds. See fixtures/README.md.
 */

// ---------------------------------------------------------------- zip / docx

export interface ZipEntry {
  name: string;
  data: Buffer | string;
}

/** A minimal zip writer (local headers, central directory, end record). */
export function buildZip(entries: ZipEntry[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const raw = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data, 'utf8');
    const packed = deflateRawSync(raw);
    const name = Buffer.from(entry.name, 'utf8');
    const crc = crc32(raw);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    locals.push(local, name, packed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);

    offset += 30 + name.length + packed.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

const escapeXml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export interface Run {
  text: string;
  bold?: boolean;
}

/** One Word paragraph: plain text, or runs (some bold), with an optional style. */
export function paragraph(content: string | Run[], style?: 'Heading1' | 'Heading2'): string {
  const runs = typeof content === 'string' ? [{ text: content }] : content;
  const props = style
    ? `<w:pPr><w:pStyle w:val="${style}"/><w:bidi/></w:pPr>`
    : '<w:pPr><w:bidi/></w:pPr>';
  return `<w:p>${props}${runs
    .map(
      (r) =>
        `<w:r><w:rPr>${r.bold ? '<w:b/><w:bCs/>' : ''}<w:rtl/></w:rPr><w:t xml:space="preserve">${escapeXml(r.text)}</w:t></w:r>`,
    )
    .join('')}</w:p>`;
}

/** A Word table; each row is a list of cell texts. */
export function table(rows: string[][]): string {
  return `<w:tbl><w:tblPr><w:bidiVisual/></w:tblPr>${rows
    .map((cells) => `<w:tr>${cells.map((c) => `<w:tc>${paragraph(c)}</w:tc>`).join('')}</w:tr>`)
    .join('')}</w:tbl>`;
}

/** A paragraph with a line break (Shift+Enter) between each part. */
export function linesParagraph(lines: string[]): string {
  return `<w:p>${lines
    .map(
      (l, i) =>
        `<w:r>${i > 0 ? '<w:br/>' : ''}<w:t xml:space="preserve">${escapeXml(l)}</w:t></w:r>`,
    )
    .join('')}</w:p>`;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/></w:style>
</w:styles>`;

/** A .docx whose body is the given Word XML (see `paragraph` and `table`). */
export function buildDocx(body: string[]): Buffer {
  return buildZip([
    {
      name: '[Content_Types].xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`,
    },
    {
      name: '_rels/.rels',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
    },
    {
      name: 'word/_rels/document.xml.rels',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
    },
    { name: 'word/styles.xml', data: STYLES },
    {
      name: 'word/document.xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body.join('')}</w:body></w:document>`,
    },
  ]);
}

// ---------------------------------------------------------------- pdf

const FONTS = new URL('./fixtures/fonts/', import.meta.url);
const fontFile = (name: string) => readFileSync(new URL(`assistant-${name}-normal.woff`, FONTS));

export interface PdfLine {
  text: string;
  bold?: boolean;
  size?: number;
  /** Extra space above the line, in points (a new paragraph). */
  gapBefore?: number;
  /** Cells drawn far apart on the same line, right to left (a table row). */
  cells?: string[];
}

/**
 * How glyphs are stored: `visual` draws each line left to right as it looks (what most
 * producers do, and why extracted Hebrew comes out reversed); `logical` stores each character
 * in typed order at its own position, right to left (what Word and browsers do).
 */
type GlyphOrder = 'visual' | 'logical';

interface Fonts {
  hebrew: PDFFont;
  hebrewBold: PDFFont;
  latin: PDFFont;
  latinBold: PDFFont;
}

const isHebrew = (ch: string) => /[\u0590-\u05FF]/.test(ch);
const fontFor = (ch: string, bold: boolean, f: Fonts) =>
  isHebrew(ch) ? (bold ? f.hebrewBold : f.hebrew) : bold ? f.latinBold : f.latin;
const RIGHT = 545;
const LEFT = 50;

/** Draws text left to right from x, switching fonts by script. */
function drawRun(
  page: PDFPage,
  text: string,
  x: number,
  y: number,
  size: number,
  bold: boolean,
  f: Fonts,
) {
  let cursor = x;
  let run = '';
  let runFont: PDFFont | null = null;
  const flush = () => {
    if (!runFont || !run) return;
    page.drawText(run, { x: cursor, y, size, font: runFont });
    cursor += runFont.widthOfTextAtSize(run, size);
    run = '';
  };
  for (const ch of text) {
    const font = fontFor(ch, bold, f);
    if (font !== runFont) {
      flush();
      runFont = font;
    }
    run += ch;
  }
  flush();
}

const widthOf = (text: string, size: number, bold: boolean, f: Fonts) =>
  [...text].reduce((w, ch) => w + fontFor(ch, bold, f).widthOfTextAtSize(ch, size), 0);

/** Draws one logical string ending at `right` (RTL) or starting at `left` (LTR). */
function drawText(
  page: PDFPage,
  text: string,
  edge: number,
  y: number,
  size: number,
  bold: boolean,
  f: Fonts,
  order: GlyphOrder,
) {
  const rtl = rightToLeft(text);
  const visual = reorderText(text, rtl ? 'rtl' : 'ltr');
  const width = widthOf(visual, size, bold, f);
  const x = rtl ? edge - width : edge;
  if (order === 'visual' || !rtl) {
    drawRun(page, visual, x, y, size, bold, f);
    return;
  }
  // Logical order: each character in typed order, placed where it appears on the line.
  const placed = reorder(
    [...text].map((ch, i) => ({ ch, i })),
    'rtl',
  );
  const xOf = new Map<number, number>();
  let cursor = x;
  for (const c of placed) {
    xOf.set(c.i, cursor);
    cursor += fontFor(c.ch, bold, f).widthOfTextAtSize(c.ch, size);
  }
  [...text].forEach((ch, i) => {
    page.drawText(ch, { x: xOf.get(i)!, y, size, font: fontFor(ch, bold, f) });
  });
}

const rightToLeft = (text: string) =>
  (text.match(/[\u05D0-\u05EA]/g)?.length ?? 0) >= (text.match(/[A-Za-z]/g)?.length ?? 0);

/** A PDF of pages of lines, Hebrew right-aligned, in the Assistant font (SIL OFL). */
export async function buildPdf(pages: PdfLine[][], order: GlyphOrder = 'visual'): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const fonts: Fonts = {
    hebrew: await doc.embedFont(fontFile('hebrew-400'), { subset: true }),
    hebrewBold: await doc.embedFont(fontFile('hebrew-700'), { subset: true }),
    latin: await doc.embedFont(fontFile('latin-400'), { subset: true }),
    latinBold: await doc.embedFont(fontFile('latin-700'), { subset: true }),
  };
  for (const lines of pages) {
    const page = doc.addPage([595, 842]);
    let y = 790;
    for (const line of lines) {
      const size = line.size ?? 12;
      y -= (line.gapBefore ?? 0) + size * 1.4;
      if (line.cells) {
        // Right cell first; each cell gets its own column.
        line.cells.forEach((cell, i) =>
          drawText(page, cell, RIGHT - i * 250, y, size, line.bold ?? false, fonts, order),
        );
      } else {
        drawText(
          page,
          line.text,
          rightToLeft(line.text) ? RIGHT : LEFT,
          y,
          size,
          line.bold ?? false,
          fonts,
          order,
        );
      }
    }
  }
  return Buffer.from(await doc.save());
}

/** A PDF with no text at all, like a scan (an empty page per entry). */
export async function buildEmptyPdf(pages = 1): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++)
    doc.addPage([595, 842]).drawRectangle({ x: 50, y: 50, width: 400, height: 600 });
  return Buffer.from(await doc.save());
}
