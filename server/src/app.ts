import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { requireAuth } from './auth/session.js';
import { errorHandler, notFound } from './http/errors.js';
import { authRouter, type AuthServices } from './routes/auth.js';
import { childrenRouter } from './routes/children.js';
import { healthRouter, type HealthDeps } from './routes/health.js';

/** Everything the routes need from the outside world. Each router takes only its own slice. */
export interface Services {
  health: HealthDeps;
  auth: AuthServices;
}

/**
 * Builds the Express app. Services are injected so tests can run without a database.
 * The client is served same-origin (Vite proxies /api in development), so no CORS is needed.
 */
export function createApp(services: Services): Express {
  const app = express();
  const authenticate = requireAuth(services.auth);

  app.use(helmet());
  app.use(express.json({ limit: '10kb' }));
  app.use(cookieParser());

  app.use('/api/health', healthRouter(services.health));
  app.use('/api/auth', authRouter({ ...services.auth, authenticate }));
  // Routers for signed-in users are mounted behind `authenticate` here, so none can forget it.
  app.use('/api/children', authenticate, childrenRouter(services.auth));

  app.use('/api', notFound);
  app.use(errorHandler);

  return app;
}
