import { apiFetch } from './client';
import { examApiPath } from './exams';

/** Mirrors Block in server/src/exams/import/documents/blocks.ts. */
export interface DocumentBlock {
  id: string;
  kind: 'heading' | 'paragraph' | 'listItem' | 'tableRow';
  text: string;
  page?: number;
  /** [start, end) offsets into `text`. */
  boldRanges?: [number, number][];
  cells?: string[];
  level?: number;
}

/** Mirrors Rule in server/src/exams/import/documents/detect.ts. */
export type SuggestionRule =
  'table' | 'glossary' | 'boldTerm' | 'separator' | 'definition' | 'heading';

/** Mirrors Suggestion in server/src/exams/import/documents/detect.ts. */
export interface Suggestion {
  id: string;
  front: string;
  back: string;
  rule: SuggestionRule;
  confidence: 'high' | 'low';
  blockId: string;
  page?: number;
}

/** Mirrors the body of POST /api/exams/:examId/documents/analyze (server/src/routes/documents.ts). */
export interface DocumentAnalysis {
  blocks: DocumentBlock[];
  suggestions: Suggestion[];
  warnings: string[];
}

/** Reads a PDF or .docx on the server; nothing is saved. `file` holds one `file` field. */
export const analyzeDocument = (examId: string, file: FormData) =>
  apiFetch<DocumentAnalysis>(`${examApiPath(examId)}/documents/analyze`, {
    method: 'POST',
    body: file,
  });
