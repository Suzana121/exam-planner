// What the progress screens say, as pure functions of the API's numbers, so the wording is
// tested and every screen says it the same way. Neutral phrasing: a guardian reads it too.
import type { DayAnswers, ExamProgress, StudySession } from '../api/study';
import { aboutMinutesText, answersText, cardsText, counted, daysText } from '../lib/format';

/** One line on what the readiness number means, with the counts behind it. */
export function readinessText(mastered: number, total: number): string {
  if (total === 0) return 'כשיהיו כרטיסיות במבחן, כאן יופיע כמה מהן כבר ידועות.';
  return `${mastered.toLocaleString('he-IL')} מתוך ${total.toLocaleString('he-IL')} הכרטיסיות ידועות היטב ולא מחכות לחזרה. כרטיסיות שעוד לא נלמדו נספרות כלא מוכנות.`;
}

/** The streak in words: encouraging, never a scolding. */
export function streakText(streak: number, answeredToday: number): string {
  if (streak === 0) return 'עוד אין רצף. כל יום עם תרגול נספר.';
  if (answeredToday > 0) return `רצף של ${daysText(streak)}, כולל היום.`;
  return `רצף של ${daysText(streak)}. תרגול היום ימשיך אותו.`;
}

/** How many of the last seven days had practice: forgiving, a skipped day is no failure. */
export function weekDaysText(days: DayAnswers[]): string {
  const active = days.filter((day) => day.answers > 0).length;
  return counted(active, {
    zero: 'השבוע עוד אין ימי תרגול.',
    one: `השבוע: יום תרגול אחד מתוך ${days.length}.`,
    many: (n) => `השבוע: ${n} ימי תרגול מתוך ${days.length}.`,
  });
}

/** Today's status in a list: words and a check mark, not colour alone. */
export const todayStatusText = (answeredToday: number) =>
  answeredToday > 0 ? 'היום: יש תרגול ✓' : 'היום: עוד אין תרגול';

/**
 * The one thing worth doing now, when the plan is behind; null when it is on track.
 * Over capacity comes first: it is the only case where today's usual time is not enough.
 */
export function adviceOf(
  progress: Pick<ExamProgress, 'phase' | 'counts'>,
  session: Pick<StudySession, 'overCapacity' | 'cards'> | null,
): string | null {
  if (progress.phase === 'over' || progress.counts.total === 0) return null;
  if (progress.phase === 'examDay') {
    return 'היום המבחן. אפשר להעיף מבט אחרון קצר בכרטיסיות הקשות, ובהצלחה!';
  }
  if (session?.overCapacity) {
    return `כדי להספיק, כדאי לתרגל היום ${session.overCapacity.minutesNeeded} דקות.`;
  }
  const { overdue } = progress.counts;
  if (overdue > 0 && (session?.cards.length ?? 0) > 0) {
    return overdue === 1
      ? 'כרטיסייה אחת מחכה לחזרה מימים קודמים. התרגול של היום מחזיר אותה למסלול.'
      : `${cardsText(overdue)} מחכות לחזרה מימים קודמים. התרגול של היום מחזיר אותן למסלול.`;
  }
  return null;
}

/** "בערך 3 דקות", or a dash for a day with nothing planned. */
export const forecastMinutesText = (minutes: number) =>
  minutes === 0 ? '—' : aboutMinutesText(minutes);

/** The closing words once the exam has passed. */
export function finalSummaryText(readiness: number, totalAnswers: number): string {
  const answers =
    totalAnswers === 0
      ? 'לא נשמרו תשובות בתרגול.'
      : `בסך הכול: ${answersText(totalAnswers)} בתרגול.`;
  return `המבחן עבר. המוכנות בסוף: ${readiness}%. ${answers}`;
}
