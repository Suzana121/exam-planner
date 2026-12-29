import { daysLeftText, keepDashWithNext, sheetOf } from '../lib/format';

interface CountdownSheetProps {
  daysLeft: number;
  examTitle: string;
  /** What to do today, under the sheet (highlighted, after "היום:"); none after the exam. */
  today?: string;
}

/** A tear-off calendar sheet: the app's signature element. */
export function CountdownSheet({ daysLeft, examTitle, today }: CountdownSheetProps) {
  const { big, unit } = sheetOf(daysLeft);
  return (
    <figure className="sheet" aria-label={`${daysLeftText(daysLeft)}: ${examTitle}`}>
      <div className="sheet-binding" aria-hidden="true" />
      <div className="sheet-body" aria-hidden="true">
        <span className="sheet-number" data-word={unit ? undefined : 'true'}>
          {big}
        </span>
        <SheetCaption daysLeft={daysLeft} examTitle={examTitle} unit={unit} />
      </div>
      {today ? (
        <figcaption className="sheet-today">
          <mark>היום: {today}</mark>
        </figcaption>
      ) : null}
    </figure>
  );
}

/**
 * "ימים עד מבחן בביולוגיה"; on the exam day just the title; after it, "מבחן בביולוגיה עבר".
 * The title has its own span, so a small sheet can show just "ימים".
 */
function SheetCaption({
  daysLeft,
  examTitle,
  unit,
}: {
  daysLeft: number;
  examTitle: string;
  unit: string | undefined;
}) {
  const title = keepDashWithNext(examTitle);
  if (daysLeft < 0 || !unit) {
    return <span className="sheet-unit">{daysLeft < 0 ? `${title} עבר` : title}</span>;
  }
  return (
    <span className="sheet-unit">
      {unit}
      <span className="sheet-title"> עד {title}</span>
    </span>
  );
}
