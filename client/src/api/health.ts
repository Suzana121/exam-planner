export type ApiStatus = 'checking' | 'up' | 'db-down' | 'offline';

export async function fetchApiStatus(signal: AbortSignal): Promise<Exclude<ApiStatus, 'checking'>> {
  try {
    const res = await fetch('/api/health', { signal });
    if (res.ok) return 'up';
    return res.status === 503 ? 'db-down' : 'offline';
  } catch {
    return 'offline';
  }
}
