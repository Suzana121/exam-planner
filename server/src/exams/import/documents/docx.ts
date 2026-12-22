import { finishText, type BlockDraft, type MarkedChar } from './blocks.js';

/**
 * Reads the HTML that mammoth makes from a .docx into blocks. mammoth writes a small, regular
 * subset (h1–h6, p, ul/ol/li, table/tr/td/th, strong, em, a, br, img, sup/sub) and escapes text,
 * so a tokenizer is enough; no general HTML parser is needed. Pure.
 */

const TOKEN = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b[^>]*?(\/?)>|([^<]+)/g;
const ENTITY = /&(?:#(\d+)|#x([0-9a-fA-F]+)|(amp|lt|gt|quot|apos|nbsp));/g;
const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decode(text: string): string {
  return text.replace(ENTITY, (_m, dec?: string, hex?: string, name?: string) => {
    if (name) return NAMED[name]!;
    const code = dec ? Number(dec) : parseInt(hex!, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });
}

const HEADING = /^h[1-6]$/;

/**
 * Stops once the blocks hold more than `maxChars` of text, so a huge document is not tokenized
 * to the end only to be cut afterwards; the caller sees the overflow and warns.
 */
export function docxHtmlToBlocks(html: string, maxChars = Number.POSITIVE_INFINITY): BlockDraft[] {
  const blocks: BlockDraft[] = [];
  let kind: BlockDraft['kind'] | null = null;
  let chars: MarkedChar[] = [];
  let bold = 0;
  /** Inside a table row: the cells so far, and the open one. */
  let row: MarkedChar[][] | null = null;
  let cell: MarkedChar[] | null = null;
  let listDepth = 0;
  let level = 0;
  let total = 0;

  const push = (block: BlockDraft) => {
    blocks.push(block);
    total += block.text.length;
  };
  const flush = () => {
    if (kind && chars.length > 0) {
      push({ kind, ...finishText(chars), ...(kind === 'heading' && { level }) });
    }
    chars = [];
  };
  /** Closes the open block and starts `next` (null: none until the next text). */
  const start = (next: BlockDraft['kind'] | null) => {
    flush();
    kind = next;
  };

  for (const match of html.matchAll(TOKEN)) {
    if (total > maxChars) return blocks;
    const [, closing, rawTag, selfClosing, text] = match;
    if (text !== undefined) {
      const piece = [...decode(text)].map((ch) => ({ ch, bold: bold > 0 }));
      if (cell) cell.push(...piece);
      else {
        if (!kind) kind = listDepth > 0 ? 'listItem' : 'paragraph';
        chars.push(...piece);
      }
      continue;
    }
    const tag = rawTag!.toLowerCase();
    const opening = !closing;

    if (tag === 'strong' || tag === 'b') {
      if (!selfClosing) bold = Math.max(0, bold + (opening ? 1 : -1));
    } else if (tag === 'br') {
      // A line break inside a paragraph usually separates entries ("מושג – הגדרה" per line).
      if (cell) cell.push({ ch: ' ', bold: false });
      else if (kind) start(kind);
    } else if (tag === 'tr') {
      if (opening) {
        start(null);
        row = [];
      } else if (row) {
        const cells = row.map((c) => finishText(c).text);
        if (cells.some((c) => c !== '')) {
          push({ kind: 'tableRow', text: cells.filter(Boolean).join(' | '), cells });
        }
        row = null;
        cell = null;
      }
    } else if (tag === 'td' || tag === 'th') {
      if (opening && row) {
        cell = [];
        row.push(cell);
      } else if (!opening) {
        cell = null;
      }
    } else if (cell) {
      // Paragraphs inside a cell are separated by a space.
      if (tag === 'p' && opening && cell.length > 0) cell.push({ ch: ' ', bold: false });
    } else if (tag === 'ul' || tag === 'ol') {
      start(null);
      listDepth = Math.max(0, listDepth + (opening ? 1 : -1));
    } else if (tag === 'li') {
      start(opening ? 'listItem' : null);
    } else if (tag === 'p' || HEADING.test(tag)) {
      if (opening) {
        start(tag === 'p' ? (listDepth > 0 ? 'listItem' : 'paragraph') : 'heading');
        level = tag === 'p' ? 0 : Number(tag[1]);
      } else {
        start(null);
      }
    }
  }
  flush();
  return blocks;
}
