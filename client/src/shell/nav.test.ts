import { describe, expect, it } from 'vitest';
import type { AccountType, Profile, Session } from '../api/auth';
import type { ExamListItem } from '../api/exams';
import {
  accountMenu,
  focusExamOf,
  mainLinks,
  ROLE_LABEL,
  roleOf,
  showsChildren,
  showsTeaching,
  tabLinks,
  upcomingExams,
} from './nav';

const adult = (accountType: AccountType): Profile => ({
  id: 'g',
  displayName: 'דנה',
  isChild: false,
  accountType,
});
const child: Profile = { id: 'c', displayName: 'נועה', isChild: true, accountType: 'PUPIL' };
const alone = (accountType: AccountType): Session => ({
  user: adult(accountType),
  profiles: [adult(accountType)],
});
const withChild = (accountType: AccountType): Session => ({
  user: adult(accountType),
  profiles: [adult(accountType), child],
});
const asChild: Session = { user: child, profiles: [adult('PARENT'), child] };

const exam = (id: string, daysLeft: number, cardCount: number): ExamListItem => ({
  id,
  ownerId: 'g',
  title: id,
  examDate: '2027-01-05',
  dailyMinutes: 15,
  daysLeft,
  from: null,
  cardCount,
  readiness: 0,
  answeredToday: 0,
});

describe('roleOf', () => {
  it('reads the account type, and a child profile by its guardian', () => {
    expect(roleOf(alone('TEACHER'))).toBe('TEACHER');
    expect(roleOf(withChild('STUDENT'))).toBe('STUDENT');
    expect(roleOf(asChild)).toBe('child');
  });

  it('labels each role under the name', () => {
    expect(ROLE_LABEL[roleOf(alone('STUDENT'))]).toBe('סטודנט/ית');
    expect(ROLE_LABEL[roleOf(alone('PUPIL'))]).toBe('תלמיד/ה');
    expect(ROLE_LABEL[roleOf(alone('PARENT'))]).toBe('הורה');
    expect(ROLE_LABEL[roleOf(alone('TEACHER'))]).toBe('מורה');
    expect(ROLE_LABEL[roleOf(asChild)]).toBe('ילד/ה');
  });
});

describe('showsChildren', () => {
  it('is for a parent, or any adult who has child profiles', () => {
    expect(showsChildren(alone('PARENT'))).toBe(true);
    expect(showsChildren(withChild('TEACHER'))).toBe(true);
    expect(showsChildren(withChild('STUDENT'))).toBe(true);
    expect(showsChildren(alone('STUDENT'))).toBe(false);
    expect(showsChildren(alone('TEACHER'))).toBe(false);
    expect(showsChildren(asChild)).toBe(false);
  });
});

describe('showsTeaching', () => {
  it('shows the teaching list to a teacher, even before the first classroom', () => {
    expect(showsTeaching(alone('TEACHER'), 0)).toBe(true);
  });

  it('shows it to anyone who already teaches', () => {
    expect(showsTeaching(alone('STUDENT'), 1)).toBe(true);
    expect(showsTeaching(withChild('PARENT'), 2)).toBe(true);
  });

  it('hides it from other adults with no classrooms, and from a child profile', () => {
    expect(showsTeaching(alone('STUDENT'), 0)).toBe(false);
    expect(showsTeaching(alone('PUPIL'), 0)).toBe(false);
    expect(showsTeaching(alone('PARENT'), 0)).toBe(false);
    expect(showsTeaching(asChild, 0)).toBe(false);
    expect(showsTeaching(asChild, 3)).toBe(false);
  });
});

describe('accountMenu', () => {
  it('lets adults change their type, and offers a child profile until the nav has children', () => {
    expect(accountMenu(alone('STUDENT'))).toEqual({ changeType: true, addChild: true });
    expect(accountMenu(alone('TEACHER'))).toEqual({ changeType: true, addChild: true });
    expect(accountMenu(alone('PARENT'))).toEqual({ changeType: true, addChild: false });
    expect(accountMenu(withChild('STUDENT'))).toEqual({ changeType: true, addChild: false });
  });

  it('offers a child profile neither', () => {
    expect(accountMenu(asChild)).toEqual({ changeType: false, addChild: false });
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

  const labels = (links: { label: string }[]) => links.map((l) => l.label);
  const icons = (session: Session) => tabLinks(session).map((l) => l.icon);

  it('links progress only for an exam with cards', () => {
    expect(labels(mainLinks(alone('STUDENT'), math))).toEqual(['היום', 'ההתקדמות', 'הכיתות שלי']);
    expect(labels(mainLinks(alone('STUDENT'), exam('empty', 2, 0)))).toEqual([
      'היום',
      'הכיתות שלי',
    ]);
  });

  it('gives every role "my classes" in the sidebar, and a parent the children after it', () => {
    expect(mainLinks(alone('TEACHER'), math).map((l) => l.to)).toEqual([
      '/',
      '/exams/math/progress',
      '/classrooms',
    ]);
    expect(labels(mainLinks(alone('PUPIL'), null))).toEqual(['היום', 'הכיתות שלי']);
    expect(labels(mainLinks(asChild, null))).toEqual(['היום', 'הכיתות שלי']);
    expect(labels(mainLinks(alone('PARENT'), null))).toEqual(['היום', 'הכיתות שלי', 'הילדים']);
    expect(labels(mainLinks(withChild('TEACHER'), null))).toEqual(['היום', 'הכיתות שלי', 'הילדים']);
  });

  it('puts the classrooms in the tab bar for a teacher, student, pupil or child', () => {
    expect(icons(alone('TEACHER'))).toEqual(['today', 'classes', 'add']);
    expect(icons(alone('STUDENT'))).toEqual(['today', 'classes', 'add']);
    expect(icons(alone('PUPIL'))).toEqual(['today', 'classes', 'add']);
    expect(icons(asChild)).toEqual(['today', 'classes', 'add']);
    expect(tabLinks(alone('TEACHER'))[1]).toMatchObject({ to: '/classrooms', label: 'הכיתות שלי' });
  });

  it("keeps the children in a parent's tab bar (three links, the account button fourth)", () => {
    expect(icons(alone('PARENT'))).toEqual(['today', 'children', 'add']);
    expect(icons(withChild('STUDENT'))).toEqual(['today', 'children', 'add']);
  });
});
