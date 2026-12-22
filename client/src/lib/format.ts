// Hebrew wording for dates and counts, in one place so every screen says them the same way.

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
  return longDate.format(new Date(`${day}T00:00:00Z`));
}

/** How far the exam is, in words. */
export function daysLeftText(daysLeft: number): string {
  if (daysLeft < 0) return 'המבחן כבר עבר';
  if (daysLeft === 0) return 'המבחן היום';
  if (daysLeft === 1) return 'המבחן מחר';
  return `עוד ${daysLeft} ימים`;
}

export const cardCountText = (count: number) =>
  counted(count, {
    zero: 'עוד אין כרטיסיות',
    one: 'כרטיסייה אחת',
    many: (n) => `${n} כרטיסיות`,
  });

/** The 0 / 1 / many forms of a Hebrew count. */
function counted(count: number, forms: { zero: string; one: string; many: (n: string) => string }) {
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

/** Today on this device, as YYYY-MM-DD. Only a hint for the date picker; the server decides. */
export function localToday(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
