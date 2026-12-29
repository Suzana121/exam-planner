# Auth and API conventions (stage 2)

- **Errors:** every API error is `{ error: string }` in plain Hebrew that says how to fix it; the
  client shows it as is. Throw `AppError(status, message)` from routes; zod schemas carry Hebrew
  messages (`server/src/auth/schemas.ts`); `http/errors.ts` maps AppError, ZodError and body-parser
  errors, anything else is a logged 500.
- **Validation:** `validate({ body, params })` from `http/validate.ts`; handlers read typed `req.body`.
- **Session:** JWT (jose, HS256, 7 days) in an httpOnly, SameSite=Lax `session` cookie, Secure when
  `NODE_ENV=production`. Claims `{ sub: activeProfileId, familyId: guardianId }`. `requireAuth`
  reloads the user on every request (deleted profiles lose access at once) and sets
  `res.locals.auth`; read it with `authOf(res)`. `requireGuardian` blocks child profiles.
  Protected routers are mounted behind `authenticate` in `createApp`, not inside the router.
- **Profiles:** a child unlocks with a 4-digit PIN (bcrypt hash in `passwordHash`); going back to
  the guardian needs the guardian password. `/switch` is limited per family, `/login` and
  `/register` per IP; only failures count. Every such limiter is `failureLimiter({ windowMs, limit,
  key: 'ip' | 'family', counts? })` in `http/rateLimit.ts` (owns `TOO_MANY_TRIES`, the headers).
- **Tests:** route tests use `createTestServices()` (in-memory `UserRepository`, real bcrypt at
  cost 4, real JWTs). The Prisma repository has its own tests against `exam_planner_test`.
  Any new repository method goes in both implementations.
- **Client:** `apiFetch` (same-origin, cookie, throws `ApiError`, a 401 signs the app out);
  `AuthProvider` renders after the first `/me`; guards in `auth/guards.tsx`; forms use
  `useFormAction` (React 19 actions) and the `Field` / `PinField` components.
- **Before deploy (stage 7):** set `trust proxy` so rate limits see real IPs; make the Secure
  cookie not depend on NODE_ENV alone; consider server-side session revocation on logout; check
  the `Origin` header on the multipart card import (SameSite=Lax alone lets a same-site form post).
