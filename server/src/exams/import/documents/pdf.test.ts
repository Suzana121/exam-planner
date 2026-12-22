import { describe, expect, it } from 'vitest';
import { pdfToBlocks } from './pdf.js';
import type { PdfItem } from './worker.js';

/** A piece of text at a position; `width` is 6 points a character. */
const item = (str: string, x: number, y: number, extra: Partial<PdfItem> = {}): PdfItem => ({
  str,
  x,
  y,
  width: str.length * 6,
  size: 12,
  bold: false,
  ...extra,
});

/** Words laid out right to left from x = 500, as a Hebrew line looks, each piece reversed. */
function visualLine(words: string[], y: number, extra: Partial<PdfItem> = {}): PdfItem[] {
  let right = 500;
  return words.map((word) => {
    const width = word.length * 6;
    right -= width;
    const piece = item([...word].reverse().join(''), right, y, extra);
    right -= 4; // the space
    return piece;
  });
}

const reverse = (s: string) => [...s].reverse().join('');
const texts = (pages: PdfItem[][]) => pdfToBlocks(pages).blocks.map((b) => [b.kind, b.text]);

describe('pdfToBlocks', () => {
  it('reads reversed Hebrew pieces right to left and in typed order', () => {
    const result = pdfToBlocks([
      visualLine(['תא', 'הוא', 'יחידת', 'החיים', 'הקטנה', 'ביותר'], 100),
    ]);

    expect(result.reversed).toBe(true);
    expect(result.blocks[0]?.text).toBe('תא הוא יחידת החיים הקטנה ביותר');
  });

  it('leaves logical pieces as they are, placed by position', () => {
    // A logical producer: each word stored as typed, placed right to left.
    const words = ['צמחים', 'הופכים', 'אור', 'לאנרגיה', 'של', 'השמש'];
    let right = 500;
    const pieces = words.map((w) => {
      right -= w.length * 6 + 4;
      return item(w, right, 100);
    });

    const result = pdfToBlocks([pieces]);

    expect(result.reversed).toBe(false);
    expect(result.blocks[0]?.text).toBe('צמחים הופכים אור לאנרגיה של השמש');
  });

  it('joins the wrapped lines of a paragraph and splits at a short last line', () => {
    const long = [
      'מילה'.repeat(1),
      'ארוכה',
      'מאוד',
      'שממשיכה',
      'עוד',
      'ועוד',
      'לאורך',
      'כל',
      'השורה',
    ];
    const blocks = texts([
      [
        ...visualLine(long, 100),
        ...visualLine(long, 116),
        ...visualLine(['וזה', 'הסוף.'], 132),
        ...visualLine(long, 170),
      ],
    ]);

    expect(blocks).toHaveLength(2);
    expect(blocks[0]?.[1]).toMatch(/השורה מילה ארוכה .* וזה הסוף\.$/);
  });

  it('does not join a line that starts a new "term – definition" entry', () => {
    const blocks = texts([
      [
        ...visualLine(
          ['אנזים', '–', 'חלבון', 'שמזרז', 'תגובה', 'כימית', 'בגוף', 'החי', 'והצומח'],
          100,
        ),
        ...visualLine(['הורמון', '–', 'חומר', 'שמעביר', 'מסר', 'בדם', 'בין', 'איברי', 'הגוף'], 116),
      ],
    ]);

    expect(blocks.map((b) => b[1])).toEqual([
      'אנזים – חלבון שמזרז תגובה כימית בגוף החי והצומח',
      'הורמון – חומר שמעביר מסר בדם בין איברי הגוף',
    ]);
  });

  it('makes larger or all-bold short lines headings, and bulleted lines list items', () => {
    const blocks = pdfToBlocks([
      [
        ...visualLine(['מילון', 'מונחים'], 60, { size: 18 }),
        ...visualLine(['פוטוסינתזה'], 100, { bold: true }),
        ...visualLine(['•', 'תא', 'הוא', 'יחידת', 'החיים'], 130),
        ...visualLine(['גוף', 'הטקסט', 'הרגיל', 'כאן'], 160),
      ],
    ]).blocks;

    expect(blocks.map((b) => [b.kind, b.text, b.level])).toEqual([
      ['heading', 'מילון מונחים', 1],
      ['heading', 'פוטוסינתזה', 2],
      ['listItem', 'תא הוא יחידת החיים', undefined],
      ['paragraph', 'גוף הטקסט הרגיל כאן', undefined],
    ]);
  });

  it('marks bold pieces as bold ranges', () => {
    const line = [
      ...visualLine(['מיטוכונדריה'], 100, { bold: true }),
      ...visualLine(['–', 'תחנת', 'הכוח', 'של', 'התא'], 100).map((p) => ({ ...p, x: p.x - 70 })),
    ];

    const [block] = pdfToBlocks([line]).blocks;

    expect(block?.text).toBe('מיטוכונדריה – תחנת הכוח של התא');
    expect(block?.boldRanges).toEqual([[0, 'מיטוכונדריה'.length]]);
  });

  it('sees text drawn twice in the same place as bold', () => {
    const word = item(reverse('אנזים'), 400, 100);
    const [block] = pdfToBlocks([
      [
        word,
        { ...word, x: 400.5 },
        ...visualLine(['הוא', 'חלבון', 'שמזרז', 'תגובות'], 100).map((p) => ({
          ...p,
          x: p.x - 110,
        })),
      ],
    ]).blocks;

    expect(block?.text).toBe('אנזים הוא חלבון שמזרז תגובות');
    expect(block?.boldRanges).toEqual([[0, 5]]);
  });

  it('splits a line with a wide gap into table cells, right cell first', () => {
    const [block] = pdfToBlocks([
      [item(reverse('ריבוזום'), 450, 100), item(reverse('אברון שמייצר חלבונים'), 100, 100)],
    ]).blocks;

    expect(block).toMatchObject({
      kind: 'tableRow',
      cells: ['ריבוזום', 'אברון שמייצר חלבונים'],
    });
  });

  it('drops page numbers and running headers, and lists pages without text', () => {
    const page = (n: number) => [
      item(reverse('ביולוגיה - מבוא שנה'), 300, 30),
      ...visualLine(['תא', 'הוא', 'יחידת', 'החיים', `${n}`], 100),
      item(String(n), 290, 800),
    ];

    const result = pdfToBlocks([page(1), page(2), [], page(4)]);

    expect(result.blocks.every((b) => !b.text.includes('ביולוגיה'))).toBe(true);
    expect(result.blocks.map((b) => b.text)).not.toContain('1');
    expect(result.emptyPages).toEqual([3]);
  });

  it('reads an English PDF left to right', () => {
    const blocks = texts([
      [
        item('Mitosis', 50, 100),
        item('is', 100, 100),
        item('cell', 118, 100),
        item('division', 150, 100),
      ],
    ]);

    expect(blocks).toEqual([['paragraph', 'Mitosis is cell division']]);
  });
});
