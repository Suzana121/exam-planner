import { describe, expect, it } from 'vitest';
import { directionOf, hebrewOrderScore, looksReversed, reorderText } from './bidi.js';

const reverse = (s: string) => [...s].reverse().join('');

describe('hebrewOrderScore', () => {
  it.each([
    'פוטוסינתזה היא תהליך שבו צמחים הופכים אור לאנרגיה',
    'התא הוא יחידת החיים הקטנה ביותר, וכל היצורים בנויים מתאים',
    'מושגים חשובים בקורס שלנו',
  ])('sees typed Hebrew as logical: %s', (text) => {
    expect(looksReversed(hebrewOrderScore(text))).toBe(false);
    expect(looksReversed(hebrewOrderScore(reverse(text)))).toBe(true);
  });

  it('reads final letters at the start of a word as reversal', () => {
    // ם and ך open these words only when the text runs backwards.
    expect(hebrewOrderScore('םיחמצ ךילהת')).toBeLessThan(0);
    expect(hebrewOrderScore('צמחים תהליך')).toBeGreaterThan(0);
  });

  it('counts common words spelled forward or backward', () => {
    expect(hebrewOrderScore('של על הוא')).toBeGreaterThan(0);
    expect(hebrewOrderScore('לש לע אוה')).toBeLessThan(0);
  });

  it('keeps the text as is when there is too little evidence', () => {
    expect(looksReversed(hebrewOrderScore('תא'))).toBe(false);
    expect(looksReversed(hebrewOrderScore('Photosynthesis'))).toBe(false);
  });
});

describe('reorderText', () => {
  it('reverses a Hebrew line read left to right', () => {
    expect(reorderText('הזתניסוטופ', 'rtl')).toBe('פוטוסינתזה');
  });

  it('keeps Latin words and numbers in their own order inside Hebrew', () => {
    // As drawn left to right: "1805-ב" and "H2O".
    expect(reorderText('1805-ב בתכנ (H2O) םימ', 'rtl')).toBe('מים (H2O) נכתב ב-1805');
    expect(reorderText('אתה לש DNA-ה', 'rtl')).toBe('ה-DNA של התא');
  });

  it('keeps a run of English words in order inside a Hebrew line', () => {
    expect(reorderText('the cell אוה את', 'rtl')).toBe('תא הוא the cell');
  });

  it('reverses only the Hebrew inside an English line', () => {
    expect(reorderText('the term םיחמצ means plants', 'ltr')).toBe('the term צמחים means plants');
  });

  it('is its own inverse', () => {
    const line = 'מים (H2O) נכתב ב-1805, the cell';
    expect(reorderText(reorderText(line, 'rtl'), 'rtl')).toBe(line);
  });
});

describe('directionOf', () => {
  it('goes by the majority of letters, with a fallback for none', () => {
    expect(directionOf('תא הוא cell')).toBe('rtl');
    expect(directionOf('The cell (תא) is small')).toBe('ltr');
    expect(directionOf('12 + 3', 'ltr')).toBe('ltr');
  });
});
