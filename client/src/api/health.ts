import { apiFetch, ApiError } from './client';

export type ApiStatus = 'checking' | 'up' | 'db-down' | 'offline';

export async function fetchApiStatus(signal: AbortSignal): Promise<Exclude<ApiStatus, 'checking'>> {
  try {
    await apiFetch('/api/health', { signal });
    return 'up';
  } catch (err) {
    return err instanceof ApiError && err.status === 503 ? 'db-down' : 'offline';
  }
}
