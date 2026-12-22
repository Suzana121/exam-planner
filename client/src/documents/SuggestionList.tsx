import { memo, useId, type Dispatch } from 'react';
import { LIMITS } from '../api/exams';
import { problemOf, type DraftAction, type DraftCard } from './draftState';

const PROBLEMS = {
  noFront: 'חסר מושג. כתבו אותו או בטלו את הבחירה.',
  noBack: 'חסרה הגדרה. כתבו אותה או בטלו את הבחירה.',
  tooLong: `ארוך מדי: אפשר עד ${LIMITS.cardTextMax} תווים בכל צד. קצרו ונסו שוב.`,
} as const;

/** Why a card is on the list, in the user's words. */
const REASONS: Record<DraftCard['rule'], string> = {
  table: 'נמצא בטבלה',
  glossary: 'ממילון המונחים',
  boldTerm: 'מושג מודגש',
  separator: 'שורה של מושג והגדרה',
  definition: 'משפט שמגדיר מושג',
  heading: 'כותרת והפסקה שאחריה, כדאי לבדוק',
  marked: 'סימנתם בטקסט',
};

export function reasonText(card: Pick<DraftCard, 'rule' | 'page'>): string {
  const reason = REASONS[card.rule];
  return card.page === undefined ? reason : `${reason}, עמוד ${card.page}`;
}

interface SuggestionListProps {
  cards: DraftCard[];
  dispatch: Dispatch<DraftAction>;
}

/** The cards to add, each editable in place, chosen with its checkbox. */
export function SuggestionList({ cards, dispatch }: SuggestionListProps) {
  return (
    <ul className="draft-list">
      {cards.map((card) => (
        <DraftRow key={card.key} card={card} dispatch={dispatch} />
      ))}
    </ul>
  );
}

/** Memoized: typing in one card re-renders only that card. */
const DraftRow = memo(function DraftRow({
  card,
  dispatch,
}: {
  card: DraftCard;
  dispatch: Dispatch<DraftAction>;
}) {
  const id = useId();
  const edit = (field: 'front' | 'back', value: string) =>
    dispatch({ type: 'edit', key: card.key, field, value });
  const problem = problemOf(card);
  const tooLong = problem === 'tooLong';

  return (
    <li className="draft-card" data-checked={card.checked || undefined}>
      <label className="draft-check-hit">
        <input
          type="checkbox"
          className="draft-check"
          checked={card.checked}
          onChange={() => dispatch({ type: 'toggle', key: card.key })}
          aria-label={card.front.trim() ? `להוסיף את ${card.front}` : 'להוסיף את הכרטיסייה'}
          aria-describedby={`${id}-why`}
        />
      </label>
      <div className="draft-fields">
        <label htmlFor={`${id}-front`} className="visually-hidden">
          מושג
        </label>
        <input
          id={`${id}-front`}
          className="draft-front"
          dir="auto"
          autoComplete="off"
          value={card.front}
          maxLength={LIMITS.cardTextMax}
          onChange={(event) => edit('front', event.target.value)}
          aria-invalid={
            problem === 'noFront' ||
            (tooLong && card.front.trim().length > LIMITS.cardTextMax) ||
            undefined
          }
        />
        <label htmlFor={`${id}-back`} className="visually-hidden">
          הגדרה
        </label>
        <textarea
          id={`${id}-back`}
          className="draft-back"
          dir="auto"
          autoComplete="off"
          rows={2}
          value={card.back}
          maxLength={LIMITS.cardTextMax}
          onChange={(event) => edit('back', event.target.value)}
          aria-invalid={
            problem === 'noBack' ||
            (tooLong && card.back.trim().length > LIMITS.cardTextMax) ||
            undefined
          }
        />
        <p id={`${id}-why`} className="draft-why">
          {problem ? <span className="form-error">{PROBLEMS[problem]}</span> : reasonText(card)}
        </p>
      </div>
      {card.rule === 'marked' ? (
        <button
          type="button"
          className="link link-danger draft-remove"
          onClick={() => dispatch({ type: 'remove', key: card.key })}
        >
          הסרה
        </button>
      ) : null}
    </li>
  );
});
