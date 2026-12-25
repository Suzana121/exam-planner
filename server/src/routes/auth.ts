import { Router, type RequestHandler, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import type { PasswordHasher } from '../auth/passwords.js';
import * as fields from '../auth/schemas.js';
import { authOf, type SessionCookie } from '../auth/session.js';
import type { TokenService } from '../auth/tokens.js';
import { AppError } from '../http/errors.js';
import { validate } from '../http/validate.js';
import {
  familyIdOf,
  isChild,
  toPublicUser,
  type PublicUser,
  type User,
  type UserRepository,
} from '../users/repository.js';

export interface RateLimitOptions {
  windowMs: number;
  /** Failed attempts allowed per IP in the window. Successful ones do not count. */
  limit: number;
}

/** What the outside world provides for accounts and sessions. */
export interface AuthServices {
  users: UserRepository;
  passwords: PasswordHasher;
  tokens: TokenService;
  cookie: SessionCookie;
  rateLimit: RateLimitOptions;
}

export interface AuthDeps extends AuthServices {
  /** `requireAuth`, built once in createApp and shared with other routers. */
  authenticate: RequestHandler;
}

/** The body of every response that describes a session: who is active, and who can switch in. */
export interface SessionBody {
  user: PublicUser;
  /** The guardian first, then the children, oldest first. */
  profiles: PublicUser[];
}

// accountType first: the sign-up screen asks it first, so its message is the one shown first.
const registerBody = z.object({
  accountType: fields.accountType,
  email: fields.email,
  password: fields.newPassword,
  displayName: fields.displayName,
});
const updateMeBody = z.object({ accountType: fields.accountType });
const loginBody = z.object({ email: fields.email, password: fields.secret });
const switchBody = z.object({ userId: fields.userId, secret: fields.secret });

const WRONG_LOGIN = 'המייל או הסיסמה לא נכונים. בדקו אותם ונסו שוב.';
const TOO_MANY_TRIES = 'היו יותר מדי ניסיונות. חכו רבע שעה ונסו שוב.';

export function authRouter(deps: AuthDeps): Router {
  const { users, passwords, tokens, cookie, authenticate } = deps;
  const router = Router();

  const limiterOptions = {
    ...deps.rateLimit,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: TOO_MANY_TRIES },
  } as const;
  /** Failed sign-ins and sign-ups, per IP. */
  const limitSignInFailures = rateLimit(limiterOptions);
  /**
   * Wrong PINs and passwords on profile switch, per family. A home network puts every family
   * device behind one IP, so a child guessing a PIN must not lock the guardian out of /login.
   */
  const limitSwitchFailures = rateLimit({
    ...limiterOptions,
    keyGenerator: (_req, res) => authOf(res).familyId,
  });

  async function describeSession(user: User): Promise<SessionBody> {
    const family = await users.listFamily(familyIdOf(user));
    return { user: toPublicUser(user), profiles: family.map(toPublicUser) };
  }

  async function startSession(res: Response, user: User, familyId: string): Promise<void> {
    cookie.set(res, await tokens.sign({ sub: user.id, familyId }));
  }

  router.post(
    '/register',
    limitSignInFailures,
    validate({ body: registerBody }),
    async (req, res) => {
      const { email, password, displayName, accountType } = req.body;
      const user = await users.createAdult({
        email,
        displayName,
        accountType,
        passwordHash: await passwords.hash(password),
      });
      if (!user) {
        throw new AppError(409, 'כבר יש חשבון עם המייל הזה. היכנסו לחשבון במקום להירשם.');
      }
      await startSession(res, user, user.id);
      res.status(201).json(await describeSession(user));
    },
  );

  router.post('/login', limitSignInFailures, validate({ body: loginBody }), async (req, res) => {
    const { email, password } = req.body;
    const user = await users.findByEmail(email);
    const ok = user
      ? await passwords.verify(password, user.passwordHash)
      : await passwords.verifyNothing(password);
    if (!user || !ok) throw new AppError(401, WRONG_LOGIN);

    await startSession(res, user, familyIdOf(user));
    res.json(await describeSession(user));
  });

  router.post('/logout', (_req, res) => {
    cookie.clear(res);
    res.status(204).end();
  });

  router.get('/me', authenticate, async (_req, res) => {
    res.json(await describeSession(authOf(res).user));
  });

  /** An adult changes their account type. A child profile stays a pupil. */
  router.patch('/me', authenticate, validate({ body: updateMeBody }), async (req, res) => {
    const { user } = authOf(res);
    if (isChild(user)) {
      throw new AppError(403, 'בפרופיל של ילד אי אפשר לשנות את סוג החשבון. ההורה יכול לעזור.');
    }
    const updated = await users.setAccountType(user.id, req.body.accountType);
    if (!updated) throw new AppError(401, 'החשבון לא נמצא. היכנסו שוב ונסו שוב.');
    res.json(await describeSession(updated));
  });

  /**
   * Hands the shared family device to another profile. A child unlocks with their PIN; going
   * back to the guardian takes the guardian's password, so a child cannot manage the family.
   */
  router.post(
    '/switch',
    authenticate,
    limitSwitchFailures,
    validate({ body: switchBody }),
    async (req, res) => {
      const { familyId, user: current } = authOf(res);
      const { userId, secret } = req.body;

      const target = userId === current.id ? current : await users.findById(userId);
      if (!target || familyIdOf(target) !== familyId) {
        throw new AppError(404, 'הפרופיל הזה לא נמצא במשפחה שלכם. בחרו פרופיל מהרשימה.');
      }
      if (!(await passwords.verify(secret, target.passwordHash))) {
        throw new AppError(
          403,
          isChild(target) ? 'הקוד לא נכון. נסו שוב.' : 'הסיסמה לא נכונה. נסו שוב.',
        );
      }

      await startSession(res, target, familyId);
      res.json(await describeSession(target));
    },
  );

  return router;
}
