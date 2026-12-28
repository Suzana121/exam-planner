import type { CalendarDay } from '../calendar/day.js';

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

/** Who a classroom is and who teaches it: enough to read its assignments. */
export type ClassroomRef = Pick<Classroom, 'id' | 'teacherId'>;

/**
 * A teacher's deck shared with a classroom (stage 7d). Each enrolled learner has an exam of
 * their own on the deck, with the assignment's title and date.
 */
export interface Assignment {
  id: string;
  classroomId: string;
  deckId: string;
  title: string;
  examDate: CalendarDay;
  /** The starting value for each learner's exam. */
  dailyMinutes: number;
  createdAt: Date;
  /** The deck's cards. */
  cardCount: number;
  /** The teacher's own exam on the deck, where they edit the cards; null if none. */
  sourceExamId: string | null;
}

export type AssignmentInput = Pick<Assignment, 'title' | 'examDate' | 'dailyMinutes'>;

/**
 * What a learner sees of an assignment: their own exam on its deck (whichever classroom's share
 * it came through), or null if they deleted it.
 */
export interface LearnerAssignment {
  id: string;
  title: string;
  examDate: CalendarDay;
  examId: string | null;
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
  /**
   * Enrollments and assignments go with it. The learners' exams stay, with their progress,
   * detached (`assignmentId` null).
   */
  delete(id: string): Promise<boolean>;
  /** Oldest join first. */
  listStudents(classroomId: string): Promise<Student[]>;
  /**
   * Idempotent: joining again returns the first join with `alreadyJoined` and changes nothing
   * else. Null when the classroom or the learner was deleted meanwhile.
   *
   * A new member gets, in the same transaction and with the classroom locked, an exam for each
   * open assignment (`examDate >= today`): their exam on the deck if they have one (detached
   * ones are attached again, keeping their progress), else a new one.
   */
  enroll(
    classroomId: string,
    learnerId: string,
    today: CalendarDay,
  ): Promise<{ joinedAt: Date; alreadyJoined: boolean } | null>;
  /** Which of these learners are in the classroom. One query, however many. */
  findEnrollments(classroomId: string, learnerIds: string[]): Promise<Enrollment[]>;
  /**
   * Returns false when the learner was not in the classroom. Their exams for its assignments
   * stay, with their progress, detached in the same transaction.
   */
  unenroll(classroomId: string, learnerId: string): Promise<boolean>;

  // Assignments (stage 7d). Writes lock the classroom row, as `enroll` and `unenroll` do, so a
  // share and a join never miss each other.

  /** Latest exam date first. One query, with card counts and the teacher's source exam. */
  listAssignments(classroom: ClassroomRef): Promise<Assignment[]>;
  /** One assignment of the classroom, as `listAssignments` reads it; null if there is none. */
  findAssignment(classroom: ClassroomRef, id: string): Promise<Assignment | null>;
  /** The classroom's assignments as one learner sees them, in the same order. One query. */
  listLearnerAssignments(classroomId: string, learnerId: string): Promise<LearnerAssignment[]>;
  /**
   * Shares a deck: creates the assignment and an exam for every enrolled learner (read after
   * the lock), in one transaction. A learner's detached exam on the deck is attached again.
   * 'shared' when the deck is already shared with the classroom, 'tooMany' at
   * MAX_ASSIGNMENTS_PER_CLASSROOM, null when the classroom (or the deck) is gone.
   */
  createAssignment(
    classroom: ClassroomRef,
    data: AssignmentInput & { deckId: string },
  ): Promise<Assignment | 'shared' | 'tooMany' | null>;
  /**
   * A new title or date also goes to every learner's exam for it, in the same transaction.
   * `dailyMinutes` is only the starting value: the learners keep their own. Null when there is
   * no such assignment in the classroom.
   */
  updateAssignment(
    classroom: ClassroomRef,
    id: string,
    data: Partial<AssignmentInput>,
  ): Promise<Assignment | null>;
  /** Stops the share. The learners' exams stay, detached. False when there was none. */
  deleteAssignment(classroomId: string, id: string): Promise<boolean>;
  /**
   * Gives an enrolled learner their exam for an assignment again (after they deleted it, or
   * after it was detached), as joining does, with the classroom locked. `created` is false when
   * their exam on the deck was already attached (to this or another classroom's assignment).
   * 'notEnrolled' when the learner is not in the classroom (or it is gone), 'noAssignment' when
   * the classroom has no such assignment.
   */
  giveExam(
    classroomId: string,
    assignmentId: string,
    learnerId: string,
  ): Promise<{ examId: string; created: boolean } | 'notEnrolled' | 'noAssignment'>;
}
