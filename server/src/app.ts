import express, { type ErrorRequestHandler, type Express } from 'express';
import helmet from 'helmet';
import { healthRouter, type HealthDeps } from './routes/health.js';

/** Everything the routes need from the outside world. Each router takes only its own slice. */
export interface Services {
  health: HealthDeps;
}

/**
 * Builds the Express app. Services are injected so tests can run without a database.
 * The client is served same-origin (Vite proxies /api in development), so no CORS is needed.
 */
export function createApp(services: Services): Express {
  const app = express();

  app.use(helmet());

  app.use('/api/health', healthRouter(services.health));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on the server' });
  };
  app.use(errorHandler);

  return app;
}
