import { describe, expect, it } from 'vitest';
import { returnPathOf, safeReturnPath } from './returnPath';

describe('safeReturnPath', () => {
  it('keeps a path on this site, with its query', () => {
    expect(safeReturnPath('/join?code=K7M2QX')).toBe('/join?code=K7M2QX');
    expect(safeReturnPath('/exams/abc/practice')).toBe('/exams/abc/practice');
    expect(safeReturnPath('/')).toBe('/');
  });

  it('refuses anything that could lead to another site', () => {
    expect(safeReturnPath('//evil.example/join')).toBeNull();
    expect(safeReturnPath('/\\evil.example')).toBeNull();
    expect(safeReturnPath('https://evil.example')).toBeNull();
    expect(safeReturnPath('javascript:alert(1)')).toBeNull();
    expect(safeReturnPath('join')).toBeNull();
    expect(safeReturnPath('/\t/evil.example')).toBeNull();
    expect(safeReturnPath('/x\n')).toBeNull();
  });

  it('refuses the sign-in pages themselves, and non-strings', () => {
    expect(safeReturnPath('/login')).toBeNull();
    expect(safeReturnPath('/register?x=1')).toBeNull();
    expect(safeReturnPath(undefined)).toBeNull();
    expect(safeReturnPath(42)).toBeNull();
    expect(safeReturnPath(`/${'a'.repeat(3000)}`)).toBeNull();
  });
});

describe('returnPathOf', () => {
  it('reads `from` out of the router state', () => {
    expect(returnPathOf({ from: '/classrooms?code=K7M2QX' })).toBe('/classrooms?code=K7M2QX');
    expect(returnPathOf({ from: '//evil.example' })).toBeNull();
    expect(returnPathOf(null)).toBeNull();
    expect(returnPathOf('/')).toBeNull();
  });
});
