import { useLocation } from 'react-router';

/**
 * Where a visitor goes after signing in: the page that sent them to sign in, carried in the
 * router's location state as `from`. Only a path on this site is followed: it starts with one
 * `/` (not `//` or `/\`, which browsers read as another host), has no control characters, and
 * is not a sign-in page itself. Anything else is null, and the caller goes home.
 */
export function returnPathOf(state: unknown): string | null {
  if (typeof state !== 'object' || state === null || !('from' in state)) return null;
  return safeReturnPath(state.from);
}

const AUTH_PAGES = ['/login', '/register'];

export function safeReturnPath(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2048) return null;
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return null;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(value)) return null;
  const path = value.split(/[?#]/, 1)[0]!;
  if (AUTH_PAGES.includes(path)) return null;
  return value;
}

/**
 * The page to go back to after signing in, read (and checked) from the current location's
 * state. Pages use this, never `location.state` directly.
 */
export function useReturnPath(): string | null {
  return returnPathOf(useLocation().state);
}

/** Location state that carries a return path on (a link, a redirect); none when there is none. */
export function returnState(from: string | null): { from: string } | undefined {
  return from ? { from } : undefined;
}
