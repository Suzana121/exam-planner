import type { RequestHandler } from 'express';
import type { z } from 'zod';

interface Schemas<B extends z.ZodType, P extends z.ZodType> {
  body?: B;
  params?: P;
}

/**
 * Parses the request body and route params with zod. On success the parsed (and trimmed or
 * coerced) values replace the raw ones; on failure the ZodError goes to the error handler.
 *
 * The handler is typed with the parsed shapes, so routes read `req.body` without casting.
 */
export function validate<B extends z.ZodType = z.ZodUnknown, P extends z.ZodType = z.ZodUnknown>(
  schemas: Schemas<B, P>,
): RequestHandler<z.output<P>, unknown, z.output<B>> {
  return (req, _res, next) => {
    if (schemas.body) req.body = schemas.body.parse(req.body ?? {});
    if (schemas.params) req.params = schemas.params.parse(req.params);
    next();
  };
}
