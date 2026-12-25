import { apiFetch } from './client';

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

/** Mirrors GET /api/classrooms/:id. */
export type ClassroomView =
  | { role: 'teacher'; classroom: TeacherClassroom; students: Student[] }
  | { role: 'learner'; classroom: LearnerClassroom; learnerId: string };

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
