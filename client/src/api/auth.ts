import { apiFetch } from './client';

/** Mirrors PublicUser in server/src/users/repository.ts. */
export interface Profile {
  id: string;
  displayName: string;
  isChild: boolean;
}

/** Mirrors SessionBody in server/src/routes/auth.ts. */
export interface Session {
  user: Profile;
  /** The guardian first, then the children, oldest first. */
  profiles: Profile[];
}

export const getSession = (signal?: AbortSignal) => apiFetch<Session>('/api/auth/me', { signal });

export const register = (body: { email: string; password: string; displayName: string }) =>
  apiFetch<Session>('/api/auth/register', { method: 'POST', json: body });

export const login = (body: { email: string; password: string }) =>
  apiFetch<Session>('/api/auth/login', { method: 'POST', json: body });

export const logout = () => apiFetch<void>('/api/auth/logout', { method: 'POST' });

/** `secret` is the child's PIN, or the guardian's password. */
export const switchProfile = (body: { userId: string; secret: string }) =>
  apiFetch<Session>('/api/auth/switch', { method: 'POST', json: body });

export const addChild = (body: { displayName: string; pin: string }) =>
  apiFetch<{ child: Profile }>('/api/children', { method: 'POST', json: body });

export const removeChild = (id: string) =>
  apiFetch<void>(`/api/children/${encodeURIComponent(id)}`, { method: 'DELETE' });
