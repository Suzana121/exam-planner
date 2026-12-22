/** What the sheet shows: the number of days, or a word on the day itself and after it. */
function sheetOf(daysLeft: number): { big: string; unit?: string } {
  if (daysLeft < 0) return { big: '✓', unit: 'עבר' };
  if (daysLeft === 0) return { big: 'היום' };
  return { big: String(daysLeft), unit: daysLeft === 1 ? 'יום' : 'ימים' };
}

/**
 * A small tear-off calendar sheet with the days left: the countdown sheet's little sibling,
 * so every exam carries the app's signature. It has no shadow; only the big sheet does.
 * Decorative: the row next to it says the same in words.
 */
export function DaysStub({ daysLeft }: { daysLeft: number }) {
  const { big, unit } = sheetOf(daysLeft);
  return (
    <span className="stub" data-today={daysLeft === 0 ? 'true' : undefined} aria-hidden="true">
      <span className="stub-binding" />
      <span className="stub-number">{big}</span>
      {unit ? <span className="stub-unit">{unit}</span> : null}
    </span>
  );
}
