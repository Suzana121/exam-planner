import express, { Router, type RequestHandler } from 'express';
import multer, { MulterError } from 'multer';
import { z } from 'zod';
import { authOf } from '../auth/session.js';
import { EXAM_NOT_FOUND } from '../exams/access.js';
import { planImport, type ImportPreview, type RawRow } from '../exams/import/plan.js';
import { parseSpreadsheet } from '../exams/import/spreadsheet.js';
import { parsePastedText } from '../exams/import/text.js';
import type { CardText } from '../exams/repository.js';
import * as schemas from '../exams/schemas.js';
import { AppError } from '../http/errors.js';
import { validate } from '../http/validate.js';
import type { CardsDeps } from './cards.js';

const MAX_UPLOAD_MB = 1;
const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

const MISSING_TEXT = 'לא הודבק טקסט. הדביקו שורות בצורה "מושג – הגדרה" ונסו שוב.';
const textBody = z.object({
  text: z.string({ error: MISSING_TEXT }).refine((text) => text.trim() !== '', MISSING_TEXT),
});
const query = z.object({ dryRun: z.enum(['true', 'false']).optional() });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 0, parts: 1 },
}).single('file');

/** Upload problems, in the user's words. Only the request can cause them. */
function uploadError(err: unknown): AppError {
  if (!(err instanceof MulterError)) {
    // The form parser's own errors: the upload was cut off or malformed.
    return new AppError(400, 'הקובץ לא הגיע בשלמותו. בחרו אותו שוב ונסו שוב.');
  }
  if (err.code === 'LIMIT_FILE_SIZE') {
    return new AppError(
      413,
      `הקובץ גדול מ-${MAX_UPLOAD_MB}MB. השאירו בו רק את המושגים וההגדרות, או חלקו אותו לשניים.`,
    );
  }
  return new AppError(400, 'אפשר לשלוח קובץ אחד בלבד. בחרו קובץ אחד ונסו שוב.');
}

const json = express.json({ limit: MAX_UPLOAD_BYTES });

/** A JSON body (pasted text) or a multipart upload with one `file`; nothing else. */
const parseBody: RequestHandler = (req, res, next) => {
  if (req.is('application/json')) return json(req, res, next);
  if (req.is('multipart/form-data')) {
    return upload(req, res, (err?: unknown) => next(err ? uploadError(err) : undefined));
  }
  next(new AppError(415, 'שלחו קובץ או טקסט מודבק. רעננו את הדף ונסו שוב.'));
};

function rowsOf(req: express.Request): RawRow[] {
  if (req.file) return parseSpreadsheet(req.file.buffer, req.file.originalname);
  if (req.is('multipart/form-data')) {
    throw new AppError(400, 'לא נבחר קובץ. בחרו קובץ CSV או Excel ונסו שוב.');
  }
  return parsePastedText(textBody.parse(req.body).text);
}

/**
 * Adds many cards at once, at /api/exams/:examId/cards/import. With `?dryRun=true` it only
 * answers what would be added; without it, it saves the valid rows in one transaction.
 *
 * Takes bodies up to 1 MB, so createApp mounts it before the global 10 kB JSON parser.
 * Mount behind `requireAuth`.
 */
export function cardImportRouter({ cards, access }: CardsDeps): Router {
  const router = Router({ mergeParams: true });

  router.post(
    '/',
    validate({ params: schemas.examParams, query }),
    // Access first, so nobody makes the server read a 1 MB upload for an exam they cannot open.
    async (req, res, next) => {
      await access.exam(authOf(res).user, req.params.examId);
      next();
    },
    parseBody,
    async (req, res) => {
      const { examId } = req.params;
      const rows = rowsOf(req);
      const plan = (existing: CardText[]) =>
        planImport(rows, existing, schemas.MAX_CARDS_PER_EXAM - existing.length);

      if (req.query.dryRun === 'true') {
        res.json(plan(await cards.listByExam(examId)));
        return;
      }

      let preview: ImportPreview | undefined;
      const added = await cards.addMany(examId, (existing) => {
        preview = plan(existing);
        return preview.cards;
      });
      if (added === null) throw new AppError(404, EXAM_NOT_FOUND);
      res.status(201).json({ ...preview, added });
    },
  );

  return router;
}
