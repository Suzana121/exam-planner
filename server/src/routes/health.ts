import { Router } from 'express';

export interface HealthDeps {
  /** Resolves when the database answers; rejects otherwise. */
  pingDatabase: () => Promise<void>;
}

export function healthRouter({ pingDatabase }: HealthDeps): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    try {
      await pingDatabase();
      res.json({ status: 'ok', database: 'up' });
    } catch {
      res.status(503).json({ status: 'degraded', database: 'down' });
    }
  });

  return router;
}
