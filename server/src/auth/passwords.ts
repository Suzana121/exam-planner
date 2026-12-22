import bcrypt from 'bcryptjs';

/** Hashes and checks secrets: adult passwords and child PINs alike. */
export interface PasswordHasher {
  hash(secret: string): Promise<string>;
  verify(secret: string, hash: string): Promise<boolean>;
  /**
   * Burns the same time as a real verify. Called when there is no user to check against,
   * so response time does not reveal whether an email is registered.
   */
  verifyNothing(secret: string): Promise<false>;
}

/** `rounds` is the bcrypt cost: 12 in production, the minimum (4) keeps tests fast. */
export function createPasswordHasher(rounds: number): PasswordHasher {
  // Made on first use, so startup does not block on a cost-12 hash.
  let dummyHash: Promise<string> | undefined;

  return {
    hash: (secret) => bcrypt.hash(secret, rounds),
    verify: (secret, hash) => bcrypt.compare(secret, hash),
    verifyNothing: async (secret) => {
      dummyHash ??= bcrypt.hash('not-a-real-password', rounds);
      await bcrypt.compare(secret, await dummyHash);
      return false;
    },
  };
}
