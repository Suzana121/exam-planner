import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';

/**
 * An error the client caused and can fix. The message is shown to the user as is,
 * so it is written in plain Hebrew and says how to fix the problem.
 */
export class AppError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const notFound: RequestHandler = () => {
  throw new AppError(404, 'הכתובת הזאת לא קיימת בשרת.');
};

/**
 * body-parser (and other http-errors users) mark errors the client caused with
 * `expose: true` and a 4xx `status`. Their English text is not for users, so it is replaced.
 */
interface ClientHttpError {
  status: number;
  type?: string;
}

function isClientHttpError(err: unknown): err is ClientHttpError {
  return (
    typeof err === 'object' &&
    err !== null &&
    'expose' in err &&
    err.expose === true &&
    'status' in err &&
    typeof err.status === 'number'
  );
}

function clientHttpMessage({ status, type }: ClientHttpError): string {
  if (status === 413) return 'הבקשה גדולה מדי. קצרו את הטקסט ונסו שוב.';
  if (type === 'entity.parse.failed') return 'הבקשה הגיעה בפורמט לא תקין. רעננו את הדף ונסו שוב.';
  return 'הבקשה לא תקינה. רעננו את הדף ונסו שוב.';
}

/** The single place that turns errors into `{ error }` JSON responses. */
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  if (err instanceof ZodError) {
    // Schemas carry Hebrew messages; showing the first problem keeps the hint short.
    res.status(400).json({ error: err.issues[0]?.message ?? 'חלק מהפרטים חסרים או לא תקינים.' });
    return;
  }
  if (isClientHttpError(err)) {
    res.status(err.status).json({ error: clientHttpMessage(err) });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'משהו השתבש בשרת. נסו שוב בעוד רגע.' });
};
