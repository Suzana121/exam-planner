import { Router } from 'express';
import { authOf, requireAdult } from '../auth/session.js';
import { CLASSROOM_NOT_FOUND, createClassroomAccess } from '../classrooms/access.js';
import type { Classroom, ClassroomRepository } from '../classrooms/repository.js';
import * as schemas from '../classrooms/schemas.js';
import { AppError } from '../http/errors.js';
import { failureLimiter, type RateLimitOptions } from '../http/rateLimit.js';
import { validate } from '../http/validate.js';
import type { CalendarDay } from '../calendar/day.js';
import type { ExamAccess } from '../exams/access.js';
import type { CardRepository, ExamRepository } from '../exams/repository.js';
import type { ProgressRepository } from '../study/repository.js';
import type { LearnerAccess } from '../users/access.js';
import { assignmentsRouter, toLearnerAssignment, toTeacherAssignment } from './assignments.js';

/** What the outside world provides for classrooms. */
export interface ClassroomServices {
  classrooms: ClassroomRepository;
  /** A fresh join code; `randomJoinCode` in production, fixed in tests. */
  randomCode: () => string;
  /** Wrong codes allowed per window, per family and per IP. Other answers do not count. */
  joinRateLimit: { perFamily: RateLimitOptions; perIp: RateLimitOptions };
}

export interface ClassroomsDeps extends ClassroomServices {
  learners: LearnerAccess;
  /** For sharing an exam's deck (stage 7d). */
  exams: ExamAccess;
  cards: CardRepository;
  /** For the teacher's view of each student's progress on shared material (stage 7e). */
  study: { exams: ExamRepository; progress: ProgressRepository };
  /** Today in the app's time zone: a join gets the assignments whose date has not passed. */
  today: () => CalendarDay;
}

/** What a classroom's teacher sees. */
export type TeacherClassroom = Pick<
  Classroom,
  'id' | 'schoolName' | 'subject' | 'group' | 'joinCode' | 'joinOpen' | 'studentCount' | 'createdAt'
>;

/** What a learner (or their guardian) sees: no code, no other students. */
export type LearnerClassroom = Pick<
  Classroom,
  'id' | 'schoolName' | 'subject' | 'group' | 'teacherName'
> & { joinedAt: Date };

// Whitelists, not spreads: a field added to `Classroom` reaches no one until it is named here.
export function toTeacherClassroom(classroom: Classroom): TeacherClassroom {
  const { id, schoolName, subject, group, joinCode, joinOpen, studentCount, createdAt } = classroom;
  return { id, schoolName, subject, group, joinCode, joinOpen, studentCount, createdAt };
}

export function toLearnerClassroom(classroom: Classroom & { joinedAt: Date }): LearnerClassroom {
  const { id, schoolName, subject, group, teacherName, joinedAt } = classroom;
  return { id, schoolName, subject, group, teacherName, joinedAt };
}

const CODE_ATTEMPTS = 5;
const UNKNOWN_CODE = 'לא מצאנו כיתה עם הקוד הזה. בדקו את הקוד מול המורה ונסו שוב.';
const JOIN_CLOSED = 'ההצטרפות לכיתה הזאת סגורה כרגע. בקשו מהמורה לפתוח אותה.';
const OWN_CLASSROOM = 'זו כיתה שאתם מלמדים, ולכן אי אפשר להצטרף אליה כתלמידים.';
const CLASSROOM_FULL = `בכיתה הזאת כבר ${schemas.MAX_STUDENTS_PER_CLASSROOM} תלמידים, וזה המספר המרבי. בקשו מהמורה לפתוח כיתה נוספת.`;
const TOO_MANY_CLASSROOMS = `כבר יש לכם ${schemas.MAX_CLASSROOMS_PER_TEACHER} כיתות, וזה המספר המרבי. מחקו כיתה שכבר לא בשימוש ונסו שוב.`;
const NO_FRESH_CODE = 'לא הצלחנו ליצור קוד לכיתה. נסו שוב בעוד רגע.';
const CHILD_CANNOT_TEACH = 'בפרופיל של ילד אי אפשר ליצור כיתה. עברו לפרופיל של מבוגר ונסו שוב.';
const NOT_IN_CLASSROOM = 'התלמיד הזה כבר לא בכיתה. רעננו את הדף כדי לראות את הרשימה העדכנית.';

/** Only wrong codes (404) and closed classrooms (403) count; typos (400) and 409s do not. */
const COUNTED_STATUSES = new Set([403, 404, 429]);
const countsAsGuess = (status: number) => COUNTED_STATUSES.has(status);

/**
 * Classrooms and their members (stage 7c). Any adult may teach; learners join with a code.
 * Mount behind `requireAuth`.
 */
export function classroomsRouter(deps: ClassroomsDeps): Router {
  const { classrooms, learners, randomCode, joinRateLimit, exams, cards, study, today } = deps;
  const access = createClassroomAccess({ classrooms, learners });
  const router = Router();
  router.use(
    '/:id/assignments',
    assignmentsRouter({ classrooms, access, learners, exams, cards, study, today }),
  );

  // Per family, so one child guessing does not lock out another family on the same network;
  // and per IP, so new accounts (sign-ups are not counted) do not each get fresh guesses.
  const limitPerFamily = failureLimiter({
    ...joinRateLimit.perFamily,
    key: 'family',
    counts: countsAsGuess,
  });
  const limitPerIp = failureLimiter({ ...joinRateLimit.perIp, key: 'ip', counts: countsAsGuess });

  /** Tries fresh codes until one is free. Codes are rarely taken, so this almost never loops. */
  async function withFreshCode<T>(attempt: (code: string) => Promise<T | 'taken'>): Promise<T> {
    for (let i = 0; i < CODE_ATTEMPTS; i++) {
      const result = await attempt(randomCode());
      if (result !== 'taken') return result;
    }
    throw new AppError(503, NO_FRESH_CODE);
  }

  // Who teaches what, and where the learner is enrolled: the classrooms screen in one request.
  router.get('/', validate({ query: schemas.listQuery }), async (req, res) => {
    const { user } = authOf(res);
    const learnerId = await learners.learnerId(user, req.query.learnerId);
    // A child never teaches (`requireAdult` below), so their own list is empty anyway.
    const [teaching, enrolled] = await Promise.all([
      learnerId === user.id ? classrooms.listTeaching(user.id) : [],
      classrooms.listEnrolled(learnerId),
    ]);
    res.json({
      teaching: teaching.map(toTeacherClassroom),
      enrolled: enrolled.map(toLearnerClassroom),
    });
  });

  router.post(
    '/',
    requireAdult(CHILD_CANNOT_TEACH),
    validate({ body: schemas.createClassroomBody }),
    async (req, res) => {
      const teacherId = authOf(res).user.id;
      if ((await classrooms.countTeaching(teacherId)) >= schemas.MAX_CLASSROOMS_PER_TEACHER) {
        throw new AppError(409, TOO_MANY_CLASSROOMS);
      }
      const classroom = await withFreshCode((joinCode) =>
        classrooms.create({ ...req.body, teacherId, joinCode }),
      );
      res.status(201).json({ classroom: toTeacherClassroom(classroom) });
    },
  );

  // Before `/:id`, which it would not match anyway (POST), so the order is clear.
  router.post(
    '/join',
    limitPerFamily,
    limitPerIp,
    validate({ body: schemas.joinBody }),
    async (req, res) => {
      const { user } = authOf(res);
      const [learnerId, classroom] = await Promise.all([
        learners.learnerId(user, req.body.learnerId),
        classrooms.findByCode(req.body.code),
      ]);
      if (!classroom) throw new AppError(404, UNKNOWN_CODE);
      if (classroom.teacherId === learnerId) throw new AppError(409, OWN_CLASSROOM);

      const full = classroom.studentCount >= schemas.MAX_STUDENTS_PER_CLASSROOM;
      if (!classroom.joinOpen || full) {
        // Whoever is in already may "join" again; only new learners are turned away.
        const [enrollment] = await classrooms.findEnrollments(classroom.id, [learnerId]);
        if (!enrollment && !classroom.joinOpen) throw new AppError(403, JOIN_CLOSED);
        if (!enrollment) throw new AppError(409, CLASSROOM_FULL);
        res.json({
          classroom: toLearnerClassroom({ ...classroom, joinedAt: enrollment.joinedAt }),
          alreadyJoined: true,
        });
        return;
      }

      const joined = await classrooms.enroll(classroom.id, learnerId, today());
      // The classroom (or the learner) was deleted after we read it.
      if (!joined) throw new AppError(404, UNKNOWN_CODE);
      res.json({
        classroom: toLearnerClassroom({ ...classroom, joinedAt: joined.joinedAt }),
        alreadyJoined: joined.alreadyJoined,
      });
    },
  );

  router.get('/:id', validate({ params: schemas.classroomParams }), async (req, res) => {
    const view = await access.view(authOf(res).user, req.params.id);
    const day = today();
    if (view.role === 'learner') {
      const assignments = await classrooms.listLearnerAssignments(
        view.classroom.id,
        view.learnerId,
      );
      res.json({
        role: 'learner',
        classroom: toLearnerClassroom({ ...view.classroom, joinedAt: view.joinedAt }),
        learnerId: view.learnerId,
        assignments: assignments.map((a) => toLearnerAssignment(a, day)),
      });
      return;
    }
    const [students, assignments] = await Promise.all([
      classrooms.listStudents(view.classroom.id),
      classrooms.listAssignments(view.classroom),
    ]);
    res.json({
      role: 'teacher',
      classroom: toTeacherClassroom(view.classroom),
      students,
      assignments: assignments.map((a) => toTeacherAssignment(a, day)),
    });
  });

  router.patch(
    '/:id',
    validate({ params: schemas.classroomParams, body: schemas.updateClassroomBody }),
    async (req, res) => {
      const { id } = await access.teacher(authOf(res).user, req.params.id);
      const classroom = await classrooms.update(id, req.body);
      if (!classroom) throw new AppError(404, CLASSROOM_NOT_FOUND);
      res.json({ classroom: toTeacherClassroom(classroom) });
    },
  );

  /** A new code; the old one stops working at once. */
  router.post('/:id/code', validate({ params: schemas.classroomParams }), async (req, res) => {
    const { id } = await access.teacher(authOf(res).user, req.params.id);
    const classroom = await withFreshCode((joinCode) => classrooms.setCode(id, joinCode));
    if (!classroom) throw new AppError(404, CLASSROOM_NOT_FOUND);
    res.json({ classroom: toTeacherClassroom(classroom) });
  });

  router.delete('/:id', validate({ params: schemas.classroomParams }), async (req, res) => {
    const { id } = await access.teacher(authOf(res).user, req.params.id);
    if (!(await classrooms.delete(id))) throw new AppError(404, CLASSROOM_NOT_FOUND);
    res.status(204).end();
  });

  // The teacher removes a student, or a learner (or their guardian) leaves.
  router.delete(
    '/:id/students/:learnerId',
    validate({ params: schemas.studentParams }),
    async (req, res) => {
      const { user } = authOf(res);
      const classroom = await access.removal(user, req.params.id, req.params.learnerId);
      if (!(await classrooms.unenroll(classroom.id, req.params.learnerId))) {
        // Someone who does not teach it learns nothing about the classroom from the message.
        const isTeacher = classroom.teacherId === user.id;
        throw new AppError(404, isTeacher ? NOT_IN_CLASSROOM : CLASSROOM_NOT_FOUND);
      }
      res.status(204).end();
    },
  );

  return router;
}
