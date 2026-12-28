import { apiFetch } from './client';
import type { Exam } from './exams';

/** Mirrors TeacherClassroom in server/src/routes/classrooms.ts: what the teacher sees. */
export interface TeacherClassroom {
  id: string;
  schoolName: string;
  subject: string;
  group: string | null;
  joinCode: string;
  joinOpen: boolean;
  studentCount: number;
  /** An instant, as an ISO string. */
  createdAt: string;
}

/** Mirrors LearnerClassroom in server/src/routes/classrooms.ts: no code, no other students. */
export interface LearnerClassroom {
  id: string;
  schoolName: string;
  subject: string;
  group: string | null;
  teacherName: string;
  /** An instant, as an ISO string. */
  joinedAt: string;
}

/** Mirrors the students of GET /api/classrooms/:id (the teacher's view), oldest join first. */
export interface Student {
  id: string;
  displayName: string;
  joinedAt: string;
}

/** Mirrors TeacherAssignment in server/src/routes/assignments.ts: material shared with a class. */
export interface TeacherAssignment {
  id: string;
  title: string;
  /** YYYY-MM-DD */
  examDate: string;
  /** The starting value for each learner's exam. */
  dailyMinutes: number;
  cardCount: number;
  /** An instant, as an ISO string. */
  createdAt: string;
  /** The teacher's own exam on the material, where its cards are edited; null if there is none. */
  sourceExamId: string | null;
  /** 0 on the exam day, negative after it. Counted by the server. */
  daysLeft: number;
}

/** Mirrors LearnerAssignmentBody in server/src/routes/assignments.ts. */
export interface LearnerAssignment {
  id: string;
  title: string;
  /** YYYY-MM-DD */
  examDate: string;
  /** The learner's own exam on the material; null once they deleted it. */
  examId: string | null;
  /** 0 on the exam day, negative after it. Counted by the server. */
  daysLeft: number;
}

/** Mirrors GET /api/classrooms/:id. */
export type ClassroomView =
  | {
      role: 'teacher';
      classroom: TeacherClassroom;
      students: Student[];
      assignments: TeacherAssignment[];
    }
  | {
      role: 'learner';
      classroom: LearnerClassroom;
      learnerId: string;
      assignments: LearnerAssignment[];
    };

/** Mirrors the bodies of POST and PATCH /api/classrooms in server/src/classrooms/schemas.ts. */
export interface ClassroomDetails {
  schoolName: string;
  subject: string;
  /** Empty means no group. */
  group: string;
}

/** Mirrors the limits in server/src/classrooms/schemas.ts, for maxLength and hints. */
export const CLASSROOM_LIMITS = { schoolNameMax: 80, subjectMax: 80, groupMax: 40 } as const;

const base = '/api/classrooms';
const at = (id: string) => `${base}/${encodeURIComponent(id)}`;

/** Who teaches what (empty for a child's list), and where the learner is enrolled. */
export const listClassrooms = (learnerId: string | undefined, signal?: AbortSignal) =>
  apiFetch<{ teaching: TeacherClassroom[]; enrolled: LearnerClassroom[] }>(
    learnerId ? `${base}?learnerId=${encodeURIComponent(learnerId)}` : base,
    { signal },
  );

export const createClassroom = (details: ClassroomDetails) =>
  apiFetch<{ classroom: TeacherClassroom }>(base, { method: 'POST', json: details });

export const getClassroom = (id: string, signal?: AbortSignal) =>
  apiFetch<ClassroomView>(at(id), { signal });

export const updateClassroom = (
  id: string,
  patch: Partial<ClassroomDetails> & { joinOpen?: boolean },
) => apiFetch<{ classroom: TeacherClassroom }>(at(id), { method: 'PATCH', json: patch });

/** A new join code; the old one stops working at once. */
export const renewJoinCode = (id: string) =>
  apiFetch<{ classroom: TeacherClassroom }>(`${at(id)}/code`, { method: 'POST' });

export const deleteClassroom = (id: string) => apiFetch<void>(at(id), { method: 'DELETE' });

/** Joins with a code, for the active profile or (from a guardian) for a child. */
export const joinClassroom = (code: string, learnerId?: string) =>
  apiFetch<{ classroom: LearnerClassroom; alreadyJoined: boolean }>(`${base}/join`, {
    method: 'POST',
    json: { code, learnerId },
  });

/** The teacher removes a student, or a learner (or their guardian) leaves. */
export const removeStudent = (classroomId: string, learnerId: string) =>
  apiFetch<void>(`${at(classroomId)}/students/${encodeURIComponent(learnerId)}`, {
    method: 'DELETE',
  });

/** Mirrors createAssignmentBody in server/src/classrooms/schemas.ts. Date and minutes default to the exam's. */
export interface NewAssignment {
  examId: string;
  examDate?: string;
  dailyMinutes?: number;
}

/** Mirrors updateAssignmentBody in server/src/classrooms/schemas.ts. */
export type AssignmentPatch = Partial<
  Pick<TeacherAssignment, 'title' | 'examDate' | 'dailyMinutes'>
>;

const assignmentsAt = (classroomId: string) => `${at(classroomId)}/assignments`;
const assignmentAt = (classroomId: string, id: string) =>
  `${assignmentsAt(classroomId)}/${encodeURIComponent(id)}`;

/** Shares the material of one of the teacher's own exams; every student gets an exam on it. */
export const shareMaterial = (classroomId: string, body: NewAssignment) =>
  apiFetch<{ assignment: TeacherAssignment }>(assignmentsAt(classroomId), {
    method: 'POST',
    json: body,
  });

/** A new title or date reaches every student's exam at once. */
export const updateAssignment = (classroomId: string, id: string, patch: AssignmentPatch) =>
  apiFetch<{ assignment: TeacherAssignment }>(assignmentAt(classroomId, id), {
    method: 'PATCH',
    json: patch,
  });

/** Stops sharing. Each student keeps their exam and progress. */
export const stopSharing = (classroomId: string, id: string) =>
  apiFetch<void>(assignmentAt(classroomId, id), { method: 'DELETE' });

/**
 * Gives a learner their exam for the material back after they deleted it (the same exam if it
 * is already there). A guardian names the child.
 */
export const getExamBack = (classroomId: string, assignmentId: string, learnerId?: string) =>
  apiFetch<{ exam: Exam }>(`${assignmentAt(classroomId, assignmentId)}/exam`, {
    method: 'POST',
    json: { learnerId },
  });

/** Mirrors StudentProgress in server/src/study/classProgress.ts: one row of the teacher's table. */
export interface StudentProgress {
  id: string;
  displayName: string;
  /** An instant, as an ISO string. */
  joinedAt: string;
  /** Null when the student deleted their exam; then readiness is null and the counts 0. */
  examId: string | null;
  readiness: number | null;
  answeredToday: number;
  /** Days in a row with answers in this material only. */
  streak: number;
  /** YYYY-MM-DD, or null before the first answer. */
  lastPracticedOn: string | null;
}

/** Mirrors HardCard in server/src/study/repository.ts. */
export interface HardCard {
  cardId: string;
  front: string;
  back: string;
  /** AGAIN answers since `hardFrom`. */
  again: number;
  learners: number;
}

/** Mirrors GET /api/classrooms/:id/assignments/:assignmentId/progress (stage 7e). */
export interface MaterialProgress {
  assignment: TeacherAssignment;
  students: StudentProgress[];
  hardCards: HardCard[];
  /** YYYY-MM-DD: the first day the hard cards are counted from. */
  hardFrom: string;
}

/** Each current student's progress on shared material, for the classroom's teacher. */
export const getMaterialProgress = (classroomId: string, id: string, signal?: AbortSignal) =>
  apiFetch<{ progress: MaterialProgress }>(`${assignmentAt(classroomId, id)}/progress`, {
    signal,
  });
