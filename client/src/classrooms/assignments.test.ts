import { describe, expect, it } from 'vitest';
import type { TeacherAssignment } from '../api/classrooms';
import type { ExamListItem } from '../api/exams';
import {
  isOwnMaterialWithCards,
  shareableExams,
  sortAssignments,
  sourcePrefix,
  withAssignment,
} from './assignments';

const exam = (id: string, over: Partial<ExamListItem> = {}): ExamListItem => ({
  id,
  ownerId: 'teacher',
  title: id,
  examDate: '2027-02-01',
  dailyMinutes: 15,
  daysLeft: 30,
  from: null,
  cardCount: 12,
  readiness: 0,
  answeredToday: 0,
  ...over,
});

const assignment = (id: string, over: Partial<TeacherAssignment> = {}): TeacherAssignment => ({
  id,
  title: id,
  examDate: '2027-02-01',
  dailyMinutes: 15,
  cardCount: 12,
  createdAt: '2026-12-20T10:00:00.000Z',
  sourceExamId: null,
  daysLeft: 30,
  ...over,
});

describe('shareableExams', () => {
  it('keeps own material with cards that has not passed', () => {
    const exams = [
      exam('ok'),
      exam('today', { daysLeft: 0 }),
      exam('empty', { cardCount: 0 }),
      exam('past', { daysLeft: -1 }),
      exam('copy', { from: { teacherName: 'רונית', assigned: true } }),
      exam('detached', { from: { teacherName: 'רונית', assigned: false } }),
    ];
    expect(shareableExams(exams, []).map((e) => e.id)).toEqual(['ok', 'today']);
    expect(exams.filter(isOwnMaterialWithCards).map((e) => e.id)).toEqual(['ok', 'today', 'past']);
  });

  it('leaves out what is already shared with the classroom', () => {
    const exams = [exam('a'), exam('b')];
    expect(
      shareableExams(exams, [assignment('x', { sourceExamId: 'a' })]).map((e) => e.id),
    ).toEqual(['b']);
  });
});

describe('sortAssignments and withAssignment', () => {
  it('puts the latest exam date first, then the newest share', () => {
    const list = [
      assignment('early', { examDate: '2027-01-10' }),
      assignment('late-old', { examDate: '2027-03-01', createdAt: '2026-12-01T00:00:00.000Z' }),
      assignment('late-new', { examDate: '2027-03-01', createdAt: '2026-12-02T00:00:00.000Z' }),
    ];
    expect(sortAssignments(list).map((a) => a.id)).toEqual(['late-new', 'late-old', 'early']);
  });

  it('adds a new share in its place and replaces a saved one', () => {
    const list = [
      assignment('a', { examDate: '2027-03-01' }),
      assignment('b', { examDate: '2027-01-01' }),
    ];
    expect(
      withAssignment(list, assignment('c', { examDate: '2027-02-01' })).map((a) => a.id),
    ).toEqual(['a', 'c', 'b']);
    const moved = withAssignment(list, assignment('b', { examDate: '2027-04-01', title: 'חדש' }));
    expect(moved.map((a) => a.id)).toEqual(['b', 'a']);
    expect(moved[0]!.title).toBe('חדש');
  });
});

describe('sourcePrefix', () => {
  it('names the classroom while shared, the material once detached', () => {
    expect(sourcePrefix({ teacherName: 'רונית', assigned: true })).toBe('מהכיתה של');
    expect(sourcePrefix({ teacherName: 'רונית', assigned: false })).toBe('מהחומר של');
  });
});
