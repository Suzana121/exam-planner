import { describe, expect, it } from 'vitest';
import type { LearnerClassroom } from '../api/classrooms';
import { classroomTitle, codeFromLink, withJoined } from './classrooms';

const enrolled = (id: string): LearnerClassroom => ({
  id,
  schoolName: 'מכללת ספיר',
  subject: 'חדו"א 1',
  group: null,
  teacherName: 'רונית',
  joinedAt: '2026-12-01T10:00:00.000Z',
});

describe('classroomTitle', () => {
  it('is the subject, then the group when there is one', () => {
    expect(classroomTitle({ subject: 'חדו"א 1', group: 'קבוצה א' })).toBe('חדו"א 1 · קבוצה א');
    expect(classroomTitle({ subject: 'היסטוריה', group: null })).toBe('היסטוריה');
  });
});

describe('withJoined', () => {
  it('puts a new classroom first, and keeps the list as is when already in it', () => {
    const list = [enrolled('a'), enrolled('b')];
    expect(withJoined(list, enrolled('c')).map((c) => c.id)).toEqual(['c', 'a', 'b']);
    expect(withJoined(list, enrolled('b'))).toBe(list);
  });
});

describe('codeFromLink', () => {
  it('trims the code from a link and cuts it to the field', () => {
    expect(codeFromLink(' K7M2QX ')).toBe('K7M2QX');
    expect(codeFromLink('K7M2QXXXXXXXXX')).toBe('K7M2QXXXX');
    expect(codeFromLink(null)).toBe('');
  });
});
