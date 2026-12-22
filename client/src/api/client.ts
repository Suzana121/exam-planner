/** An error the API answered with. `message` is the server's Hebrew text, safe to show as is. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const OFFLINE = 'אין חיבור לשרת. בדקו את החיבור לאינטרנט ונסו שוב.';
const UNKNOWN = 'משהו השתבש. נסו שוב בעוד רגע.';

let onUnauthorized: (() => void) | null = null;

/**
 * Called whenever the API answers 401, i.e. the session is gone (expired, signed out
 * elsewhere, profile deleted). The auth context registers itself here.
 */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler;
}

interface ApiRequest {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  /** A value to send as JSON. */
  json?: unknown;
  /** A body sent as is, e.g. FormData, which the browser sends as a multipart upload. */
  body?: BodyInit;
  signal?: AbortSignal;
}

/**
 * Calls the API on the same origin (Vite proxies /api in development), so the httpOnly
 * session cookie goes along by itself. Rejects with ApiError on failure, and with the
 * signal's AbortError when the caller aborts.
 */
export async function apiFetch<T>(
  path: string,
  { method = 'GET', json, body, signal }: ApiRequest = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      signal,
      credentials: 'same-origin',
      headers: json === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: json === undefined ? body : JSON.stringify(json),
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new ApiError(0, OFFLINE);
  }

  const data: unknown = res.status === 204 ? undefined : await res.json().catch(() => undefined);
  signal?.throwIfAborted();

  if (res.status === 401) onUnauthorized?.();
  if (!res.ok) throw new ApiError(res.status, errorText(data) ?? UNKNOWN);
  return data as T;
}

function errorText(data: unknown): string | undefined {
  if (typeof data === 'object' && data !== null && 'error' in data) {
    return typeof data.error === 'string' ? data.error : undefined;
  }
  return undefined;
}

/** The text to show for any error a form action caught. */
export function messageOf(err: unknown): string {
  return err instanceof ApiError ? err.message : UNKNOWN;
}
