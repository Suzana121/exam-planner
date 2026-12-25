import { apiFetch } from './client';

/** Mirrors AccountType in server/prisma/schema.prisma. Only shapes what the app shows. */
export type AccountType = 'STUDENT' | 'PUPIL' | 'PARENT' | 'TEACHER';

/** Mirrors PublicUser in server/src/users/repository.ts. */
export interface Profile {
  id: string;
  displayName: string;
  isChild: boolean;
  /** A child profile is always PUPIL. */
  accountType: AccountType;
}

/** Mirrors SessionBody in server/src/routes/auth.ts. */
export interface Session {
  user: Profile;
  /** The guardian first, then the children, oldest first. */
  profiles: Profile[];
}

export const getSession = (signal?: AbortSignal) => apiFetch<Session>('/api/auth/me', { signal });

export const register = (body: {
  email: string;
  password: string;
  displayName: string;
  accountType: AccountType;
}) => apiFetch<Session>('/api/auth/register', { method: 'POST', json: body });

/** An adult changes their account type. Answers with the updated session. */
export const updateAccountType = (accountType: AccountType) =>
  apiFetch<Session>('/api/auth/me', { method: 'PATCH', json: { accountType } });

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
