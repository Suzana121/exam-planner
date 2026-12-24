// What the app shell shows for the signed-in profile: pure functions of the session and the
// profile's own exams, so the choices are unit-tested.
import type { Session } from '../api/auth';
import type { ExamListItem } from '../api/exams';
import { NEW_EXAM_PATH, progressPath } from '../lib/paths';

/**
 * Until real roles (stage 7b) the role is read from what exists: a child profile has a guardian,
 * a guardian has child profiles, anyone else is a learner on their own.
 */
export type ShellRole = 'child' | 'guardian' | 'learner';

export function roleOf({ user, profiles }: Session): ShellRole {
  if (user.isChild) return 'child';
  return profiles.some((profile) => profile.isChild) ? 'guardian' : 'learner';
}

/** Shown under the name; slash forms keep it neutral until a profile says otherwise. */
export const ROLE_LABEL: Record<ShellRole, string> = {
  child: 'ילד/ה',
  guardian: 'הורה',
  learner: 'לומד/ת',
};

export type NavIcon = 'today' | 'progress' | 'children' | 'add';

export interface NavLinkItem {
  to: string;
  label: string;
  /** Shorter, for the phone tab bar, when the label is too long there. */
  shortLabel?: string;
  icon: NavIcon;
  /** Active only on this exact path (the home page would otherwise match everything). */
  end?: boolean;
}

/** Exams still ahead, nearest first (the API lists past exams first). */
export const upcomingExams = (exams: ExamListItem[]) => exams.filter((exam) => exam.daysLeft >= 0);

/**
 * The exam today is about: the nearest one ahead that has cards to practise, else the nearest
 * one ahead. null when nothing is ahead.
 */
export function focusExamOf(exams: ExamListItem[]): ExamListItem | null {
  const upcoming = upcomingExams(exams);
  return upcoming.find((exam) => exam.cardCount > 0) ?? upcoming[0] ?? null;
}

const TODAY: NavLinkItem = { to: '/', label: 'היום', icon: 'today', end: true };
const CHILDREN: NavLinkItem = { to: '/children', label: 'הילדים', icon: 'children' };
// For the profile itself: a guardian adds a child's exam from the child's list.
const NEW_EXAM: NavLinkItem = { to: NEW_EXAM_PATH, label: 'מבחן חדש', icon: 'add' };

/**
 * The main links, in order. Only routes that exist: "my classes" comes with classrooms (7c),
 * and progress is per exam, so it opens the exam today is about.
 */
export function mainLinks(role: ShellRole, focus: ExamListItem | null): NavLinkItem[] {
  const progress: NavLinkItem[] =
    focus && focus.cardCount > 0
      ? [{ to: progressPath(focus.id), label: 'ההתקדמות', shortLabel: 'התקדמות', icon: 'progress' }]
      : [];
  return role === 'guardian' ? [TODAY, ...progress, CHILDREN] : [TODAY, ...progress];
}

/**
 * The phone's bottom bar: up to three links, then the account button (four items). A guardian
 * keeps the children in reach before their own progress.
 */
export function tabLinks(role: ShellRole, focus: ExamListItem | null): NavLinkItem[] {
  return role === 'guardian' ? [TODAY, CHILDREN, NEW_EXAM] : [...mainLinks(role, focus), NEW_EXAM];
}
