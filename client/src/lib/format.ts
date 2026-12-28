// Hebrew wording for dates and counts, in one place so every screen says them the same way.

/** A calendar day has no time zone: read it as midnight UTC (and format it in UTC). */
const asUtcDate = (day: string) => new Date(`${day}T00:00:00Z`);

const longDate = new Intl.DateTimeFormat('he-IL', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  // A calendar day has no time zone: read it as midnight UTC and print it in UTC.
  timeZone: 'UTC',
});

/** "יום שלישי, 5 בינואר 2027" for "2027-01-05". */
export function formatDay(day: string): string {
  return longDate.format(asUtcDate(day));
}

/** How far the exam is, in words. */
export function daysLeftText(daysLeft: number): string {
  if (daysLeft < 0) return 'המבחן כבר עבר';
  if (daysLeft === 0) return 'המבחן היום';
  if (daysLeft === 1) return 'המבחן מחר';
  return `עוד ${daysLeft} ימים`;
}

/** When the exam is, in words: "יום שלישי, 5 בינואר 2027. עוד 11 ימים". */
export function whenText({ examDate, daysLeft }: { examDate: string; daysLeft: number }) {
  return `${formatDay(examDate)}. ${daysLeftText(daysLeft)}`;
}

export const cardCountText = (count: number) =>
  counted(count, {
    zero: 'עוד אין כרטיסיות',
    one: 'כרטיסייה אחת',
    many: (n) => `${n} כרטיסיות`,
  });

/** Hebrew one/many wording for a count, with the number written the Hebrew way. */
export function counted(
  count: number,
  forms: { zero: string; one: string; many: (n: string) => string },
) {
  if (count === 0) return forms.zero;
  if (count === 1) return forms.one;
  return forms.many(count.toLocaleString('he-IL'));
}

/** What an import check found. */
export const foundText = (count: number) =>
  counted(count, {
    zero: 'לא נמצאו כרטיסיות חדשות.',
    one: 'נמצאה כרטיסייה חדשה אחת.',
    many: (n) => `נמצאו ${n} כרטיסיות חדשות.`,
  });

export const duplicatesText = (count: number) =>
  counted(count, {
    zero: '',
    one: 'כרטיסייה אחת כבר קיימת במבחן, ולא תתווסף שוב.',
    many: (n) => `${n} כרטיסיות כבר קיימות במבחן, ולא יתווספו שוב.`,
  });

export const rowErrorsText = (count: number) =>
  counted(count, { zero: '', one: 'שורה אחת לא תתווסף', many: (n) => `${n} שורות לא יתווספו` });

export const addCardsLabel = (count: number) =>
  counted(count, { zero: '', one: 'הוספת כרטיסייה אחת', many: (n) => `הוספת ${n} כרטיסיות` });

export const addedText = (count: number) =>
  counted(count, {
    zero: 'לא נוספו כרטיסיות.',
    one: 'נוספה כרטיסייה אחת.',
    many: (n) => `נוספו ${n} כרטיסיות.`,
  });

/**
 * The earliest date a date picker offers: today, or the current date if it has passed, so a
 * form can be saved again without picking a new one (the server allows the same date back).
 */
export function minExamDate(current: string | undefined, today: string): string {
  return current !== undefined && current < today ? current : today;
}

/** Today on this device, as YYYY-MM-DD. Only a hint for the date picker; the server decides. */
export function localToday(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** How many cards, when there is at least one: "כרטיסייה אחת", "12 כרטיסיות". */
export const cardsText = (count: number) =>
  counted(count, { zero: '', one: 'כרטיסייה אחת', many: (n) => `${n} כרטיסיות` });

/** "בערך דקה", "בערך 12 דקות". */
export const aboutMinutesText = (minutes: number) =>
  counted(Math.max(minutes, 1), { zero: '', one: 'בערך דקה', many: (n) => `בערך ${n} דקות` });

/** What today's practice holds, for the exam page and the practice screen. */
export const todayText = (cards: number, minutes: number) =>
  `${cardsText(cards)}, ${aboutMinutesText(minutes)}`;

/** How many days will be left tomorrow, said after today's practice. */
export const tomorrowText = (daysLeft: number) =>
  counted(daysLeft - 1, {
    zero: 'מחר המבחן. בבוקר אפשר להעיף מבט אחרון.',
    one: 'מחר ממשיכים, ויישאר עוד יום אחד למבחן.',
    many: (n) => `מחר ממשיכים, ויישארו עוד ${n} ימים למבחן.`,
  });

/**
 * Keeps a spaced dash with the words after it ("חדו״א 1 – גבולות"), so a narrow line breaks
 * before the dash instead of leaving it alone at the end of a line.
 */
export const keepDashWithNext = (text: string) => text.replace(/ ([–—]) /g, ' $1\u00a0');

/** What a tear-off calendar sheet shows: the days left, or a word on the day itself and after. */
export function sheetOf(daysLeft: number): { big: string; unit?: string } {
  if (daysLeft < 0) return { big: '✓', unit: 'עבר' };
  if (daysLeft === 0) return { big: 'היום' };
  return { big: String(daysLeft), unit: daysLeft === 1 ? 'יום' : 'ימים' };
}

/** "יום אחד", "5 ימים". */
export const daysText = (count: number) =>
  counted(count, { zero: '0 ימים', one: 'יום אחד', many: (n) => `${n} ימים` });

const weekdayLetter = new Intl.DateTimeFormat('he-IL', { weekday: 'narrow', timeZone: 'UTC' });
const weekdayAndDate = new Intl.DateTimeFormat('he-IL', {
  weekday: 'short',
  day: 'numeric',
  month: 'numeric',
  timeZone: 'UTC',
});

/** "ג׳" for a Tuesday: the label under a day in a chart. */
export const weekdayLetterOf = (day: string) => weekdayLetter.format(asUtcDate(day));

/** "יום ג׳, 22.12". */
export const shortDay = (day: string) => weekdayAndDate.format(asUtcDate(day));

/** "תשובה אחת", "12 תשובות". */
export const answersText = (count: number) =>
  counted(count, { zero: 'אין תשובות', one: 'תשובה אחת', many: (n) => `${n} תשובות` });

/** Days left in a short list ("היום", "מחר", "29 ימים"). For an exam that has not passed. */
export const daysLeftShortText = (daysLeft: number) =>
  counted(daysLeft, { zero: 'היום', one: 'מחר', many: (n) => `${n} ימים` });

/** The way into today's practice; on the exam day it is an optional last look. */
export const practiceLabel = (phase: string | undefined) =>
  phase === 'examDay' ? 'מבט אחרון לפני המבחן' : 'לתרגול של היום';

/** "כרטיסייה חדשה אחת", "5 כרטיסיות חדשות". */
export const newCardsText = (count: number) =>
  counted(count, { zero: '', one: 'כרטיסייה חדשה אחת', many: (n) => `${n} כרטיסיות חדשות` });

const headingDate = new Intl.DateTimeFormat('he-IL', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

/** "יום רביעי, 23 בדצמבר": today, over the home page's title. */
export const headingDateOf = (day: string) => headingDate.format(asUtcDate(day));

const monthDay = new Intl.DateTimeFormat('he-IL', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

/** "21 בינואר": an exam's date on a card, where the year goes without saying. */
export const monthDayOf = (day: string) => monthDay.format(asUtcDate(day));

const instantDate = new Intl.DateTimeFormat('he-IL', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** "12 בדצמבר 2026" for an instant (an ISO string), on this device's calendar. */
export const instantDateText = (iso: string) => instantDate.format(new Date(iso));

export const studentsText = (count: number) =>
  counted(count, {
    zero: 'עוד אין תלמידים',
    one: 'תלמיד אחד',
    many: (n) => `${n} תלמידים`,
  });
