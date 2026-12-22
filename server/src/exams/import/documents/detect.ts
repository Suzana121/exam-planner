import type { CardText } from '../../repository.js';
import { CARD_TEXT_MAX } from '../../schemas.js';
import { cardKey, MAX_IMPORT_ROWS } from '../plan.js';
import { BACK_HEADERS, FRONT_HEADERS } from '../spreadsheet.js';
import type { Block } from './blocks.js';

/**
 * Finds term/definition pairs in a document's blocks with fixed rules, no model. Each rule is
 * conservative: a missed card can be marked by hand in the text, but junk suggestions make the
 * whole list untrustworthy. Pure.
 */

/** Why a card was suggested. The client explains each in words. */
export type Rule =
  | 'table' // a two-column table row
  | 'glossary' // an entry under a "מילון מונחים" / "Glossary" heading
  | 'boldTerm' // a paragraph that starts with a bold term
  | 'separator' // "מושג: הגדרה", "מושג – הגדרה"
  | 'definition' // "X הוא …", "X מוגדר כ…", "X is …"
  | 'heading'; // a short heading and the paragraph under it (low confidence)

export interface Suggestion {
  id: string;
  front: string;
  back: string;
  rule: Rule;
  /** Low ones are offered unchecked. */
  confidence: 'high' | 'low';
  blockId: string;
  page?: number;
}

export interface Detection {
  suggestions: Suggestion[];
  /** Pairs left out because the exam already has exactly that card. */
  alreadyInExam: number;
  /** More than MAX_IMPORT_ROWS were found; the rest were left out. */
  cut: boolean;
}

interface Pair {
  front: string;
  back: string;
  rule: Rule;
}

interface TermLimits {
  words: number;
  chars: number;
}

const TERM: TermLimits = { words: 6, chars: 60 };
const DEFINITION_TERM: TermLimits = { words: 4, chars: 50 };
const LENIENT_TERM: TermLimits = { words: 10, chars: 80 };

/**
 * Words that are never a term on their own or as a term's first word: pronouns, question words,
 * connectives, and labels that worksheets put before a colon.
 */
const STOP_WORDS = new Set(
  [
    // Hebrew pronouns, connectives and question words
    'זה',
    'זו',
    'זאת',
    'הוא',
    'היא',
    'הם',
    'הן',
    'אני',
    'אנחנו',
    'אתה',
    'את',
    'אתם',
    'אתן',
    'הדבר',
    'כך',
    'לכן',
    'אבל',
    'גם',
    'כי',
    'אם',
    'כאשר',
    'כש',
    'יש',
    'אין',
    'שם',
    'פה',
    'כאן',
    'מה',
    'מי',
    'למה',
    'מדוע',
    'איך',
    'כיצד',
    'מתי',
    'איפה',
    'היכן',
    'האם',
    'כל',
    'רק',
    'עוד',
    'אז',
    'ואז',
    'וגם',
    'אולם',
    'אך',
    'בנוסף',
    'כלומר',
    'לדעתי',
    'לפיכך',
    'מכאן',
    'ולכן',
    // Hebrew labels
    'הערה',
    'הערות',
    'דוגמה',
    'דוגמא',
    'דוגמאות',
    'לדוגמה',
    'לדוגמא',
    'למשל',
    'שאלה',
    'שאלות',
    'תשובה',
    'תשובות',
    'תרגיל',
    'תרגילים',
    'מקור',
    'מקורות',
    'תאריך',
    'שעה',
    'זמן',
    'מקום',
    'כתובת',
    'טלפון',
    'שם',
    'כיתה',
    'עמוד',
    'פרק',
    'נושא',
    'סיכום',
    'מבוא',
    'הקדמה',
    'חשוב',
    'טיפ',
    'רמז',
    'הוראות',
    'משימה',
    'מטלה',
    'ציון',
    'בהצלחה',
    'תזכורת',
    'שימו',
    'הסבר',
    'מרצה',
    'קורס',
    'סמסטר',
    'שיעור',
    'הרצאה',
    'ניקוד',
    'נקודות',
    // English
    'it',
    'this',
    'that',
    'these',
    'those',
    'there',
    'he',
    'she',
    'they',
    'we',
    'you',
    'i',
    'here',
    'what',
    'which',
    'who',
    'why',
    'how',
    'when',
    'where',
    'also',
    'however',
    'so',
    'therefore',
    'thus',
    'but',
    'and',
    'or',
    'if',
    'note',
    'notes',
    'example',
    'examples',
    'e.g',
    'question',
    'answer',
    'exercise',
    'source',
    'date',
    'name',
    'page',
    'chapter',
    'summary',
    'introduction',
    'tip',
    'hint',
    'task',
    'remember',
    'important',
    'lecture',
    'course',
  ].map((w) => w.toLowerCase()),
);

/** Headings that start a glossary section. */
const GLOSSARY_HEADING =
  /^(?:\d+[.)]?\s*)?(?:מילון(?:\s+(?:מונחים|מושגים))?|מונחים(?:\s+\S+)?|מושגים(?:\s+\S+)?|מושגי\s+\S+|רשימת\s+(?:מושגים|מונחים)|הגדרות|glossary|key\s+terms|vocabulary|terms|definitions)\s*:?$/i;

/** Headings that are a document's structure, not a term. */
const STRUCTURE_HEADING =
  /^(?:\d+(?:\.\d+)*[.)]?\s*)?(?:פרק|שיעור|הרצאה|יחידה|חלק|נושא|סיכום|מבוא|הקדמה|תוכן|תוכן עניינים|ביבליוגרפיה|מקורות|נספח|תרגיל|שאלות|דף עבודה|chapter|lecture|unit|part|lesson|summary|introduction|contents|references|appendix|exercises?|questions)(?=[\s:.,\d]|$)/i;

const LETTER = /\p{L}/u;
const QUOTES = /^["״“”'‘’׳«»]+|["״“”'‘’׳«»]+$/g;

const wordsOf = (text: string) => text.split(/\s+/).filter(Boolean);
const normalizedFront = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();

/** A term without bullets, numbering, quotes or a trailing colon. */
function cleanTerm(raw: string): string {
  return raw
    .trim()
    .replace(/^(?:\d{1,3}(?:\.\d+)*[.)]|[•●▪◦○■□►✓·*-])\s*/, '')
    .replace(/[\s:;,.–—-]+$/, '')
    .replace(QUOTES, '')
    .trim();
}

/** A definition without a leading separator, a "כלומר", or a copula left over from the term. */
function cleanBack(raw: string): string {
  let back = raw
    .trim()
    .replace(/^(?:[:;,=–—-]|\s)+/, '')
    .replace(/^(?:כלומר|הוא|היא|הם|הן|is|are|means|refers to)[,:]?\s+/i, '')
    .trim();
  if (back.length > CARD_TEXT_MAX) back = shorten(back);
  return back;
}

/** The first sentence, or the text cut at a word, to fit on a card. */
function shorten(text: string): string {
  const first = /^.+?[.!?](?=\s|$)/.exec(text)?.[0];
  if (first && first.length <= CARD_TEXT_MAX) return first;
  const cut = text.slice(0, CARD_TEXT_MAX - 1);
  const space = cut.lastIndexOf(' ');
  return `${space > CARD_TEXT_MAX / 2 ? cut.slice(0, space) : cut}…`;
}

/** Math facts ("7 × 8") are terms even without letters. */
const MATH = /^[\d\s.,]+[×x*+÷/=−-][\d\s.,×x*+÷/=−-]+$/;

export function isTerm(term: string, limits: TermLimits = TERM): boolean {
  if (term === '' || term.length > limits.chars) return false;
  const words = wordsOf(term);
  if (words.length > limits.words) return false;
  if (!LETTER.test(term) && !MATH.test(term)) return false;
  if (/[?!]/.test(term)) return false;
  // A URL or an e-mail address is not a term.
  if (/^(?:https?|www)\b|@/.test(term)) return false;
  const first = words[0]!.toLowerCase().replace(QUOTES, '');
  if (STOP_WORDS.has(first) || STOP_WORDS.has(term.toLowerCase())) return false;
  return true;
}

function isBack(back: string, front: string): boolean {
  return (
    /[\p{L}\d]/u.test(back) && back.length >= 2 && normalizedFront(back) !== normalizedFront(front)
  );
}

function pair(rawFront: string, rawBack: string, rule: Rule, limits: TermLimits): Pair | null {
  const front = cleanTerm(rawFront);
  const back = cleanBack(rawBack);
  if (!isTerm(front, limits) || !isBack(back, front)) return null;
  return { front, back, rule };
}

/** Colon, spaced dash, unspaced en/em dash, or a spaced "=": the earliest one splits. */
const SEPARATORS = [/:(?=\s|[\u05D0-\u05EA])/, /\s[-–—]\s/, /[–—]/, /\s=\s/];

export function splitAtSeparator(text: string): { front: string; back: string } | null {
  let best: RegExpExecArray | null = null;
  for (const separator of SEPARATORS) {
    const match = separator.exec(text);
    if (match && (best === null || match.index < best.index)) best = match;
  }
  if (!best || best.index === 0) return null;
  return { front: text.slice(0, best.index), back: text.slice(best.index + best[0].length) };
}

function separatorPair(text: string, rule: Rule, limits: TermLimits): Pair | null {
  if (text.trim().endsWith('?')) return null;
  const split = splitAtSeparator(text);
  if (!split) return null;
  // "X – כלומר …" is a definition sentence written with a dash.
  const explained = /^\s*כלומר(?=[\s,:]|$)/.test(split.back);
  return pair(
    split.front,
    split.back,
    explained && rule === 'separator' ? 'definition' : rule,
    limits,
  );
}

/** A paragraph opening with a bold stretch that is not the whole paragraph. */
function boldPair(block: Block, rule: Rule, limits: TermLimits): Pair | null {
  const first = block.boldRanges?.[0];
  if (!first) return null;
  const lead = block.text.slice(0, first[0]);
  if (!/^[\s"״“'(•\-–\d.)]*$/.test(lead)) return null;
  const rest = block.text.slice(first[1]);
  if (!/[\p{L}\d]/u.test(rest)) return null;
  return pair(
    block.text.slice(0, first[1]),
    rest.replace(/^\s*(?:מוגדר(?:ת|ים|ות)?\s+כ[-־]?)/, ''),
    rule,
    limits,
  );
}

interface DefinitionPattern {
  pattern: RegExp;
  /** Which groups hold the term and the definition. */
  term: number;
  definition: number;
  /** "X הוא …" also opens many sentences that are not definitions; it needs more care. */
  copula?: boolean;
}

const DEFINITIONS: DefinitionPattern[] = [
  // המונח X מתאר / מתייחס ל… / הוא …
  {
    pattern:
      /^המונח\s+["״“']?(.{1,50}?)["״”']?\s+(?:מתאר|מתארת|מציין|מציינת|מבטא|מבטאת|פירושו|משמעו|הוא|היא|מתייחס(?:ת)?\s+ל[-־]?)\s*(?:את\s+)?(.+)$/,
    term: 1,
    definition: 2,
  },
  // X מוגדר כ… / בתור …
  {
    pattern: /^(.{1,50}?)\s+(?:מוגדר|מוגדרת|מוגדרים|מוגדרות)\s+(?:כ[-־]?\s?|בתור\s+)(.+)$/,
    term: 1,
    definition: 2,
  },
  // X פירושו / משמעותו …
  {
    pattern:
      /^(.{1,50}?)\s+(?:פירושו|פירושה|פירושם|פירושן|משמעו|משמעה|משמעותו|משמעותה|פירוש המילה)[:,]?\s+(?:הוא\s+|היא\s+)?(.+)$/,
    term: 1,
    definition: 2,
  },
  // … נקרא X (the definition comes first)
  {
    pattern:
      /^(.{10,300}?)\s+(?:נקרא|נקראת|נקראים|נקראות|מכונה|מכונים|מכונות)\s+["״“']?([^"״”'.,;:]{1,50}?)["״”']?\s*\.?$/,
    term: 2,
    definition: 1,
  },
  // X – כלומר …
  { pattern: /^(.{1,50}?)\s*[-–—,]\s*כלומר[,:]?\s+(.+)$/, term: 1, definition: 2 },
  // X הוא / היא / הם / הן …
  { pattern: /^(.{1,50}?)\s+(?:הוא|היא|הם|הן)\s+(.+)$/, term: 1, definition: 2, copula: true },
  // English: X refers to / means / is defined as …
  {
    pattern:
      /^((?:an?\s+|the\s+)?[A-Za-z][\w'()-]*(?:\s+[\w'()-]+){0,3}?)\s+(?:refers to|means|denotes|is defined as|are defined as|can be defined as)\s+(.+)$/i,
    term: 1,
    definition: 2,
  },
  // English: X is a / an / the …
  {
    pattern:
      /^((?:an?\s+|the\s+)?[A-Za-z][\w'()-]*(?:\s+[\w'()-]+){0,3}?)\s+(?:is|are)\s+((?:a|an|the|one|any|when|how|where|what|called)\s.+)$/i,
    term: 1,
    definition: 2,
  },
];

/** Words that, right after "X הוא", mean a description rather than a definition. */
const NOT_A_DEFINITION = new Set([
  'לא',
  'גם',
  'כבר',
  'עדיין',
  'רק',
  'מאוד',
  'יותר',
  'פחות',
  'חשוב',
  'חשובה',
  'נכון',
  'נכונה',
  'טוב',
  'טובה',
  'רע',
  'קשה',
  'קל',
  'אמר',
  'אמרה',
  'היה',
  'הייתה',
  'יכול',
  'יכולה',
  'צריך',
  'צריכה',
  'עושה',
  'הולך',
  'הולכת',
  'שלי',
  'שלו',
  'שלה',
  'שלנו',
  'כאן',
  'פה',
  'שם',
  'עכשיו',
  'אותו',
  'אותה',
  'זה',
  'זו',
  'מה',
  'מי',
  'ש',
  'כמו',
]);

/** Leading articles do not count as the term ("The cell is …" → "cell"). */
const stripArticle = (term: string) => term.replace(/^(?:an?|the)\s+/i, '');

function definitionPair(sentence: string): Pair | null {
  if (/\?/.test(sentence) || sentence.length > 600) return null;
  for (const { pattern, term, definition, copula } of DEFINITIONS) {
    const match = pattern.exec(sentence.trim());
    if (!match) continue;
    const front = stripArticle(match[term]!);
    const back = match[definition]!.replace(/\.$/, '');
    if (copula) {
      const firstWord = wordsOf(back)[0] ?? '';
      // "X הוא …" needs a real noun phrase after it, at least three words of it.
      if (wordsOf(back).length < 3 || NOT_A_DEFINITION.has(firstWord)) return null;
      // A term made of two or more sentence-like words with a verb is too risky; keep it short.
      if (wordsOf(front).length > 3) return null;
    }
    // A term with a comma is a clause, not a term ("בשנת 1948, המדינה הוא").
    if (/,/.test(front)) return null;
    const found = pair(front, back, 'definition', DEFINITION_TERM);
    if (found) return found;
    // The first matching pattern decides: a later, looser one must not reinterpret the sentence.
    return null;
  }
  return null;
}

const sentencesOf = (text: string) => text.split(/(?<=[.!?])\s+(?=\S)/);

function tablePair(block: Block): Pair | null {
  const cells = (block.cells ?? []).filter((c) => c !== '' && !/^\d{1,4}[.)]?$/.test(c));
  if (cells.length !== 2) return null;
  const [front, back] = cells as [string, string];
  if (FRONT_HEADERS.has(front.toLowerCase()) || BACK_HEADERS.has(back.toLowerCase())) return null;
  return pair(front, back, 'table', LENIENT_TERM);
}

/** A heading that names a term, followed by a short paragraph about it. */
function headingPair(heading: Block, next: Block | undefined): Pair | null {
  if (!next || next.kind !== 'paragraph') return null;
  if (STRUCTURE_HEADING.test(heading.text) || GLOSSARY_HEADING.test(heading.text)) return null;
  const words = wordsOf(next.text).length;
  if (words < 3 || words > 40) return null;
  return pair(heading.text, next.text, 'heading', TERM);
}

/** One block's pairs, by the strongest rule that applies. */
function pairsOf(block: Block, inGlossary: boolean): Pair[] {
  if (block.kind === 'tableRow') {
    const found = tablePair(block);
    return found ? [found] : [];
  }
  if (block.kind === 'heading') return [];
  if (inGlossary) {
    const found =
      boldPair(block, 'glossary', LENIENT_TERM) ??
      separatorPair(block.text, 'glossary', LENIENT_TERM);
    if (found) return [found];
  }
  const bold = boldPair(block, 'boldTerm', TERM);
  if (bold) return [bold];
  const separated = separatorPair(block.text, 'separator', TERM);
  if (separated) return [separated];
  return sentencesOf(block.text)
    .map(definitionPair)
    .filter((p): p is Pair => p !== null);
}

/**
 * Suggests cards for a document, in document order, without repeating a term or a card the
 * exam already has.
 */
export function detectCards(blocks: Block[], existing: CardText[]): Detection {
  const inExam = new Set(existing.map(cardKey));
  const seenFronts = new Set<string>();
  const suggestions: Suggestion[] = [];
  let alreadyInExam = 0;
  let cut = false;
  /** The level of the open glossary heading, or null outside one. */
  let glossaryLevel: number | null = null;
  /** The level of the glossary's first heading entry: later entries share it. */
  let entryLevel: number | null = null;

  const add = (found: Pair, block: Block) => {
    if (inExam.has(cardKey(found))) {
      alreadyInExam++;
      return;
    }
    const key = normalizedFront(found.front);
    if (seenFronts.has(key)) return;
    if (suggestions.length === MAX_IMPORT_ROWS) {
      cut = true;
      return;
    }
    seenFronts.add(key);
    suggestions.push({
      id: `s${suggestions.length + 1}`,
      ...found,
      confidence: found.rule === 'heading' ? 'low' : 'high',
      blockId: block.id,
      ...(block.page !== undefined && { page: block.page }),
    });
  };

  const used = new Set<string>();
  blocks.forEach((block, index) => {
    if (block.kind === 'heading') {
      const level = block.level ?? 1;
      const next = blocks[index + 1];
      const entry =
        next?.kind === 'paragraph' && !STRUCTURE_HEADING.test(block.text)
          ? pair(block.text, next.text, 'glossary', LENIENT_TERM)
          : null;
      // A bigger heading ends the glossary. So does one of the same level, unless entries are
      // headings of that same level and this one reads as an entry: PDFs set bold terms at
      // the glossary heading's own level.
      if (
        glossaryLevel !== null &&
        (level < glossaryLevel ||
          (level === glossaryLevel && (!entry || (entryLevel ?? level) !== level)))
      ) {
        glossaryLevel = null;
      }
      if (GLOSSARY_HEADING.test(block.text)) {
        glossaryLevel = level;
        entryLevel = null;
        return;
      }
      // Inside a glossary, a sub-heading followed by its paragraph is an entry.
      if (glossaryLevel !== null && next?.kind === 'paragraph') {
        const found = entry;
        if (found) {
          entryLevel ??= level;
          add(found, block);
          used.add(next.id);
        }
      }
      return;
    }
    if (used.has(block.id)) return;
    const found = pairsOf(block, glossaryLevel !== null);
    for (const p of found) add(p, block);
    if (found.length > 0) used.add(block.id);
  });

  // Headings followed by a paragraph that gave nothing else: offered, but unchecked.
  blocks.forEach((block, index) => {
    const next = blocks[index + 1];
    if (block.kind !== 'heading' || !next || used.has(next.id)) return;
    const found = headingPair(block, next);
    if (found) add(found, block);
  });
  suggestions.sort((a, b) => blockOrder(a.blockId) - blockOrder(b.blockId));
  suggestions.forEach((s, i) => (s.id = `s${i + 1}`));

  return { suggestions, alreadyInExam, cut };
}

const blockOrder = (id: string) => Number(id.slice(1));
