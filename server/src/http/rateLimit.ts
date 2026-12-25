import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { authOf } from '../auth/session.js';

export interface RateLimitOptions {
  windowMs: number;
  /** Failed attempts allowed per key (an IP or a family) in the window. */
  limit: number;
}

/** The 429 message of every limiter that counts failed attempts. */
export const TOO_MANY_TRIES = 'היו יותר מדי ניסיונות. חכו רבע שעה ונסו שוב.';

export interface FailureLimiterOptions extends RateLimitOptions {
  /**
   * Whom the attempts are counted for: the client's IP, or the signed-in family (mount behind
   * `requireAuth`). A home network puts every family device behind one IP, so a child guessing
   * must not lock out the rest of the network.
   */
  key: 'ip' | 'family';
  /** Which response statuses count. By default every failed (4xx or 5xx) response does. */
  counts?: (status: number) => boolean;
}

/** Limits failed attempts (wrong passwords, PINs, codes); successful requests never count. */
export function failureLimiter({
  windowMs,
  limit,
  key,
  counts,
}: FailureLimiterOptions): RequestHandler {
  return rateLimit({
    windowMs,
    limit,
    skipSuccessfulRequests: true,
    ...(counts && { requestWasSuccessful: (_req, res) => !counts(res.statusCode) }),
    ...(key === 'family' && { keyGenerator: (_req, res) => authOf(res).familyId }),
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: TOO_MANY_TRIES },
  });
}
