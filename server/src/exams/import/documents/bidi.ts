/**
 * Hebrew in PDFs: a PDF stores glyphs in drawing order, and many producers draw right-to-left
 * text left to right, so the text comes out reversed ("הזתניסוטופ"). These helpers tell which way
 * a document's text runs and turn a line read left to right (visual order) into the order it was
 * typed (logical order). Pure.
 */

const HEBREW_LETTER = /[\u05D0-\u05EA\uFB1D-\uFB4F]/;
const LATIN_OR_DIGIT = /[\p{Script=Latin}0-9]/u;
const LATIN = /\p{Script=Latin}/u;
const FINAL_FORMS = 'ךםןףץ';
/** The forms used everywhere but at the end of a word. */
const NON_FINAL_FORMS = 'כמנפצ';

/**
 * Frequent words whose reversed spelling is not itself a common word. (את/תא and לא/אל are both
 * words, and palindromes like היה say nothing, so they are left out.)
 */
const COMMON_WORDS = new Set([
  'של',
  'על',
  'הוא',
  'היא',
  'הם',
  'הן',
  'זה',
  'זו',
  'זאת',
  'עם',
  'כי',
  'גם',
  'אם',
  'או',
  'בין',
  'כל',
  'אין',
  'מה',
  'כמו',
  'אשר',
  'לפי',
  'הזאת',
  'אחד',
  'אחת',
  'כך',
  'היו',
  'עוד',
  'אבל',
  'לכן',
  'שהוא',
  'שהיא',
  'כאשר',
  'יותר',
  'להיות',
  'אותו',
  'אותה',
  'כדי',
  'בו',
  'בה',
  'לו',
  'לה',
]);

const reverseString = (s: string) => [...s].reverse().join('');

/**
 * Evidence that Hebrew text is in logical order (positive) or reversed (negative): final letter
 * forms belong at the end of a word, and common words are spelled forward.
 */
export function hebrewOrderScore(text: string): number {
  let score = 0;
  for (const word of text.match(/[\u05D0-\u05EA]{2,}/g) ?? []) {
    const first = word[0]!;
    const last = word.at(-1)!;
    if (FINAL_FORMS.includes(last)) score += 1;
    if (FINAL_FORMS.includes(first)) score -= 1;
    if (NON_FINAL_FORMS.includes(last)) score -= 1;
    if (COMMON_WORDS.has(word)) score += 2;
    else if (COMMON_WORDS.has(reverseString(word))) score -= 2;
  }
  return score;
}

/** True when the evidence clearly says the Hebrew is reversed; too little evidence keeps it. */
export function looksReversed(score: number): boolean {
  return score <= -2;
}

export type Direction = 'rtl' | 'ltr';

/** A line is right to left when it has at least as many Hebrew letters as Latin ones. */
export function directionOf(text: string, fallback: Direction = 'rtl'): Direction {
  let hebrew = 0;
  let latin = 0;
  for (const ch of text) {
    if (HEBREW_LETTER.test(ch)) hebrew++;
    else if (LATIN.test(ch)) latin++;
  }
  if (hebrew === 0 && latin === 0) return fallback;
  return hebrew >= latin ? 'rtl' : 'ltr';
}

const MIRRORED: Record<string, string> = {
  '(': ')',
  ')': '(',
  '[': ']',
  ']': '[',
  '{': '}',
  '}': '{',
  '<': '>',
  '>': '<',
  '«': '»',
  '»': '«',
};

/** Characters that may sit inside a run of the other direction, between two of its letters. */
const INNER = /[\s.,:;\-/%'’+=_&#@־]/;

interface Char {
  ch: string;
}

/**
 * Splits a line into runs: `strong` runs start and end with a `strong` character and may hold
 * INNER characters between; everything else is the other kind.
 */
function runs<T extends Char>(chars: T[], strong: RegExp): { strong: boolean; chars: T[] }[] {
  const result: { strong: boolean; chars: T[] }[] = [];
  let i = 0;
  while (i < chars.length) {
    if (strong.test(chars[i]!.ch)) {
      // Extend to the last strong character reachable through INNER ones.
      let end = i;
      let j = i + 1;
      while (j < chars.length && (strong.test(chars[j]!.ch) || INNER.test(chars[j]!.ch))) {
        if (strong.test(chars[j]!.ch)) end = j;
        j++;
      }
      result.push({ strong: true, chars: chars.slice(i, end + 1) });
      i = end + 1;
    } else {
      const last = result.at(-1);
      if (last && !last.strong) last.chars.push(chars[i]!);
      else result.push({ strong: false, chars: [chars[i]!] });
      i++;
    }
  }
  return result;
}

function reversed<T extends Char>(chars: T[]): T[] {
  return chars.reverse().map((c) => (MIRRORED[c.ch] ? { ...c, ch: MIRRORED[c.ch]! } : c));
}

/**
 * Turns a line read left to right into typed order. In a right-to-left line everything is
 * reversed except runs of Latin letters and digits, which keep their order ("H2O", "1948");
 * in a left-to-right line only the Hebrew runs are reversed. The same call also turns typed
 * order into left-to-right order (the conversion is its own inverse), which is how a PDF's
 * already-logical text pieces are placed on a line.
 *
 * Simplified Unicode bidi: one level of embedding, which is what lecture notes contain.
 */
export function reorder<T extends Char>(chars: T[], direction: Direction): T[] {
  if (direction === 'rtl') {
    return runs(chars, LATIN_OR_DIGIT)
      .reverse()
      .flatMap((run) => (run.strong ? run.chars : reversed(run.chars)));
  }
  return runs(chars, HEBREW_LETTER).flatMap((run) =>
    run.strong ? reversed(run.chars) : run.chars,
  );
}

/** `reorder` for plain strings. */
export function reorderText(text: string, direction: Direction): string {
  return reorder(
    [...text].map((ch) => ({ ch })),
    direction,
  )
    .map((c) => c.ch)
    .join('');
}
