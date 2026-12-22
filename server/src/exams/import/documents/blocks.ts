/**
 * A piece of a document's text, in reading order. The analyzer returns these so the user can read
 * the document and mark cards in it; detection reads them too. Nothing here is stored.
 */
export interface Block {
  /** `b1`, `b2`, … in document order; suggestions point back to their block. */
  id: string;
  kind: 'heading' | 'paragraph' | 'listItem' | 'tableRow';
  /** Logical order (as typed), whitespace collapsed. Table rows join their cells with " | ". */
  text: string;
  /** 1-based, PDFs only. */
  page?: number;
  /** Bold stretches of `text`, as [start, end) offsets. Only when some of it is bold. */
  boldRanges?: [number, number][];
  /** Table rows only: each cell's text, right to left as read. */
  cells?: string[];
  /** Headings only: 1 is the biggest. In a PDF, 1 means larger type and 2 bold body type. */
  level?: number;
}

export type BlockDraft = Omit<Block, 'id'>;

/** Bidi controls and zero-width characters that PDFs and Word sprinkle into text. */
const INVISIBLE = /[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;

/** Merges touching or overlapping ranges, so the client gets the fewest spans. */
function mergeRanges(ranges: [number, number][]): [number, number][] {
  const sorted = ranges.filter(([s, e]) => e > s).sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const [start, end] of sorted) {
    const last = merged.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

/** Text with per-character bold flags, normalized together so offsets stay right. */
export interface MarkedChar {
  ch: string;
  bold: boolean;
}

/** Collapses whitespace and trims, keeping each character's bold flag. */
export function finishText(chars: MarkedChar[]): { text: string; boldRanges?: [number, number][] } {
  const out: MarkedChar[] = [];
  for (const c of chars) {
    const ch = c.ch.normalize('NFC').replace(INVISIBLE, '');
    if (!ch) continue;
    if (/\s/.test(ch)) {
      if (out.length > 0 && out.at(-1)!.ch !== ' ') out.push({ ch: ' ', bold: false });
    } else {
      for (const part of ch) out.push({ ch: part, bold: c.bold });
    }
  }
  while (out.at(-1)?.ch === ' ') out.pop();
  // A space between two bold words is part of the bold stretch ("מושג מודגש" is one term).
  out.forEach((c, i) => {
    if (c.ch === ' ') c.bold = Boolean(out[i - 1]?.bold && out[i + 1]?.bold);
  });

  const text = out.map((c) => c.ch).join('');
  const ranges: [number, number][] = [];
  let offset = 0;
  for (const c of out) {
    if (c.bold) ranges.push([offset, offset + c.ch.length]);
    offset += c.ch.length;
  }
  const boldRanges = mergeRanges(ranges);
  return boldRanges.length > 0 ? { text, boldRanges } : { text };
}

/** Gives drafts their ids and drops empty ones. */
export function numberBlocks(drafts: BlockDraft[]): Block[] {
  return drafts.filter((d) => d.text !== '').map((d, i) => ({ id: `b${i + 1}`, ...d }));
}
