import { MAX_IMPORT_ROWS, tooManyRows, type RawRow } from './plan.js';

/**
 * Separators, strongest first. A line is split at the first match of the strongest kind it
 * contains, so a hyphenated word (דו-חיים) stays whole when the line also has a real separator.
 */
const SEPARATORS = [/\t/, /\s+[-–—]\s+/, /[–—]/, /,/, /-/];

function splitLine(line: string): { front: string; back: string } {
  for (const separator of SEPARATORS) {
    const match = separator.exec(line);
    if (match) {
      return {
        front: line.slice(0, match.index),
        back: line.slice(match.index + match[0].length),
      };
    }
  }
  // No separator: the whole line is a term without a definition, reported as such.
  return { front: line, back: '' };
}

/**
 * Pasted lines in the form `מושג – הגדרה`. Blank lines are skipped, but row numbers count them,
 * so they match what the user sees in the paste box. Stops as soon as there are too many rows,
 * so a huge paste costs no more than a full one.
 */
export function parsePastedText(text: string): RawRow[] {
  const rows: RawRow[] = [];
  text.split(/\r\n|\r|\n/).forEach((line, index) => {
    if (!line.trim()) return;
    if (rows.length === MAX_IMPORT_ROWS) throw tooManyRows();
    rows.push({ row: index + 1, ...splitLine(line) });
  });
  return rows;
}
