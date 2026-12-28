import { randomInt } from 'node:crypto';

/** No 0/O or 1/I, so a code read aloud or off a board is not mistyped. 32^6 ≈ 1.07e9 codes. */
export const JOIN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const JOIN_CODE_LENGTH = 6;

const JOIN_CODE = new RegExp(`^[${JOIN_ALPHABET}]{${JOIN_CODE_LENGTH}}$`);
// Spaces of any kind and the dashes people type or paste ("K7M-2QX", "k7m 2qx").
const SEPARATORS = /[\s\-\u2010-\u2015\u2212]/g;

/** What a learner typed, as a code: no spaces or dashes, uppercase. Look-alikes are not mapped. */
export function normalizeJoinCode(input: string): string {
  return input.replace(SEPARATORS, '').toUpperCase();
}

export function isJoinCode(value: string): boolean {
  return JOIN_CODE.test(value);
}

/** A fresh code. `pick(n)` returns an integer in [0, n); crypto.randomInt by default. */
export function randomJoinCode(pick: (n: number) => number = randomInt): string {
  let code = '';
  for (let i = 0; i < JOIN_CODE_LENGTH; i++) code += JOIN_ALPHABET[pick(JOIN_ALPHABET.length)];
  return code;
}
