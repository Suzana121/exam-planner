import { directionOf, hebrewOrderScore, looksReversed, reorder, type Direction } from './bidi.js';
import { finishText, type BlockDraft, type MarkedChar } from './blocks.js';
import type { PdfItem } from './worker.js';

/**
 * Rebuilds lines and paragraphs from the text pieces pdf.js reports. A PDF has no paragraphs,
 * only glyphs at positions, so everything here is a heuristic, kept simple and tested:
 *
 * - pieces on the same baseline form a line, read by their x position;
 * - the whole document's Hebrew is checked once for reversed pieces (see bidi.ts);
 * - a wide gap inside a line splits it into table cells;
 * - bigger or all-bold short lines are headings, bulleted lines list items, and wrapped lines
 *   of one paragraph are joined back together;
 * - page numbers and running headers or footers are dropped.
 */

interface Line {
  page: number;
  /** Baseline, from the top of the page. */
  y: number;
  size: number;
  /** Horizontal extent, for telling a full (wrapped) line from the last line of a paragraph. */
  left: number;
  right: number;
  text: string;
  boldRanges?: [number, number][];
  cells?: string[];
  allBold: boolean;
}

/** A gap wider than this many font sizes splits a line into cells. */
const CELL_GAP = 2.5;
/** A gap wider than this many font sizes is a space. */
const SPACE_GAP = 0.15;

const PAGE_NUMBER =
  /^(?:[-–—\s]*\d{1,4}[-–—\s]*|(?:עמוד|עמ'|page)\s*\d{1,4}(?:\s*(?:מתוך|of|\/)\s*\d{1,4})?|\d{1,4}\s*(?:\/|מתוך|of)\s*\d{1,4})$/i;
const BULLET = /^(?:[•●▪◦○■□►✓·*]|[-–]|\d{1,2}[.)]|[א-ת][.)])\s+/;
/** "מושג – …" or "מושג: …" at the start of a line: a new entry, not a wrapped line. */
const ENTRY_START = /^[^\s:–—-]+(?:\s+[^\s:–—-]+){0,5}\s*(?::|\s[-–—]\s)/;

const isWhitespace = (s: string) => s.trim() === '';

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

/** The value in the middle when each one counts `weight` times. */
function weightedMedian(pairs: [value: number, weight: number][]): number {
  const sorted = pairs.toSorted((a, b) => a[0] - b[0]);
  const half = sorted.reduce((n, [, w]) => n + w, 0) / 2;
  let seen = 0;
  for (const [value, weight] of sorted) {
    seen += weight;
    if (seen > half) return value;
  }
  return 0;
}

/** Groups a page's pieces by baseline, top to bottom; each group is sorted left to right. */
function groupLines(items: PdfItem[]): PdfItem[][] {
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: { y: number; size: number; items: PdfItem[] }[] = [];
  for (const item of sorted) {
    const line = lines.at(-1);
    if (line && Math.abs(item.y - line.y) <= Math.min(line.size, item.size) * 0.4) {
      line.items.push(item);
    } else {
      lines.push({ y: item.y, size: item.size, items: [item] });
    }
  }
  return lines.map((l) => l.items.sort((a, b) => a.x - b.x));
}

/**
 * The characters of one piece, left to right as drawn. Reversed documents already store them
 * that way; logical ones are reordered (a Hebrew piece reads right to left).
 */
function visualChars(item: PdfItem, reversedPieces: boolean, fallback: Direction): MarkedChar[] {
  const chars = [...item.str].map((ch) => ({ ch, bold: item.bold }));
  // A piece without letters (a bracket, a dash) takes the document's direction.
  return reversedPieces ? chars : reorder(chars, directionOf(item.str, fallback));
}

/** Pieces of a line, left to right, split into cells at wide gaps; spaces put back at gaps. */
function visualCells(
  items: PdfItem[],
  reversedPieces: boolean,
  fallback: Direction,
): MarkedChar[][] {
  const cells: MarkedChar[][] = [[]];
  let previous: PdfItem | undefined;
  for (const item of items) {
    if (isWhitespace(item.str)) {
      cells.at(-1)!.push({ ch: ' ', bold: false });
      continue;
    }
    // Some PDFs fake bold by drawing the same text twice, slightly shifted.
    if (previous && previous.str === item.str && Math.abs(previous.x - item.x) < item.size * 0.2) {
      for (const c of cells.at(-1)!.slice(-item.str.length)) c.bold = true;
      continue;
    }
    if (previous) {
      const gap = item.x - (previous.x + previous.width);
      if (gap > item.size * CELL_GAP) cells.push([]);
      else if (gap > item.size * SPACE_GAP) cells.at(-1)!.push({ ch: ' ', bold: false });
    }
    cells.at(-1)!.push(...visualChars(item, reversedPieces, fallback));
    previous = item;
  }
  return cells.filter((cell) => cell.some((c) => !isWhitespace(c.ch)));
}

function buildLine(
  page: number,
  items: PdfItem[],
  reversedPieces: boolean,
  fallback: Direction,
): Line | null {
  const text = items.filter((i) => !isWhitespace(i.str));
  if (text.length === 0) return null;
  const visual = visualCells(items, reversedPieces, fallback);
  const direction = directionOf(
    visual
      .flat()
      .map((c) => c.ch)
      .join(''),
    fallback,
  );
  const cells = visual.map((cell) => finishText(reorder(cell, direction)));
  // Cells are read in the line's direction: the right-hand one first in Hebrew.
  if (direction === 'rtl') cells.reverse();

  const line = {
    page,
    y: median(text.map((i) => i.y)),
    size: median(text.map((i) => i.size)),
    left: Math.min(...text.map((i) => i.x)),
    right: Math.max(...text.map((i) => i.x + i.width)),
    allBold: text.every((i) => i.bold),
  };
  if (cells.length > 1) {
    return { ...line, text: cells.map((c) => c.text).join(' | '), cells: cells.map((c) => c.text) };
  }
  return { ...line, ...cells[0]! };
}

/** Lines that repeat at the top or bottom of most pages (running headers and footers). */
function runningLines(pages: Line[][]): Set<string> {
  const repeated = new Set<string>();
  if (pages.length < 3) return repeated;
  const counts = new Map<string, number>();
  for (const lines of pages) {
    const edges = new Set([...lines.slice(0, 2), ...lines.slice(-2)].map((l) => keyOf(l.text)));
    for (const key of edges) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (const [key, count] of counts) if (count > pages.length / 2) repeated.add(key);
  return repeated;
}

/** Page numbers inside a running header differ from page to page; digits are ignored. */
const keyOf = (text: string) => text.replace(/\d+/g, '#');

function shiftRanges(ranges: [number, number][] | undefined, by: number): [number, number][] {
  return (ranges ?? []).map(([s, e]) => [s + by, e + by]);
}

export interface PdfText {
  blocks: BlockDraft[];
  /** Pages without any text: probably scanned. */
  emptyPages: number[];
  reversed: boolean;
}

/** Turns pdf.js pieces, page by page, into ordered blocks. */
export function pdfToBlocks(pages: PdfItem[][]): PdfText {
  const all = pages.flat();
  const allText = all.map((i) => i.str).join(' ');
  const reversedPieces = looksReversed(hebrewOrderScore(allText));
  const fallback = directionOf(allText, 'rtl');

  const lines = pages.map((items, index) =>
    groupLines(items)
      .map((group) => buildLine(index + 1, group, reversedPieces, fallback))
      .filter((line): line is Line => line !== null),
  );
  const running = runningLines(lines);
  const bodySize = weightedMedian(lines.flat().map((l) => [l.size, Math.min(l.text.length, 200)]));

  const blocks: BlockDraft[] = [];
  const emptyPages: number[] = [];
  lines.forEach((pageLines, index) => {
    const kept = pageLines.filter((l) => !PAGE_NUMBER.test(l.text) && !running.has(keyOf(l.text)));
    if (pageLines.length === 0) emptyPages.push(index + 1);
    const widest = Math.max(0, ...kept.map((l) => l.right - l.left));
    let previous: Line | undefined;
    let open: (BlockDraft & { joinable: boolean }) | undefined;

    for (const line of kept) {
      const block = classify(line, bodySize);
      const wrapped =
        open?.joinable === true &&
        previous !== undefined &&
        block.kind === 'paragraph' &&
        line.y - previous.y <= previous.size * 1.9 &&
        Math.abs(line.size - previous.size) <= previous.size * 0.1 &&
        previous.right - previous.left >= widest * 0.75 &&
        !ENTRY_START.test(line.text);
      if (wrapped && open) {
        const by = open.text.length + 1;
        open.text = `${open.text} ${block.text}`;
        const ranges = [...(open.boldRanges ?? []), ...shiftRanges(block.boldRanges, by)];
        if (ranges.length > 0) open.boldRanges = ranges;
      } else {
        open = { ...block, joinable: block.kind === 'paragraph' || block.kind === 'listItem' };
        blocks.push(open);
      }
      previous = line;
    }
  });

  return {
    blocks: blocks.map(({ joinable: _joinable, ...block }: BlockDraft & { joinable?: boolean }) =>
      finishBlock(block),
    ),
    emptyPages,
    reversed: reversedPieces,
  };
}

/** Joined lines may leave bold ranges that touch; they are merged again. */
function finishBlock(block: BlockDraft): BlockDraft {
  if (!block.boldRanges) return block;
  // Ranges count UTF-16 units, so an emoji (two units) must not shift the marks after it.
  const ranges = block.boldRanges;
  let offset = 0;
  const marked: MarkedChar[] = [...block.text].map((ch) => {
    const bold = ranges.some(([start, end]) => offset >= start && offset < end);
    offset += ch.length;
    return { ch, bold };
  });
  const { text, boldRanges } = finishText(marked);
  const rest: BlockDraft = { ...block, text };
  delete rest.boldRanges;
  return boldRanges ? { ...rest, boldRanges } : rest;
}

function classify(line: Line, bodySize: number): BlockDraft {
  const base = { page: line.page };
  if (line.cells) return { ...base, kind: 'tableRow', text: line.text, cells: line.cells };

  const bullet = BULLET.exec(line.text);
  if (bullet) {
    const cut = bullet[0].length;
    return {
      ...base,
      kind: 'listItem',
      text: line.text.slice(cut),
      ...(line.boldRanges && {
        boldRanges: line.boldRanges
          .map(([s, e]): [number, number] => [Math.max(0, s - cut), e - cut])
          .filter(([, e]) => e > 0),
      }),
    };
  }
  const words = line.text.split(' ').length;
  const bigger = bodySize > 0 && line.size >= bodySize * 1.15;
  if (
    (bigger || (line.allBold && !ENTRY_START.test(line.text))) &&
    words <= 10 &&
    !/[.,;]$/.test(line.text)
  ) {
    return { ...base, kind: 'heading', text: line.text, level: bigger ? 1 : 2 };
  }
  return {
    ...base,
    kind: 'paragraph',
    text: line.text,
    ...(line.boldRanges && { boldRanges: line.boldRanges }),
  };
}
