import { describe, expect, it } from 'vitest';
import {
  isJoinCode,
  JOIN_ALPHABET,
  JOIN_CODE_LENGTH,
  normalizeJoinCode,
  randomJoinCode,
} from './joinCode.js';

describe('join codes', () => {
  it('leaves out the characters that look alike', () => {
    expect(JOIN_ALPHABET).toHaveLength(32);
    for (const lookAlike of ['0', 'O', '1', 'I']) expect(JOIN_ALPHABET).not.toContain(lookAlike);
    expect(new Set(JOIN_ALPHABET).size).toBe(JOIN_ALPHABET.length);
  });

  it('normalizes what people type or paste', () => {
    expect(normalizeJoinCode(' k7m-2qx ')).toBe('K7M2QX');
    expect(normalizeJoinCode('K7M 2QX')).toBe('K7M2QX');
    expect(normalizeJoinCode('K7M\u00a02QX')).toBe('K7M2QX'); // a non-breaking space
    expect(normalizeJoinCode('K7M\u20132QX')).toBe('K7M2QX'); // an en dash
  });

  it('does not map look-alikes, so they fail validation', () => {
    expect(isJoinCode(normalizeJoinCode('k0m2qx'))).toBe(false);
    expect(isJoinCode('K7M2QX')).toBe(true);
    expect(isJoinCode('K7M2Q')).toBe(false);
    expect(isJoinCode('K7M2QXA')).toBe(false);
    expect(isJoinCode('קוד123')).toBe(false);
  });

  it('builds codes from the alphabet with the given source of randomness', () => {
    let next = 0;
    const code = randomJoinCode(() => next++);

    expect(code).toBe(JOIN_ALPHABET.slice(0, JOIN_CODE_LENGTH));
    expect(randomJoinCode(() => JOIN_ALPHABET.length - 1)).toBe('999999');
  });

  it('makes valid codes with crypto by default', () => {
    for (let i = 0; i < 50; i++) expect(isJoinCode(randomJoinCode())).toBe(true);
  });
});
