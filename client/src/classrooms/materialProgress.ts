// Wording and order for the teacher's view of a shared material (stage 7e). Neutral phrasing:
// it describes what happened, and never ranks a student in words.
import type { StudentProgress } from '../api/classrooms';
import { counted, shortDay, studentsText } from '../lib/format';

/** "2 מתוך 5 תרגלו היום". */
export function practisedTodayText(students: StudentProgress[]): string {
  const practised = students.filter((s) => s.answeredToday > 0).length;
  if (practised === 0) return 'היום עוד לא היה תרגול בחומר הזה.';
  if (practised === students.length) {
    return practised === 1 ? 'התלמיד היחיד בכיתה תרגל היום.' : 'כל התלמידים תרגלו היום.';
  }
  return `${practised.toLocaleString('he-IL')} מתוך ${studentsText(students.length)} תרגלו היום.`;
}

/** Days in a row, for a table cell: "3 ימים", "יום אחד", "אין". */
export const streakText = (streak: number) =>
  counted(streak, { zero: 'אין', one: 'יום אחד', many: (n) => `${n} ימים` });

const dayBefore = (day: string) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
};

/** "היום", "אתמול", "יום ג׳, 22.12", or "עוד לא" before the first answer. */
export function lastPractisedText(day: string | null, today: string): string {
  if (day === null) return 'עוד לא';
  if (day === today) return 'היום';
  if (day === dayBefore(today)) return 'אתמול';
  return shortDay(day);
}

/** "3 תשובות ׳שוב׳ אצל 2 תלמידים". */
export function hardCardText(again: number, learners: number): string {
  const answers = counted(again, {
    zero: 'אין תשובות ׳שוב׳',
    one: 'תשובת ׳שוב׳ אחת',
    many: (n) => `${n} תשובות ׳שוב׳`,
  });
  return `${answers} אצל ${studentsText(learners)}`;
}

const byName = new Intl.Collator('he');

/**
 * Lowest readiness first, so whoever may need help is on top; students who deleted the exam
 * last; ties by name, so the order stays put between loads.
 */
export function byReadiness(students: StudentProgress[]): StudentProgress[] {
  return [...students].sort(
    (a, b) =>
      (a.readiness ?? Infinity) - (b.readiness ?? Infinity) ||
      byName.compare(a.displayName, b.displayName),
  );
}
