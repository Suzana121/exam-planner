const learnerQuery = (learnerId: string) => `?learner=${encodeURIComponent(learnerId)}`;

/** The exams list of a learner: the home page, or a child's list for their guardian. */
export function examsListPath(learnerId: string, activeUserId: string): string {
  return learnerId === activeUserId ? '/' : `/${learnerQuery(learnerId)}`;
}

/** The form for a new exam for the active profile. */
export const NEW_EXAM_PATH = '/exams/new';

/** The form for a new exam, for the active profile or (from a guardian) for a child. */
export function newExamPath(learnerId: string, activeUserId: string): string {
  return learnerId === activeUserId ? NEW_EXAM_PATH : `${NEW_EXAM_PATH}${learnerQuery(learnerId)}`;
}

export const examPath = (examId: string) => `/exams/${encodeURIComponent(examId)}`;

export const practicePath = (examId: string) => `${examPath(examId)}/practice`;
export const progressPath = (examId: string) => `${examPath(examId)}/progress`;
export const importPath = (examId: string) => `${examPath(examId)}/import`;
