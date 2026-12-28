import { AppError } from '../http/errors.js';
import { isChild, type User, type UserRepository } from './repository.js';

const LEARNER_NOT_FOUND = 'הפרופיל הזה לא נמצא. בחרו פרופיל מהמשפחה שלכם.';

/**
 * Who may act for a learner: the learner, and the learner's guardian. A child never reaches a
 * sibling; a guardian never reaches another family. The one definition, shared by exams and
 * classrooms: build it once in `createApp`.
 */
export function createLearnerAccess(users: UserRepository) {
  /** The learners the viewer may act for: themselves first, then their children, oldest first. */
  async function managedIds(viewer: User): Promise<string[]> {
    if (isChild(viewer)) return [viewer.id];
    const children = await users.listChildren(viewer.id);
    return [viewer.id, ...children.map((child) => child.id)];
  }

  async function canManage(viewer: User, learnerId: string): Promise<boolean> {
    return learnerId === viewer.id || (await managedIds(viewer)).includes(learnerId);
  }

  return {
    managedIds,
    canManage,

    /** The learner a request is about: the viewer, unless they name their child. */
    async learnerId(viewer: User, requested: string | undefined): Promise<string> {
      const learnerId = requested ?? viewer.id;
      if (!(await canManage(viewer, learnerId))) throw new AppError(404, LEARNER_NOT_FOUND);
      return learnerId;
    },
  };
}

export type LearnerAccess = ReturnType<typeof createLearnerAccess>;
