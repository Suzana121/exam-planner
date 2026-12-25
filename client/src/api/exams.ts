import { apiFetch } from './client';
import type { DayAnswers } from './study';

/** Mirrors ExamBody in server/src/routes/exams.ts. */
export interface Exam {
  id: string;
  /** The learner the exam belongs to. */
  ownerId: string;
  title: string;
  /** YYYY-MM-DD */
  examDate: string;
  dailyMinutes: number;
  /** 0 on the exam day, negative after it. Counted in the app's time zone, by the server. */
  daysLeft: number;
  /** Null for the learner's own material. */
  from: ExamSource | null;
}

/**
 * Mirrors ExamSource in server/src/routes/exams.ts: the teacher who wrote shared material, and
 * whether it is still assigned through a classroom (false once the share stopped or the learner
 * left).
 */
export interface ExamSource {
  teacherName: string;
  assigned: boolean;
}

/** Mirrors ExamDetail in server/src/routes/exams.ts: one exam, and what the viewer may change. */
export interface ExamDetail extends Exam {
  /** Add, edit, delete and import cards. */
  canEditCards: boolean;
  /** True while the exam comes from a classroom: the teacher sets its title and date. */
  locked: boolean;
}

/** Mirrors toExamListItem in server/src/routes/exams.ts. */
export interface ExamListItem extends Exam {
  cardCount: number;
  /** 0–100: the share of all the cards known well and not due for review. */
  readiness: number;
  answeredToday: number;
}

/** Mirrors LearnerSummary in server/src/study/summary.ts. */
export interface LearnerSummary {
  /** Days in a row with at least one answer, ending today or yesterday. */
  streak: number;
  answeredToday: number;
  /** The last seven days, oldest first, today last, across all the learner's exams. */
  week: DayAnswers[];
}

/** Mirrors CardBody in server/src/routes/cards.ts. */
export interface Card {
  id: string;
  front: string;
  back: string;
}

export interface ExamInput {
  title: string;
  examDate: string;
  dailyMinutes: number;
}

export type CardText = Omit<Card, 'id'>;

/** Mirrors ImportPreview in server/src/exams/import/plan.ts. */
export interface ImportPreview {
  cards: (CardText & { row: number })[];
  errors: { row: number; message: string }[];
  duplicates: { row: number; message: string }[];
}

/** Mirrors server/src/exams/schemas.ts and the document reader (exams/import/documents/). */
export const LIMITS = {
  titleMax: 100,
  cardTextMax: 500,
  documentMaxMb: 10,
  documentMaxPages: 200,
} as const;

/** The API path of one exam; study routes hang off it too. */
export const examApiPath = (id: string) => `/api/exams/${encodeURIComponent(id)}`;
const examPath = examApiPath;
const cardsPath = (examId: string) => `${examPath(examId)}/cards`;

/** Without `learnerId`, the active profile's exams. */
export const listExams = (learnerId: string | undefined, signal?: AbortSignal) =>
  apiFetch<{ exams: ExamListItem[]; learner: LearnerSummary }>(
    learnerId ? `/api/exams?learnerId=${encodeURIComponent(learnerId)}` : '/api/exams',
    { signal },
  );

export const getExam = (id: string, signal?: AbortSignal) =>
  apiFetch<{ exam: ExamDetail }>(examPath(id), { signal });

export const createExam = (body: ExamInput & { learnerId?: string }) =>
  apiFetch<{ exam: Exam }>('/api/exams', { method: 'POST', json: body });

export const updateExam = (id: string, body: Partial<ExamInput>) =>
  apiFetch<{ exam: ExamDetail }>(examPath(id), { method: 'PATCH', json: body });

export const deleteExam = (id: string) => apiFetch<void>(examPath(id), { method: 'DELETE' });

export const listCards = (examId: string, signal?: AbortSignal) =>
  apiFetch<{ cards: Card[] }>(cardsPath(examId), { signal });

export const addCard = (examId: string, body: CardText) =>
  apiFetch<{ card: Card }>(cardsPath(examId), { method: 'POST', json: body });

export const updateCard = (examId: string, cardId: string, body: Partial<CardText>) =>
  apiFetch<{ card: Card }>(`${cardsPath(examId)}/${encodeURIComponent(cardId)}`, {
    method: 'PATCH',
    json: body,
  });

export const deleteCard = (examId: string, cardId: string) =>
  apiFetch<void>(`${cardsPath(examId)}/${encodeURIComponent(cardId)}`, { method: 'DELETE' });

/** Pasted text, cards chosen on the client (e.g. from a document), or a spreadsheet upload. */
export type ImportSource = { text: string } | { cards: CardText[] } | FormData;

const importRequest = (source: ImportSource) =>
  source instanceof FormData
    ? { method: 'POST' as const, body: source }
    : { method: 'POST' as const, json: source };

export const previewImport = (examId: string, source: ImportSource) =>
  apiFetch<ImportPreview>(`${cardsPath(examId)}/import?dryRun=true`, importRequest(source));

export const saveImport = (examId: string, source: ImportSource) =>
  apiFetch<ImportPreview & { added: number }>(`${cardsPath(examId)}/import`, importRequest(source));
