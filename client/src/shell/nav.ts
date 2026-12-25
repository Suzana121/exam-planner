// What the app shell shows for the signed-in profile: pure functions of the session and the
// profile's own exams, so the choices are unit-tested.
import type { AccountType, Session } from '../api/auth';
import type { ExamListItem } from '../api/exams';
import { ACCOUNT_TYPE_LABEL } from '../lib/accountTypes';
import { NEW_EXAM_PATH, progressPath } from '../lib/paths';

/**
 * What the shell is shaped for: the account type the person chose (stage 7b), or `child` for a
 * child profile, which is recognised by its guardian (`isChild`), not by its type.
 */
export type ShellRole = AccountType | 'child';

export function roleOf({ user }: Session): ShellRole {
  return user.isChild ? 'child' : user.accountType;
}

/** A parent, or any adult who already has child profiles, keeps the children in the nav. */
export function showsChildren({ user, profiles }: Session): boolean {
  if (user.isChild) return false;
  return user.accountType === 'PARENT' || profiles.some((profile) => profile.isChild);
}

/** What the account area offers: the type select and the way to a first child profile. */
export interface AccountMenu {
  /** Adults choose their type; a child profile stays a pupil. */
  changeType: boolean;
  /** Until the nav has "הילדים", an adult reaches child profiles from here. */
  addChild: boolean;
}

export function accountMenu(session: Session): AccountMenu {
  const adult = !session.user.isChild;
  return { changeType: adult, addChild: adult && !showsChildren(session) };
}

/** Shown under the name; slash forms keep it neutral. */
export const ROLE_LABEL: Record<ShellRole, string> = { ...ACCOUNT_TYPE_LABEL, child: 'ילד/ה' };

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
 * so a teacher gets a learner's links for now; progress is per exam, so it opens the exam
 * today is about.
 */
export function mainLinks(session: Session, focus: ExamListItem | null): NavLinkItem[] {
  const progress: NavLinkItem[] =
    focus && focus.cardCount > 0
      ? [{ to: progressPath(focus.id), label: 'ההתקדמות', shortLabel: 'התקדמות', icon: 'progress' }]
      : [];
  return showsChildren(session) ? [TODAY, ...progress, CHILDREN] : [TODAY, ...progress];
}

/**
 * The phone's bottom bar: up to three links, then the account button (four items). A parent
 * keeps the children in reach before their own progress.
 */
export function tabLinks(session: Session, focus: ExamListItem | null): NavLinkItem[] {
  return showsChildren(session)
    ? [TODAY, CHILDREN, NEW_EXAM]
    : [...mainLinks(session, focus), NEW_EXAM];
}
