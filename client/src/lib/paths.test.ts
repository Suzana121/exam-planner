import { describe, expect, it } from 'vitest';
import { classroomsPath, examsListPath, newExamPath } from './paths';

describe('learner paths', () => {
  it('adds ?learner= only for someone other than the active profile', () => {
    expect(examsListPath('me', 'me')).toBe('/');
    expect(examsListPath('kid', 'me')).toBe('/?learner=kid');
    expect(newExamPath('me', 'me')).toBe('/exams/new');
    expect(newExamPath('kid', 'me')).toBe('/exams/new?learner=kid');
  });

  it('keeps a join code on the classrooms screen, and drops an empty one', () => {
    expect(classroomsPath()).toBe('/classrooms');
    expect(classroomsPath({ code: '' })).toBe('/classrooms');
    expect(classroomsPath({ code: 'K7M2QX' })).toBe('/classrooms?code=K7M2QX');
    expect(classroomsPath({ learnerId: 'kid', activeUserId: 'me', code: 'K7M2QX' })).toBe(
      '/classrooms?learner=kid&code=K7M2QX',
    );
  });
});
