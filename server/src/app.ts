import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { requireAuth } from './auth/session.js';
import type { CalendarDay } from './calendar/day.js';
import { createExamAccess } from './exams/access.js';
import type { CardRepository, ExamRepository } from './exams/repository.js';
import { errorHandler, notFound } from './http/errors.js';
import type { ProgressRepository } from './study/repository.js';
import { authRouter, type AuthServices } from './routes/auth.js';
import { cardImportRouter } from './routes/cardImport.js';
import { cardsRouter } from './routes/cards.js';
import { documentsRouter, type DocumentServices } from './routes/documents.js';
import { childrenRouter } from './routes/children.js';
import { classroomsRouter, type ClassroomServices } from './routes/classrooms.js';
import { examsRouter } from './routes/exams.js';
import { healthRouter, type HealthDeps } from './routes/health.js';
import { overviewRouter } from './routes/overview.js';
import { studyRouter } from './routes/study.js';
import { createLearnerAccess } from './users/access.js';

export interface StudyServices {
  exams: ExamRepository;
  cards: CardRepository;
  progress: ProgressRepository;
  /** Today in the app's time zone (APP_TIMEZONE). */
  today: () => CalendarDay;
}

/** Everything the routes need from the outside world. Each router takes only its own slice. */
export interface Services {
  health: HealthDeps;
  auth: AuthServices;
  study: StudyServices;
  documents: DocumentServices;
  classrooms: ClassroomServices;
}

/**
 * Builds the Express app. Services are injected so tests can run without a database.
 * The client is served same-origin (Vite proxies /api in development), so no CORS is needed.
 */
export function createApp(services: Services): Express {
  const app = express();
  const authenticate = requireAuth(services.auth);
  const { exams, cards, progress, today } = services.study;
  // Who may act for a learner: one instance, shared by exams and classrooms.
  const learners = createLearnerAccess(services.auth.users);
  const access = createExamAccess({ exams, learners });

  app.use(helmet());
  app.use(cookieParser());
  // Imports take files and long pasted lists, so they parse their own bodies (up to 1 MB)
  // and are mounted before the small JSON limit that every other route gets.
  app.use('/api/exams/:examId/cards/import', authenticate, cardImportRouter({ cards, access }));
  // Documents (up to 10 MB) are uploads too; nothing in them is stored.
  app.use(
    '/api/exams/:examId/documents',
    authenticate,
    documentsRouter({ cards, access, ...services.documents }),
  );
  app.use(express.json({ limit: '10kb' }));

  app.use('/api/health', healthRouter(services.health));
  app.use('/api/auth', authRouter({ ...services.auth, authenticate }));
  // Routers for signed-in users are mounted behind `authenticate` here, so none can forget it.
  app.use('/api/children', authenticate, childrenRouter(services.auth));
  app.use('/api/exams/:examId/cards', authenticate, cardsRouter({ cards, access }));
  app.use(
    '/api/exams',
    authenticate,
    studyRouter({ cards, progress, access, today }),
    examsRouter({ exams, progress, access, today }),
  );
  app.use(
    '/api/overview',
    authenticate,
    overviewRouter({ users: services.auth.users, exams, progress, today }),
  );
  app.use(
    '/api/classrooms',
    authenticate,
    classroomsRouter({
      ...services.classrooms,
      learners,
      exams: access,
      cards,
      study: { exams, progress },
      today,
    }),
  );

  app.use('/api', notFound);
  app.use(errorHandler);

  return app;
}
