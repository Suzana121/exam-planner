import { AppError } from '../http/errors.js';
import type { LearnerAccess } from '../users/access.js';
import type { User } from '../users/repository.js';
import type { Classroom, ClassroomRepository } from './repository.js';

// "Not found" also for classrooms the viewer may not see, so ids reveal nothing.
export const CLASSROOM_NOT_FOUND = 'הכיתה הזאת לא נמצאה. חזרו לרשימת הכיתות ובחרו אותה משם.';

export type ClassroomView =
  | { role: 'teacher'; classroom: Classroom }
  /** `learnerId` is who is enrolled: the viewer, or the guardian's child. */
  | { role: 'learner'; classroom: Classroom; learnerId: string; joinedAt: Date };

/**
 * Only a classroom's teacher (`teacherId`) manages it. Its learners, and their guardians, see
 * what a learner sees. Permissions never read `accountType`.
 */
export function createClassroomAccess({
  classrooms,
  learners,
}: {
  classrooms: ClassroomRepository;
  learners: LearnerAccess;
}) {
  async function find(id: string): Promise<Classroom> {
    const classroom = await classrooms.findById(id);
    if (!classroom) throw new AppError(404, CLASSROOM_NOT_FOUND);
    return classroom;
  }

  return {
    /** The classroom, if the viewer teaches it. */
    async teacher(viewer: User, id: string): Promise<Classroom> {
      const classroom = await find(id);
      if (classroom.teacherId !== viewer.id) throw new AppError(404, CLASSROOM_NOT_FOUND);
      return classroom;
    },

    /**
     * How the viewer sees the classroom: as its teacher, or as a learner (enrolled themselves,
     * or through one of their children). Three queries at most, however many children; the
     * classroom and the family are read in parallel.
     */
    async view(viewer: User, id: string): Promise<ClassroomView> {
      const [classroom, learnerIds] = await Promise.all([find(id), learners.managedIds(viewer)]);
      if (classroom.teacherId === viewer.id) return { role: 'teacher', classroom };

      const found = await classrooms.findEnrollments(id, learnerIds);
      // The viewer's own enrollment first, then the oldest child's: `learnerIds` is in that order.
      const enrollment = learnerIds
        .map((learnerId) => found.find((e) => e.learnerId === learnerId))
        .find((e) => e !== undefined);
      if (!enrollment) throw new AppError(404, CLASSROOM_NOT_FOUND);
      return { role: 'learner', classroom, ...enrollment };
    },

    /**
     * The classroom, if the viewer may take this learner out of it: its teacher (removing a
     * student), or whoever may act for the learner (leaving).
     */
    async removal(viewer: User, id: string, learnerId: string): Promise<Classroom> {
      const [classroom, mayAct] = await Promise.all([
        find(id),
        learners.canManage(viewer, learnerId),
      ]);
      if (classroom.teacherId !== viewer.id && !mayAct) {
        throw new AppError(404, CLASSROOM_NOT_FOUND);
      }
      return classroom;
    },
  };
}

export type ClassroomAccess = ReturnType<typeof createClassroomAccess>;
