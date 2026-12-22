import { todayText } from '../lib/format';

interface CountdownSheetProps {
  daysLeft: number;
  examTitle: string;
  cardsToday: number;
  minutesToday: number;
}

/** A tear-off calendar sheet: the app's signature element. */
export function CountdownSheet({
  daysLeft,
  examTitle,
  cardsToday,
  minutesToday,
}: CountdownSheetProps) {
  return (
    <figure className="sheet" aria-label={`עוד ${daysLeft} ימים עד ${examTitle}`}>
      <div className="sheet-binding" aria-hidden="true" />
      <div className="sheet-body">
        <span className="sheet-number">{daysLeft}</span>
        <span className="sheet-unit">ימים עד {examTitle}</span>
      </div>
      <figcaption className="sheet-today">
        <mark>היום: {todayText(cardsToday, minutesToday)}</mark>
      </figcaption>
    </figure>
  );
}
