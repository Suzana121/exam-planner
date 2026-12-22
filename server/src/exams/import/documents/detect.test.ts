import { describe, expect, it } from 'vitest';
import { MAX_IMPORT_ROWS } from '../plan.js';
import { numberBlocks, type Block, type BlockDraft } from './blocks.js';
import { detectCards, isTerm, splitAtSeparator, type Rule } from './detect.js';

const p = (text: string, extra: Partial<BlockDraft> = {}): BlockDraft => ({
  kind: 'paragraph',
  text,
  ...extra,
});
const h = (text: string, level = 1): BlockDraft => ({ kind: 'heading', text, level });
const row = (...cells: string[]): BlockDraft => ({
  kind: 'tableRow',
  text: cells.join(' | '),
  cells,
});
/** A paragraph whose first `boldWord` characters are bold. */
const bold = (term: string, rest: string): BlockDraft => ({
  kind: 'paragraph',
  text: `${term}${rest}`,
  boldRanges: [[0, term.length]],
});

function detect(drafts: BlockDraft[], existing: { front: string; back: string }[] = []) {
  return detectCards(numberBlocks(drafts), existing);
}
const cardsOf = (drafts: BlockDraft[]) =>
  detect(drafts).suggestions.map(({ front, back, rule }) => [front, back, rule]);
const one = (text: string) => cardsOf([p(text)]);

describe('separator lines', () => {
  it.each([
    [
      'פוטוסינתזה: תהליך שבו צמחים הופכים אור לאנרגיה',
      'פוטוסינתזה',
      'תהליך שבו צמחים הופכים אור לאנרגיה',
    ],
    ['אנזים – חלבון שמזרז תגובה', 'אנזים', 'חלבון שמזרז תגובה'],
    ['אנזים - חלבון שמזרז תגובה', 'אנזים', 'חלבון שמזרז תגובה'],
    ['אנזים—חלבון שמזרז תגובה', 'אנזים', 'חלבון שמזרז תגובה'],
    ['כלב = dog', 'כלב', 'dog'],
    [
      'Osmosis: the movement of water through a membrane',
      'Osmosis',
      'the movement of water through a membrane',
    ],
  ])('%s', (text, front, back) => {
    expect(one(text)).toEqual([[front, back, 'separator']]);
  });

  it('splits at the first separator only', () => {
    expect(one('דו-חיים – בעלי חיים שחיים במים: וגם ביבשה')).toEqual([
      ['דו-חיים', 'בעלי חיים שחיים במים: וגם ביבשה', 'separator'],
    ]);
  });

  it('reads "X – כלומר …" as a definition and drops the "כלומר"', () => {
    expect(one('הומאוסטזיס – כלומר, שמירה על סביבה פנימית יציבה')).toEqual([
      ['הומאוסטזיס', 'שמירה על סביבה פנימית יציבה', 'definition'],
    ]);
  });

  it.each([
    [
      'a long sentence before the colon',
      'בשיעור הקודם דיברנו על הרבה דברים מעניינים מאוד: תאים ורקמות',
    ],
    ['a label', 'הערה: המבחן יתקיים באולם 3'],
    ['an example label', 'לדוגמה: כלב, חתול ותוכי'],
    ['a question', 'מהי פוטוסינתזה? תהליך שבו צמחים מייצרים סוכר'],
    ['a time', 'השיעור מתחיל ב-10:30 בבוקר'],
    ['a URL', 'https://example.com – אתר הקורס'],
    ['a pronoun', 'זה: משהו אחר'],
  ])('ignores %s', (_name, text) => {
    expect(one(text)).toEqual([]);
  });

  it('finds the earliest separator', () => {
    expect(splitAtSeparator('מים – נוזל: שקוף')).toEqual({ front: 'מים', back: 'נוזל: שקוף' });
    expect(splitAtSeparator('בלי מפריד')).toBeNull();
  });
});

describe('bold terms', () => {
  it('takes a leading bold term and the rest of the paragraph', () => {
    expect(cardsOf([bold('מיטוכונדריה', ' – תחנת הכוח של התא')])).toEqual([
      ['מיטוכונדריה', 'תחנת הכוח של התא', 'boldTerm'],
    ]);
    expect(cardsOf([bold('גרעין', ' הוא המקום שבו נמצא החומר התורשתי')])).toEqual([
      ['גרעין', 'המקום שבו נמצא החומר התורשתי', 'boldTerm'],
    ]);
    expect(cardsOf([bold('Ribosome', ': makes proteins')])).toEqual([
      ['Ribosome', 'makes proteins', 'boldTerm'],
    ]);
  });

  it('ignores bold in the middle, bold paragraphs and long bold openings', () => {
    expect(cardsOf([p('התא הוא חשוב', { boldRanges: [[3, 6]] })])).toEqual([]);
    expect(cardsOf([p('כל הפסקה מודגשת', { boldRanges: [[0, 16]] })])).toEqual([]);
    expect(cardsOf([bold('זה משפט מודגש ארוך מאוד שאינו מושג בכלל', ' ואז עוד')])).toEqual([]);
  });
});

describe('definition sentences', () => {
  it.each<[string, string, string]>([
    ['תא הוא יחידת החיים הקטנה ביותר.', 'תא', 'יחידת החיים הקטנה ביותר'],
    ['אוסמוזה מוגדרת כמעבר מים דרך קרום חדיר למחצה.', 'אוסמוזה', 'מעבר מים דרך קרום חדיר למחצה'],
    ['אנרגיה קינטית מוגדרת בתור אנרגיה של תנועה.', 'אנרגיה קינטית', 'אנרגיה של תנועה'],
    ['המונח ביומסה מתאר את כמות החומר החי באזור.', 'ביומסה', 'כמות החומר החי באזור'],
    ['המונח "אקלים" מתייחס לתנאי מזג האוויר לאורך זמן.', 'אקלים', 'תנאי מזג האוויר לאורך זמן'],
    ['דמוקרטיה פירושה שלטון העם.', 'דמוקרטיה', 'שלטון העם'],
    [
      'התהליך שבו צמחים הופכים אור לאנרגיה נקרא פוטוסינתזה.',
      'פוטוסינתזה',
      'התהליך שבו צמחים הופכים אור לאנרגיה',
    ],
    [
      'Photosynthesis is the process by which plants make sugar.',
      'Photosynthesis',
      'the process by which plants make sugar',
    ],
    [
      'A catalyst is a substance that speeds up a reaction.',
      'catalyst',
      'a substance that speeds up a reaction',
    ],
    ['Entropy refers to the disorder of a system.', 'Entropy', 'the disorder of a system'],
  ])('%s', (text, front, back) => {
    expect(one(text)).toEqual([[front, back, 'definition']]);
  });

  it('finds a definition in any sentence of a paragraph', () => {
    expect(one('נתחיל בבסיס. תא הוא יחידת החיים הקטנה ביותר. ממשיכים הלאה.')).toEqual([
      ['תא', 'יחידת החיים הקטנה ביותר', 'definition'],
    ]);
  });

  it.each([
    ['a pronoun as the term', 'הוא היה מדען חשוב מאוד בתקופתו.'],
    ['"זה הוא"', 'זה הוא הדבר החשוב ביותר.'],
    ['a description, not a definition', 'המבחן הוא לא קשה במיוחד השנה.'],
    ['too short a definition', 'דני הוא נחמד.'],
    ['a long subject', 'הספר שקראנו בשיעור הקודם הוא ספר מעניין מאוד.'],
    ['a question', 'האם תא הוא יחידת החיים הקטנה ביותר?'],
    ['an English pronoun', 'It is a very important idea in biology.'],
    ['an English description', 'The exam is hard.'],
    ['a clause before the copula', 'בשנת 1948, המדינה היא צעירה מאוד ועדיין לומדת.'],
  ])('ignores %s', (_name, text) => {
    expect(one(text)).toEqual([]);
  });
});

describe('tables', () => {
  it('reads two-column rows, skipping the header and a numbering column', () => {
    expect(
      cardsOf([
        row('מושג', 'הגדרה'),
        row('ריבוזום', 'אברון שמייצר חלבונים'),
        row('2', 'ליזוזום', 'אברון שמפרק חומרים'),
      ]),
    ).toEqual([
      ['ריבוזום', 'אברון שמייצר חלבונים', 'table'],
      ['ליזוזום', 'אברון שמפרק חומרים', 'table'],
    ]);
    expect(cardsOf([row('Term', 'Definition'), row('Cell', 'The unit of life')])).toEqual([
      ['Cell', 'The unit of life', 'table'],
    ]);
  });

  it('ignores rows with more columns or an empty side', () => {
    expect(cardsOf([row('שם', 'כיתה', 'ציון'), row('ריבוזום', '')])).toEqual([]);
  });
});

describe('glossary sections', () => {
  it('reads entries under a glossary heading with looser term limits, until the next heading', () => {
    const result = cardsOf([
      h('מילון מונחים'),
      p('חומצה דאוקסיריבונוקלאית או בקיצור די אן איי: החומר התורשתי'),
      p('גן – קטע של DNA'),
      h('פרק 2'),
      p('מילים רבות מאוד שמגיעות לפני נקודתיים כאן: וזה לא מושג'),
    ]);

    expect(result).toEqual([
      ['חומצה דאוקסיריבונוקלאית או בקיצור די אן איי', 'החומר התורשתי', 'glossary'],
      ['גן', 'קטע של DNA', 'glossary'],
    ]);
  });

  it('takes sub-headings followed by a paragraph as entries', () => {
    expect(
      cardsOf([
        h('Glossary', 1),
        h('Allele', 2),
        p('One of two or more versions of a gene.'),
        h('Next chapter', 1),
        p('Some text here that is long.'),
      ]).filter((card) => card[2] === 'glossary'),
    ).toEqual([['Allele', 'One of two or more versions of a gene.', 'glossary']]);
  });

  it('keeps going through bold terms set at the glossary heading level (as PDFs do)', () => {
    expect(
      cardsOf([
        h('מילון מונחים', 2),
        h('אנזים', 2),
        p('חלבון שמזרז תגובה כימית בתא.'),
        h('ריבוזום', 2),
        p('האברון שבו נבנים חלבונים.'),
        h('פרק 3', 2),
        p('בפרק הזה נלמד על התא ועל חלקיו השונים.'),
      ]).filter((card) => card[2] === 'glossary'),
    ).toEqual([
      ['אנזים', 'חלבון שמזרז תגובה כימית בתא.', 'glossary'],
      ['ריבוזום', 'האברון שבו נבנים חלבונים.', 'glossary'],
    ]);
  });
});

describe('headings with a short paragraph', () => {
  it('offers them with low confidence', () => {
    const { suggestions } = detect([h('מיטוזה', 2), p('חלוקת תא שבה נוצרים שני תאים זהים.')]);

    expect(suggestions).toMatchObject([
      {
        front: 'מיטוזה',
        back: 'חלוקת תא שבה נוצרים שני תאים זהים.',
        rule: 'heading',
        confidence: 'low',
      },
    ]);
  });

  it('skips structural headings, long paragraphs, and paragraphs that gave a card', () => {
    expect(cardsOf([h('פרק 1: מבוא'), p('בפרק הזה נלמד על תאים ורקמות.')])).toEqual([]);
    expect(cardsOf([h('סיכום'), p('למדנו הרבה דברים חשובים.')])).toEqual([]);
    expect(cardsOf([h('יחידה 3 – אקולוגיה'), p('ביחידה הזאת נלמד על מערכות.')])).toEqual([]);
    expect(cardsOf([h('תאים'), p(`${'מילה '.repeat(45)}.`)])).toEqual([]);
    expect(cardsOf([h('תאים'), p('תא הוא יחידת החיים הקטנה ביותר.')]).map((c) => c[2])).toEqual([
      'definition',
    ]);
  });
});

describe('detectCards', () => {
  it('keeps document order, gives ids, points at the block and page', () => {
    const { suggestions } = detect([
      p('א: אחת שתיים', { page: 3 }),
      h('נושא'),
      p('ב – שתיים שלוש', { page: 4 }),
    ]);

    expect(suggestions.map((s) => [s.id, s.blockId, s.page])).toEqual([
      ['s1', 'b1', 3],
      ['s2', 'b3', 4],
    ]);
  });

  it('suggests each term once and skips cards the exam already has', () => {
    const result = detect(
      [p('תא: יחידת החיים'), p('תא – משהו אחר'), p('גן: קטע של DNA'), p('אנזים: חלבון מזרז')],
      [{ front: 'גן', back: 'קטע של DNA' }],
    );

    expect(result.suggestions.map((s) => s.front)).toEqual(['תא', 'אנזים']);
    expect(result.alreadyInExam).toBe(1);
  });

  it('shortens a definition that does not fit on a card', () => {
    const [card] = detect([
      p(`תא: ${'יחידה קטנה מאוד '.repeat(20)}. ועוד ${'משפט ארוך '.repeat(60)}`),
    ]).suggestions;

    expect(card!.back.length).toBeLessThanOrEqual(500);
  });

  it('stops at the import limit and says so', () => {
    const many = Array.from({ length: MAX_IMPORT_ROWS + 5 }, (_, i) => p(`מושג${i}: הגדרה ${i}`));

    const result = detect(many);

    expect(result.suggestions).toHaveLength(MAX_IMPORT_ROWS);
    expect(result.cut).toBe(true);
  });

  it('gives every suggestion one of the known rules', () => {
    const rules: Rule[] = ['table', 'glossary', 'boldTerm', 'separator', 'definition', 'heading'];
    const blocks: Block[] = numberBlocks([row('תא', 'יחידת החיים'), p('גן: קטע של DNA')]);
    for (const s of detectCards(blocks, []).suggestions) expect(rules).toContain(s.rule);
  });
});

describe('isTerm', () => {
  it('accepts short terms and math facts, refuses the rest', () => {
    expect(isTerm('פוטוסינתזה')).toBe(true);
    expect(isTerm('7 × 8')).toBe(true);
    expect(isTerm('')).toBe(false);
    expect(isTerm('אחת שתיים שלוש ארבע חמש שש שבע')).toBe(false);
    expect(isTerm('מה?')).toBe(false);
    expect(isTerm('123')).toBe(false);
  });
});
