// Pure choices and wording for the classrooms screens (stage 7c), unit-tested.
// Who sees the teaching list is `showsTeaching` in shell/nav.ts, next to `showsChildren`.
import type { LearnerClassroom } from '../api/classrooms';

/** How many teaching classrooms Home shows before "כל הכיתות". */
export const HOME_CLASSROOMS = 4;

/** The classroom's name: "subject · group", the school above it. */
export function classroomTitle({ subject, group }: { subject: string; group: string | null }) {
  return group ? `${subject} · ${group}` : subject;
}

/** Puts a classroom just joined at the top of the list, unless it is there already. */
export function withJoined(
  enrolled: LearnerClassroom[],
  classroom: LearnerClassroom,
): LearnerClassroom[] {
  return enrolled.some((c) => c.id === classroom.id) ? enrolled : [classroom, ...enrolled];
}

/** A code from a link, as the field shows it: trimmed and cut to the field's length. */
export function codeFromLink(value: string | null): string {
  return (value ?? '').trim().slice(0, JOIN_CODE_FIELD_MAX);
}

/** Room for a 6-character code written with spaces or dashes ("K7M 2QX", "K7M-2QX"). */
export const JOIN_CODE_FIELD_MAX = 9;
