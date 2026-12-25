/**
 * A classroom as the server knows it. Routes choose what each viewer sees
 * (`toTeacherClassroom`, `toLearnerClassroom` in routes/classrooms.ts).
 */
export interface Classroom {
  id: string;
  teacherId: string;
  teacherName: string;
  schoolName: string;
  subject: string;
  group: string | null;
  joinCode: string;
  joinOpen: boolean;
  createdAt: Date;
  studentCount: number;
}

/** A classroom in a learner's list, with when they joined. */
export interface EnrolledClassroom extends Classroom {
  joinedAt: Date;
}

/** What a teacher sees of a student: the name they chose, and nothing about their family. */
export interface Student {
  id: string;
  displayName: string;
  joinedAt: Date;
}

export interface ClassroomDetails {
  schoolName: string;
  subject: string;
  group: string | null;
}

export interface Enrollment {
  learnerId: string;
  joinedAt: Date;
}

/** Data access for classrooms. Every read of a classroom is one query, with its counts. */
export interface ClassroomRepository {
  /** The teacher's classrooms, newest first. */
  listTeaching(teacherId: string): Promise<Classroom[]>;
  countTeaching(teacherId: string): Promise<number>;
  /** The learner's classrooms, newest join first. */
  listEnrolled(learnerId: string): Promise<EnrolledClassroom[]>;
  findById(id: string): Promise<Classroom | null>;
  findByCode(joinCode: string): Promise<Classroom | null>;
  /** 'taken' when another classroom has the code; the caller tries another. */
  create(
    data: ClassroomDetails & { teacherId: string; joinCode: string },
  ): Promise<Classroom | 'taken'>;
  /** Returns null when there is no such classroom. */
  update(
    id: string,
    data: Partial<ClassroomDetails & { joinOpen: boolean }>,
  ): Promise<Classroom | null>;
  /** 'taken' when another classroom has the code; null when there is no such classroom. */
  setCode(id: string, joinCode: string): Promise<Classroom | 'taken' | null>;
  /** Enrollments go with it. */
  delete(id: string): Promise<boolean>;
  /** Oldest join first. */
  listStudents(classroomId: string): Promise<Student[]>;
  /**
   * Idempotent: joining again returns the first join with `alreadyJoined`. Null when the
   * classroom or the learner was deleted meanwhile.
   */
  enroll(
    classroomId: string,
    learnerId: string,
  ): Promise<{ joinedAt: Date; alreadyJoined: boolean } | null>;
  /** Which of these learners are in the classroom. One query, however many. */
  findEnrollments(classroomId: string, learnerIds: string[]): Promise<Enrollment[]>;
  /** Returns false when the learner was not in the classroom. */
  unenroll(classroomId: string, learnerId: string): Promise<boolean>;
}
