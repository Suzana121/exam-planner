// Pure choices and wording for material shared with a classroom (stage 7d), unit-tested.
import type { TeacherAssignment } from '../api/classrooms';
import type { ExamListItem, ExamSource } from '../api/exams';

/** Material the teacher wrote (not someone else's, shared with them), with cards to share. */
export const isOwnMaterialWithCards = (exam: ExamListItem) =>
  exam.from === null && exam.cardCount > 0;

/**
 * The teacher's exams that can be shared: their own material with cards, not past, and not
 * already shared with this classroom.
 */
export function shareableExams(
  exams: readonly ExamListItem[],
  assignments: readonly TeacherAssignment[],
): ExamListItem[] {
  const shared = new Set(assignments.map((a) => a.sourceExamId));
  return exams.filter(
    (exam) => isOwnMaterialWithCards(exam) && exam.daysLeft >= 0 && !shared.has(exam.id),
  );
}

/** The list as the server orders it: the latest exam date first, then the newest share. */
export function sortAssignments(list: readonly TeacherAssignment[]): TeacherAssignment[] {
  return [...list].sort(
    (a, b) => b.examDate.localeCompare(a.examDate) || b.createdAt.localeCompare(a.createdAt),
  );
}

/** Adds a new share, or puts a saved one in place of the old, keeping the order. */
export function withAssignment(
  list: readonly TeacherAssignment[],
  assignment: TeacherAssignment,
): TeacherAssignment[] {
  return sortAssignments([...list.filter((a) => a.id !== assignment.id), assignment]);
}

/**
 * The words before the teacher's name on a shared exam ("מהכיתה של", or "מהחומר של" once it is
 * no longer shared through a classroom). The name goes after it, in its own `<bdi>`.
 */
export const sourcePrefix = (from: ExamSource) => (from.assigned ? 'מהכיתה של' : 'מהחומר של');
