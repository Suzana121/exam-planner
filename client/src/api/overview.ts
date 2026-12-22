import { apiFetch } from './client';
import type { ExamListItem, LearnerSummary } from './exams';

/** Mirrors GET /api/overview in server/src/routes/overview.ts. */
export interface ChildOverview extends LearnerSummary {
  id: string;
  displayName: string;
  exams: ExamListItem[];
}

/** How each of the guardian's children is doing. Guardians only. */
export const getFamilyOverview = (signal?: AbortSignal) =>
  apiFetch<{ children: ChildOverview[] }>('/api/overview', { signal });
