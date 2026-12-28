import { describe, expect, it } from 'vitest';
import { keepDashWithNext, minExamDate } from './format';

describe('minExamDate', () => {
  it('offers today, or a current date that has passed', () => {
    expect(minExamDate(undefined, '2026-12-25')).toBe('2026-12-25');
    expect(minExamDate('2027-01-05', '2026-12-25')).toBe('2026-12-25');
    expect(minExamDate('2026-12-20', '2026-12-25')).toBe('2026-12-20');
  });
});

describe('keepDashWithNext', () => {
  it('binds a spaced dash to the word after it', () => {
    expect(keepDashWithNext('חדו״א 1 – גבולות ונגזרות')).toBe('חדו״א 1 –\u00a0גבולות ונגזרות');
    expect(keepDashWithNext('א — ב')).toBe('א —\u00a0ב');
  });

  it('leaves hyphens and unspaced dashes alone', () => {
    expect(keepDashWithNext('כש-x→0')).toBe('כש-x→0');
    expect(keepDashWithNext('1–2')).toBe('1–2');
  });
});
