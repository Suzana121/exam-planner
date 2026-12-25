import { describe, expect, it } from 'vitest';
import { minExamDate } from './format';

describe('minExamDate', () => {
  it('offers today, or a current date that has passed', () => {
    expect(minExamDate(undefined, '2026-12-25')).toBe('2026-12-25');
    expect(minExamDate('2027-01-05', '2026-12-25')).toBe('2026-12-25');
    expect(minExamDate('2026-12-20', '2026-12-25')).toBe('2026-12-20');
  });
});
