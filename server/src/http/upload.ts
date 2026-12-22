import type { RequestHandler } from 'express';
import multer, { MulterError } from 'multer';
import { AppError } from './errors.js';

/**
 * Reads a multipart body holding exactly one `file` (and nothing else) into memory, with upload
 * problems turned into errors in the user's words. Only the request can cause them.
 */
export function singleFileUpload(maxMb: number, tooBig: string): RequestHandler {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxMb * 1024 * 1024, files: 1, fields: 0, parts: 1 },
  }).single('file');

  const uploadError = (err: unknown): AppError => {
    // The form parser's own errors: the upload was cut off or malformed.
    if (!(err instanceof MulterError)) {
      return new AppError(400, 'הקובץ לא הגיע בשלמותו. בחרו אותו שוב ונסו שוב.');
    }
    if (err.code === 'LIMIT_FILE_SIZE') return new AppError(413, tooBig);
    return new AppError(400, 'אפשר לשלוח קובץ אחד בלבד. בחרו קובץ אחד ונסו שוב.');
  };

  return (req, res, next) =>
    upload(req, res, (err?: unknown) => next(err ? uploadError(err) : undefined));
}
