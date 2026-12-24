import { describe, expect, it } from 'vitest';
import type { Profile, Session } from '../api/auth';
import type { ExamListItem } from '../api/exams';
import { focusExamOf, mainLinks, roleOf, tabLinks, upcomingExams } from './nav';

const guardian: Profile = { id: 'g', displayName: 'דנה', isChild: false };
const child: Profile = { id: 'c', displayName: 'נועה', isChild: true };

const exam = (id: string, daysLeft: number, cardCount: number): ExamListItem => ({
  id,
  ownerId: 'g',
  title: id,
  examDate: '2027-01-05',
  dailyMinutes: 15,
  daysLeft,
  cardCount,
  readiness: 0,
  answeredToday: 0,
});

describe('roleOf', () => {
  it('reads the role from the profiles', () => {
    const family: Session = { user: guardian, profiles: [guardian, child] };
    expect(roleOf(family)).toBe('guardian');
    expect(roleOf({ ...family, user: child })).toBe('child');
    expect(roleOf({ user: guardian, profiles: [guardian] })).toBe('learner');
  });
});

describe('focusExamOf', () => {
  it('skips past exams and prefers the nearest one with cards', () => {
    const exams = [
      exam('past', -3, 5),
      exam('empty', 2, 0),
      exam('math', 9, 4),
      exam('far', 40, 8),
    ];
    expect(upcomingExams(exams).map((e) => e.id)).toEqual(['empty', 'math', 'far']);
    expect(focusExamOf(exams)?.id).toBe('math');
  });

  it('falls back to the nearest exam ahead, or none', () => {
    expect(focusExamOf([exam('empty', 2, 0)])?.id).toBe('empty');
    expect(focusExamOf([exam('past', -1, 3)])).toBeNull();
  });
});

describe('links', () => {
  const math = exam('math', 9, 4);

  it('links progress only for an exam with cards', () => {
    expect(mainLinks('learner', math).map((l) => l.label)).toEqual(['היום', 'ההתקדמות']);
    expect(mainLinks('learner', exam('empty', 2, 0)).map((l) => l.label)).toEqual(['היום']);
    expect(mainLinks('guardian', null).map((l) => l.label)).toEqual(['היום', 'הילדים']);
  });

  it('keeps the tab bar to three links, the account button being the fourth', () => {
    expect(tabLinks('learner', math).map((l) => l.icon)).toEqual(['today', 'progress', 'add']);
    expect(tabLinks('guardian', math).map((l) => l.icon)).toEqual(['today', 'children', 'add']);
    expect(tabLinks('child', null).map((l) => l.icon)).toEqual(['today', 'add']);
  });
});
