import { AppError } from '../../http/errors.js';
import type { CardText } from '../repository.js';
import { CARD_TEXT_MAX, EXAM_FULL } from '../schemas.js';

/** A line of pasted text or a spreadsheet row, as read. `row` is what the user sees (1-based). */
export interface RawRow {
  row: number;
  front: string;
  back: string;
}

export interface RowNote {
  row: number;
  message: string;
}

export interface ImportPreview {
  /** The cards that would be added, in file order. */
  cards: RawRow[];
  /** Rows that cannot become cards, with what to fix. */
  errors: RowNote[];
  /** Rows skipped because the exam (or an earlier row) already has the same card. */
  duplicates: RowNote[];
}

export const MAX_IMPORT_ROWS = 2_000;

/** The whole import is refused: too many rows to be one exam's word list. */
export function tooManyRows(): AppError {
  return new AppError(
    400,
    `יש יותר מ-${MAX_IMPORT_ROWS.toLocaleString('en')} שורות. חלקו את החומר לכמה חלקים ונסו שוב.`,
  );
}

/** Two cards are the same when both sides match exactly, after trimming. */
export const cardKey = ({ front, back }: CardText) => `${front}\u0000${back}`;

function problemWith(row: number, front: string, back: string): string | null {
  if (!front && !back) return null;
  if (!front) return `שורה ${row}: חסר מושג`;
  if (!back) return `שורה ${row}: חסרה הגדרה`;
  if (front.length > CARD_TEXT_MAX) return `שורה ${row}: המושג ארוך מ-${CARD_TEXT_MAX} תווים`;
  if (back.length > CARD_TEXT_MAX) return `שורה ${row}: ההגדרה ארוכה מ-${CARD_TEXT_MAX} תווים`;
  return null;
}

/**
 * Turns rows into the cards to add: drops empty rows, reports rows to fix, and skips cards the
 * exam already has. Pure, so the dry run and the save make the same decision.
 *
 * @param room how many more cards the exam can take.
 */
export function planImport(rows: RawRow[], existing: CardText[], room: number): ImportPreview {
  const filled = rows.filter((r) => r.front.trim() || r.back.trim());
  if (filled.length === 0) {
    throw new AppError(400, 'לא נמצאו כרטיסיות. בדקו שבכל שורה יש מושג והגדרה, ונסו שוב.');
  }
  if (filled.length > MAX_IMPORT_ROWS) throw tooManyRows();

  const seen = new Set(existing.map(cardKey));
  const preview: ImportPreview = { cards: [], errors: [], duplicates: [] };

  for (const raw of filled) {
    const card = { row: raw.row, front: raw.front.trim(), back: raw.back.trim() };
    const problem = problemWith(card.row, card.front, card.back);
    if (problem) {
      preview.errors.push({ row: card.row, message: problem });
    } else if (seen.has(cardKey(card))) {
      preview.duplicates.push({ row: card.row, message: `שורה ${card.row}: הכרטיסייה כבר קיימת` });
    } else {
      seen.add(cardKey(card));
      preview.cards.push(card);
    }
  }

  if (preview.cards.length > room) {
    throw new AppError(
      400,
      room === 0
        ? EXAM_FULL
        : `אפשר להוסיף למבחן הזה עוד ${room} כרטיסיות בלבד. קצרו את הרשימה ונסו שוב.`,
    );
  }
  return preview;
}
