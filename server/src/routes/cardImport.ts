import express, { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { authOf } from '../auth/session.js';
import { EXAM_NOT_FOUND } from '../exams/access.js';
import {
  MAX_IMPORT_ROWS,
  planImport,
  tooManyRows,
  type ImportPreview,
  type RawRow,
} from '../exams/import/plan.js';
import { parseSpreadsheet } from '../exams/import/spreadsheet.js';
import { parsePastedText } from '../exams/import/text.js';
import type { CardText } from '../exams/repository.js';
import * as schemas from '../exams/schemas.js';
import { AppError } from '../http/errors.js';
import { singleFileUpload } from '../http/upload.js';
import { validate } from '../http/validate.js';
import type { CardsDeps } from './cards.js';

const MAX_UPLOAD_MB = 1;
const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

const MISSING_TEXT = 'לא הודבק טקסט. הדביקו שורות בצורה "מושג – הגדרה" ונסו שוב.';
const textBody = z.object({
  text: z.string({ error: MISSING_TEXT }).refine((text) => text.trim() !== '', MISSING_TEXT),
});
const NO_CARDS = 'לא נבחרו כרטיסיות. סמנו לפחות כרטיסייה אחת ונסו שוב.';
/** Cards chosen and edited on the client, e.g. from a document. Same checks as one card. */
const cardsBody = z.object({
  cards: z
    .array(z.object({ front: schemas.front, back: schemas.back }), { error: NO_CARDS })
    .min(1, NO_CARDS)
    .max(MAX_IMPORT_ROWS, tooManyRows().message),
});
const query = z.object({ dryRun: z.enum(['true', 'false']).optional() });

const upload = singleFileUpload(
  MAX_UPLOAD_MB,
  `הקובץ גדול מ-${MAX_UPLOAD_MB}MB. השאירו בו רק את המושגים וההגדרות, או חלקו אותו לשניים.`,
);

const json = express.json({ limit: MAX_UPLOAD_BYTES });

/** A JSON body (pasted text or chosen cards) or a multipart upload with one `file`. */
const parseBody: RequestHandler = (req, res, next) => {
  if (req.is('application/json')) return json(req, res, next);
  if (req.is('multipart/form-data')) {
    return upload(req, res, next);
  }
  next(new AppError(415, 'שלחו קובץ או טקסט מודבק. רעננו את הדף ונסו שוב.'));
};

function rowsOf(req: express.Request): RawRow[] {
  if (req.file) return parseSpreadsheet(req.file.buffer, req.file.originalname);
  if (req.is('multipart/form-data')) {
    throw new AppError(400, 'לא נבחר קובץ. בחרו קובץ CSV או Excel ונסו שוב.');
  }
  if (req.body && typeof req.body === 'object' && 'cards' in req.body) {
    // Row numbers count the cards as listed, so a problem points at the right one.
    return cardsBody.parse(req.body).cards.map((card, index) => ({ row: index + 1, ...card }));
  }
  return parsePastedText(textBody.parse(req.body).text);
}

/**
 * Adds many cards at once, at /api/exams/:examId/cards/import: from pasted text `{ text }`,
 * chosen cards `{ cards: [{ front, back }] }`, or a spreadsheet. With `?dryRun=true` it only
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
