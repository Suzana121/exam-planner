import { Router } from 'express';
import { z } from 'zod';
import type { PasswordHasher } from '../auth/passwords.js';
import * as fields from '../auth/schemas.js';
import { authOf, requireGuardian } from '../auth/session.js';
import { AppError } from '../http/errors.js';
import { validate } from '../http/validate.js';
import { toPublicUser, type UserRepository } from '../users/repository.js';

export interface ChildrenDeps {
  users: UserRepository;
  passwords: PasswordHasher;
}

const createBody = z.object({ displayName: fields.displayName, pin: fields.pin });
const childParams = z.object({ id: z.string().min(1) });

/**
 * A guardian manages the child profiles of their family. Every route sees only their own.
 * Mount behind `requireAuth`.
 */
export function childrenRouter({ users, passwords }: ChildrenDeps): Router {
  const router = Router();
  router.use(requireGuardian);

  router.get('/', async (_req, res) => {
    const children = await users.listChildren(authOf(res).user.id);
    res.json({ children: children.map(toPublicUser) });
  });

  router.post('/', validate({ body: createBody }), async (req, res) => {
    const child = await users.createChild({
      parentId: authOf(res).user.id,
      displayName: req.body.displayName,
      passwordHash: await passwords.hash(req.body.pin),
    });
    res.status(201).json({ child: toPublicUser(child) });
  });

  router.delete('/:id', validate({ params: childParams }), async (req, res) => {
    if (!(await users.deleteChild(authOf(res).user.id, req.params.id))) {
      throw new AppError(404, 'הפרופיל הזה לא נמצא. רעננו את הדף כדי לראות את הרשימה העדכנית.');
    }
    res.status(204).end();
  });

  return router;
}
