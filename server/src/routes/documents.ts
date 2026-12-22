import { Router } from 'express';
import { rateLimit, type Options as RateLimitOptions } from 'express-rate-limit';
import { authOf } from '../auth/session.js';
import { detectCards } from '../exams/import/documents/detect.js';
import { extractDocument, MAX_DOCUMENT_MB } from '../exams/import/documents/index.js';
import type { DocumentReader } from '../exams/import/documents/worker.js';
import { MAX_IMPORT_ROWS } from '../exams/import/plan.js';
import type { CardRepository } from '../exams/repository.js';
import * as schemas from '../exams/schemas.js';
import type { ExamAccess } from '../exams/access.js';
import { AppError } from '../http/errors.js';
import { singleFileUpload } from '../http/upload.js';
import { validate } from '../http/validate.js';

export interface DocumentServices {
  reader: DocumentReader;
  /** Analyses per user; reading a document is the heaviest thing the API does. */
  rateLimit: Pick<RateLimitOptions, 'windowMs' | 'limit'>;
}

export interface DocumentsDeps extends DocumentServices {
  cards: CardRepository;
  access: ExamAccess;
}

const upload = singleFileUpload(
  MAX_DOCUMENT_MB,
  `הקובץ גדול מ-${MAX_DOCUMENT_MB}MB. שמרו רק את העמודים עם החומר למבחן, או חלקו אותו לכמה קבצים.`,
);

const TOO_MANY = 'העליתם הרבה מסמכים בזמן קצר. חכו כמה דקות ונסו שוב.';

/**
 * Reads an uploaded PDF or Word file and suggests cards, at
 * /api/exams/:examId/documents/analyze. Nothing is saved, not even the file: the client sends
 * the chosen cards to the import route. Mount behind `requireAuth`, before the JSON parser.
 */
export function documentsRouter({
  cards,
  access,
  reader,
  rateLimit: limits,
}: DocumentsDeps): Router {
  const router = Router({ mergeParams: true });
  const limitAnalyses = rateLimit({
    ...limits,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (_req, res) => authOf(res).user.id,
    message: { error: TOO_MANY },
  });

  router.post(
    '/analyze',
    validate({ params: schemas.examParams }),
    // Access first, so nobody makes the server read an upload for an exam they cannot open.
    async (req, res, next) => {
      await access.exam(authOf(res).user, req.params.examId);
      next();
    },
    limitAnalyses,
    (req, res, next) => {
      if (!req.is('multipart/form-data')) {
        next(new AppError(415, 'שלחו קובץ PDF או Word. רעננו את הדף ונסו שוב.'));
        return;
      }
      upload(req, res, next);
    },
    async (req, res) => {
      if (!req.file) throw new AppError(400, 'לא נבחר קובץ. בחרו קובץ PDF או Word ונסו שוב.');
      // The exam's cards are only needed for dedupe, so they load while the file is read.
      const [{ blocks, warnings }, existing] = await Promise.all([
        extractDocument(req.file.buffer, req.file.originalname, reader),
        cards.listByExam(req.params.examId),
      ]);
      const detection = detectCards(blocks, existing);
      if (detection.alreadyInExam > 0) {
        warnings.push(
          detection.alreadyInExam === 1
            ? 'הגדרה אחת כבר קיימת במבחן, ולכן לא הוצעה שוב.'
            : `${detection.alreadyInExam} הגדרות כבר קיימות במבחן, ולכן לא הוצעו שוב.`,
        );
      }
      if (detection.cut) {
        warnings.push(
          `נמצאו יותר מ-${MAX_IMPORT_ROWS.toLocaleString('en')} הגדרות; מוצגות הראשונות. אפשר לחלק את המסמך לכמה קבצים.`,
        );
      }
      res.json({ blocks, suggestions: detection.suggestions, warnings });
    },
  );

  return router;
}
