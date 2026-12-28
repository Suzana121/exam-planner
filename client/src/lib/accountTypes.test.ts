import { describe, expect, it } from 'vitest';
import { ownListTitle } from './accountTypes';

// The labels are tested with the roles in shell/nav.test.ts.
describe('account types', () => {
  it('titles a teacher’s own list as material, everyone else’s as exams', () => {
    expect(ownListTitle('TEACHER')).toBe('החומרים שלי');
    expect(ownListTitle('STUDENT')).toBe('המבחנים שלי');
    expect(ownListTitle('PUPIL')).toBe('המבחנים שלי');
    expect(ownListTitle('PARENT')).toBe('המבחנים שלי');
  });
});
