/**
 * `path` for a learner: as is for the active profile, with `?learner=<id>` for a guardian's
 * child, plus any other non-empty parameters.
 */
function learnerQuery(
  path: string,
  learnerId: string | undefined,
  activeUserId: string | undefined,
  extra: Record<string, string | null | undefined> = {},
): string {
  const params = new URLSearchParams();
  if (learnerId && learnerId !== activeUserId) params.set('learner', learnerId);
  for (const [name, value] of Object.entries(extra)) if (value) params.set(name, value);
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

/** The exams list of a learner: the home page, or a child's list for their guardian. */
export function examsListPath(learnerId: string, activeUserId: string): string {
  return learnerQuery('/', learnerId, activeUserId);
}

/** The form for a new exam for the active profile. */
export const NEW_EXAM_PATH = '/exams/new';

/** The form for a new exam, for the active profile or (from a guardian) for a child. */
export function newExamPath(learnerId: string, activeUserId: string): string {
  return learnerQuery(NEW_EXAM_PATH, learnerId, activeUserId);
}

export const examPath = (examId: string) => `/exams/${encodeURIComponent(examId)}`;

export const practicePath = (examId: string) => `${examPath(examId)}/practice`;
export const progressPath = (examId: string) => `${examPath(examId)}/progress`;
export const importPath = (examId: string) => `${examPath(examId)}/import`;

/** Classrooms (stage 7c). */
export const CLASSROOMS_PATH = '/classrooms';
export const NEW_CLASSROOM_PATH = '/classrooms/new';
export const classroomPath = (id: string) => `${CLASSROOMS_PATH}/${encodeURIComponent(id)}`;
/** A shared material's progress page, for the classroom's teacher (stage 7e). */
export const materialProgressPath = (classroomId: string, assignmentId: string) =>
  `${classroomPath(classroomId)}/materials/${encodeURIComponent(assignmentId)}`;

/**
 * The classrooms screen, for the active profile or (from a guardian) a child, with a join code
 * to fill in (from a `/join?code=` link).
 */
export function classroomsPath({
  learnerId,
  activeUserId,
  code,
}: { learnerId?: string; activeUserId?: string; code?: string | null } = {}): string {
  return learnerQuery(CLASSROOMS_PATH, learnerId, activeUserId, { code });
}

/** The link a teacher shares: it opens the classrooms screen with the code filled in. */
export const joinPath = (code: string) => `/join?code=${encodeURIComponent(code)}`;
