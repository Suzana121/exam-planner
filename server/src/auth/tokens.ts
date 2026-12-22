import { jwtVerify, SignJWT } from 'jose';

/**
 * `sub` is the active profile. `familyId` is the guardian (or the adult themself), fixed at
 * sign-in, so profile switching stays inside one family.
 */
export interface SessionClaims {
  sub: string;
  familyId: string;
}

export interface TokenService {
  sign(claims: SessionClaims): Promise<string>;
  /** Returns null for a missing, tampered or expired token. */
  verify(token: string): Promise<SessionClaims | null>;
}

const ALGORITHM = 'HS256';

export function createTokenService(secret: string, maxAgeSeconds: number): TokenService {
  const key = new TextEncoder().encode(secret);

  return {
    sign: ({ sub, familyId }) =>
      new SignJWT({ familyId })
        .setProtectedHeader({ alg: ALGORITHM })
        .setSubject(sub)
        .setIssuedAt()
        .setExpirationTime(`${maxAgeSeconds}s`)
        .sign(key),

    verify: async (token) => {
      try {
        const { payload } = await jwtVerify(token, key, { algorithms: [ALGORITHM] });
        if (typeof payload.sub !== 'string' || typeof payload.familyId !== 'string') return null;
        return { sub: payload.sub, familyId: payload.familyId };
      } catch {
        return null;
      }
    },
  };
}
