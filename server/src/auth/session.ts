import type { CookieOptions, RequestHandler, Response } from 'express';
import type { Exam } from '../exams/repository.js';
import { AppError } from '../http/errors.js';
import { familyIdOf, isChild, type User, type UserRepository } from '../users/repository.js';
import type { TokenService } from './tokens.js';

export const SESSION_COOKIE = 'session';
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

/** The signed-in profile and the family it belongs to. Set by `requireAuth`. */
export interface AuthContext {
  user: User;
  familyId: string;
}

declare global {
  // Declaration merging is how Express types res.locals; a namespace is required here.
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Locals {
      auth?: AuthContext;
      /** The exam whose cards may be changed. Set by `requireDeckAccess`. */
      deckExam?: Exam;
    }
  }
}

export interface SessionCookie {
  set(res: Response, token: string): void;
  clear(res: Response): void;
}

/**
 * httpOnly keeps the token away from page scripts. SameSite=Lax stops other sites from sending
 * it with their POSTs, which (with JSON bodies) is our CSRF protection. The card import also
 * takes multipart uploads, which a form on a same-site subdomain could send; before deploy,
 * check the Origin header there (see CLAUDE.md, stage 7).
 */
export function createSessionCookie({ secure }: { secure: boolean }): SessionCookie {
  const options: CookieOptions = { httpOnly: true, sameSite: 'lax', secure, path: '/' };
  return {
    set: (res, token) =>
      res.cookie(SESSION_COOKIE, token, { ...options, maxAge: SESSION_MAX_AGE_SECONDS * 1000 }),
    // Clearing only works with the same options the cookie was set with.
    clear: (res) => res.clearCookie(SESSION_COOKIE, options),
  };
}

const SIGNED_OUT = 'צריך להתחבר כדי להמשיך. היכנסו לחשבון ונסו שוב.';

/**
 * Lets the request through only with a valid session cookie. The user is reloaded on every
 * request, so a deleted profile loses access at once instead of when its token expires.
 */
export function requireAuth({
  users,
  tokens,
}: {
  users: UserRepository;
  tokens: TokenService;
}): RequestHandler {
  return async (req, res, next) => {
    const token: unknown = req.cookies?.[SESSION_COOKIE];
    const claims = typeof token === 'string' ? await tokens.verify(token) : null;
    const user = claims ? await users.findById(claims.sub) : null;
    if (!claims || !user || familyIdOf(user) !== claims.familyId) {
      throw new AppError(401, SIGNED_OUT);
    }
    res.locals.auth = { user, familyId: claims.familyId };
    next();
  };
}

/** Reads the context `requireAuth` set. Using it on an unprotected route is a programming error. */
export function authOf(res: Response): AuthContext {
  if (!res.locals.auth) throw new Error('authOf() used on a route without requireAuth');
  return res.locals.auth;
}

/** Lets only adults through (not a child profile), with `message` for a child. */
export function requireAdult(message: string): RequestHandler {
  return (_req, res, next) => {
    if (isChild(authOf(res).user)) throw new AppError(403, message);
    next();
  };
}

/**
 * Child profiles study; any adult account manages its family, whatever its `accountType`
 * (a student or teacher may still add child profiles).
 */
export const requireGuardian = requireAdult(
  'רק ההורה יכול לנהל פרופילים. עברו לפרופיל ההורה ונסו שוב.',
);
