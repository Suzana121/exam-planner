import { Router } from 'express';
import { authOf } from '../auth/session.js';
import { daysBetween, type CalendarDay } from '../calendar/day.js';
import { CLASSROOM_NOT_FOUND, type ClassroomAccess } from '../classrooms/access.js';
import type {
  Assignment,
  ClassroomRepository,
  LearnerAssignment,
} from '../classrooms/repository.js';
import * as schemas from '../classrooms/schemas.js';
import type { ExamAccess } from '../exams/access.js';
import { assertDateChangeAllowed, assertNotPast } from '../exams/dates.js';
import type { CardRepository, ExamRepository } from '../exams/repository.js';
import { AppError } from '../http/errors.js';
import { validate } from '../http/validate.js';
import { HARD_CARDS_LIMIT, hardCardsFrom, studentProgress } from '../study/classProgress.js';
import type { ProgressRepository } from '../study/repository.js';
import { summarizeExams } from '../study/summary.js';
import type { LearnerAccess } from '../users/access.js';
import { toExamBody } from './exams.js';

export interface AssignmentsDeps {
  classrooms: ClassroomRepository;
  access: ClassroomAccess;
  learners: LearnerAccess;
  exams: ExamAccess;
  cards: CardRepository;
  study: { exams: ExamRepository; progress: ProgressRepository };
  today: () => CalendarDay;
}

/** What a classroom's teacher sees of an assignment. `daysLeft` is 0 on the exam day. */
export type TeacherAssignment = Pick<
  Assignment,
  'id' | 'title' | 'examDate' | 'dailyMinutes' | 'cardCount' | 'createdAt' | 'sourceExamId'
> & { daysLeft: number };

/** What a learner (or their guardian) sees of an assignment. */
export type LearnerAssignmentBody = LearnerAssignment & { daysLeft: number };

// Whitelists, not spreads: the deck id stays on the server.
export function toTeacherAssignment(assignment: Assignment, today: CalendarDay): TeacherAssignment {
  const { id, title, examDate, dailyMinutes, cardCount, createdAt, sourceExamId } = assignment;
  const daysLeft = daysBetween(today, examDate);
  return { id, title, examDate, dailyMinutes, cardCount, createdAt, sourceExamId, daysLeft };
}

export const toLearnerAssignment = (
  assignment: LearnerAssignment,
  today: CalendarDay,
): LearnerAssignmentBody => ({ ...assignment, daysLeft: daysBetween(today, assignment.examDate) });

const ONLY_OWN_MATERIAL =
  'אפשר לשתף רק חומר שכתבתם במבחן שלכם. פתחו את המבחן בפרופיל שלכם ונסו שוב.';
const NO_CARDS = 'בחומר הזה עוד אין כרטיסיות. הוסיפו כרטיסיות ואז שתפו.';
const ALREADY_SHARED = 'החומר הזה כבר משותף עם הכיתה.';
const TOO_MANY = `בכיתה הזאת כבר ${schemas.MAX_ASSIGNMENTS_PER_CLASSROOM} חומרים משותפים, וזה המספר המרבי. הפסיקו לשתף חומר שכבר לא בשימוש ונסו שוב.`;
const ASSIGNMENT_NOT_FOUND =
  'החומר הזה כבר לא משותף עם הכיתה. רעננו את הדף כדי לראות את הרשימה העדכנית.';

/**
 * A teacher's material shared with a classroom (stage 7d), under `/api/classrooms/:id/assignments`.
 * Only the classroom's teacher (`access.teacher`) manages it; a learner (or their guardian) may
 * only get their exam for it back. Everyone else gets 404.
 */
export function assignmentsRouter(deps: AssignmentsDeps): Router {
  const { classrooms, access, learners, exams, cards, study, today } = deps;
  const router = Router({ mergeParams: true });

  router.get('/', validate({ params: schemas.classroomParams }), async (req, res) => {
    const classroom = await access.teacher(authOf(res).user, req.params.id);
    const list = await classrooms.listAssignments(classroom);
    const day = today();
    res.json({ assignments: list.map((a) => toTeacherAssignment(a, day)) });
  });

  /**
   * Stage 7e: each current student's progress on the material, from their exam on the
   * teacher's deck only, and the cards the class answered AGAIN most. Seven queries however many
   * students (a route test counts them).
   */
  router.get(
    '/:assignmentId/progress',
    validate({ params: schemas.assignmentParams }),
    async (req, res) => {
      const day = today();
      const classroom = await access.teacher(authOf(res).user, req.params.id);
      const [assignment, students] = await Promise.all([
        classrooms.findAssignment(classroom, req.params.assignmentId),
        classrooms.listStudents(classroom.id),
      ]);
      if (!assignment) throw new AppError(404, ASSIGNMENT_NOT_FOUND);

      const onDeck = await study.exams.listOnDeck(
        assignment.deckId,
        students.map((student) => student.id),
      );
      const hardFrom = hardCardsFrom(day);
      const examIds = onDeck.map((exam) => exam.id);
      const [summary, hardCards] = await Promise.all([
        summarizeExams(study, onDeck, day),
        study.progress.hardCards(assignment.deckId, examIds, hardFrom, HARD_CARDS_LIMIT),
      ]);
      res.json({
        progress: {
          assignment: toTeacherAssignment(assignment, day),
          students: studentProgress(students, onDeck, summary),
          hardCards,
          hardFrom,
        },
      });
    },
  );

  router.post(
    '/',
    validate({ params: schemas.classroomParams, body: schemas.createAssignmentBody }),
    async (req, res) => {
      const { user } = authOf(res);
      const day = today();
      const [classroom, exam] = await Promise.all([
        access.teacher(user, req.params.id),
        exams.exam(user, req.body.examId),
      ]);
      // The teacher's own exam on their own deck: a child's exam (which a guardian may manage)
      // is not theirs to share, and neither is material someone else wrote.
      if (exam.ownerId !== user.id || !exams.canEditCards(user, exam)) {
        throw new AppError(403, ONLY_OWN_MATERIAL);
      }
      const examDate = req.body.examDate ?? exam.examDate;
      assertNotPast(examDate, day);
      if ((await cards.count(exam.deckId)) === 0) throw new AppError(409, NO_CARDS);

      const assignment = await classrooms.createAssignment(classroom, {
        deckId: exam.deckId,
        title: exam.title,
        examDate,
        dailyMinutes: req.body.dailyMinutes ?? exam.dailyMinutes,
      });
      if (assignment === 'shared') throw new AppError(409, ALREADY_SHARED);
      if (assignment === 'tooMany') throw new AppError(409, TOO_MANY);
      if (!assignment) throw new AppError(404, CLASSROOM_NOT_FOUND);
      res.status(201).json({ assignment: toTeacherAssignment(assignment, day) });
    },
  );

  router.patch(
    '/:assignmentId',
    validate({ params: schemas.assignmentParams, body: schemas.updateAssignmentBody }),
    async (req, res) => {
      const day = today();
      const classroom = await access.teacher(authOf(res).user, req.params.id);
      const current = await classrooms.findAssignment(classroom, req.params.assignmentId);
      if (!current) throw new AppError(404, ASSIGNMENT_NOT_FOUND);
      // Every learner's exam moves with it, so a new date before today would end it for all.
      assertDateChangeAllowed(req.body.examDate, current.examDate, day);
      const assignment = await classrooms.updateAssignment(classroom, current.id, req.body);
      if (!assignment) throw new AppError(404, ASSIGNMENT_NOT_FOUND);
      res.json({ assignment: toTeacherAssignment(assignment, day) });
    },
  );

  /** Stops the share. Each learner keeps their exam and progress. */
  router.delete(
    '/:assignmentId',
    validate({ params: schemas.assignmentParams }),
    async (req, res) => {
      const { id } = await access.teacher(authOf(res).user, req.params.id);
      if (!(await classrooms.deleteAssignment(id, req.params.assignmentId))) {
        throw new AppError(404, ASSIGNMENT_NOT_FOUND);
      }
      res.status(204).end();
    },
  );

  /**
   * An enrolled learner (or their guardian) gets their exam for the assignment back, after
   * deleting it: 201 with a new or re-attached exam, 200 when it was already there.
   */
  router.post(
    '/:assignmentId/exam',
    validate({ params: schemas.assignmentParams, body: schemas.giveExamBody }),
    async (req, res) => {
      const { user } = authOf(res);
      const learnerId = await learners.learnerId(user, req.body.learnerId);
      const given = await classrooms.giveExam(req.params.id, req.params.assignmentId, learnerId);
      // Someone who is not in the classroom learns nothing about it, the teacher included.
      if (given === 'notEnrolled') throw new AppError(404, CLASSROOM_NOT_FOUND);
      if (given === 'noAssignment') throw new AppError(404, ASSIGNMENT_NOT_FOUND);
      const exam = await exams.exam(user, given.examId);
      res.status(given.created ? 201 : 200).json({ exam: toExamBody(exam, today()) });
    },
  );

  return router;
}
