import { useEffect, useId, useMemo, useReducer, useState, type Dispatch } from 'react';
import { Link, useNavigate } from 'react-router';
import { useOwnExams } from '../shell/AppShell';
import { useUnsavedGuard } from '../shell/leaveGuard';
import type { DocumentAnalysis } from '../api/documents';
import { saveImport } from '../api/exams';
import { FormError } from '../components/FormError';
import { useFormAction } from '../hooks/useFormAction';
import { useWarnBeforeUnload } from '../hooks/useWarnBeforeUnload';
import { addCardsLabel, addedText, counted } from '../lib/format';
import { newId } from '../lib/id';
import { examPath } from '../lib/paths';
import { DocumentText } from './DocumentText';
import { draftReducer, initialDraft, readyCards, type DraftAction, type Pick } from './draftState';
import { SuggestionList } from './SuggestionList';

interface DocumentReviewProps {
  examId: string;
  fileName: string;
  analysis: DocumentAnalysis;
  /** Back to the import screen, to choose another file. */
  onBack: () => void;
}

type Destination = 'exam' | 'file';

/**
 * The cards found in a document, next to the document's text: check, edit, or mark more in the
 * text, then add them all at once. Nothing is saved before that.
 */
export function DocumentReview({ examId, fileName, analysis, onBack }: DocumentReviewProps) {
  const navigate = useNavigate();
  const { refresh } = useOwnExams();
  const [state, dispatch] = useReducer(draftReducer, analysis.suggestions, initialDraft);
  const found = analysis.suggestions.length;
  // On phones one panel shows at a time; with nothing found, the text is where to start.
  const [view, setView] = useState<'cards' | 'text'>(found > 0 ? 'cards' : 'text');
  const [leaving, setLeaving] = useState<Destination | null>(null);
  const usedBlocks = useMemo(
    () => new Set(analysis.suggestions.map((s) => s.blockId)),
    [analysis.suggestions],
  );

  const ready = readyCards(state);
  const checkedCount = state.cards.filter((card) => card.checked).length;
  const unsaved = checkedCount > 0;
  const allChecked = state.cards.length > 0 && state.cards.every((card) => card.checked);

  // It replaces the import form, which may have been scrolled far down.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  useWarnBeforeUnload(unsaved);
  useUnsavedGuard(unsaved);

  const [saveState, save, saving] = useFormAction(async () => {
    const { added, duplicates } = await saveImport(examId, { cards: ready });
    refresh();
    // Edited cards can end up matching one already in the exam; the server skips those.
    const skipped = counted(duplicates.length, {
      zero: '',
      one: ' כרטיסייה אחת לא נוספה כי היא כבר במבחן.',
      many: (n) => ` ${n} כרטיסיות לא נוספו כי הן כבר במבחן.`,
    });
    navigate(examPath(examId), { replace: true, state: { notice: addedText(added) + skipped } });
  });

  const leave = (to: Destination) => {
    if (to === 'exam') navigate(examPath(examId));
    else onBack();
  };
  const ask = (to: Destination) => (unsaved ? setLeaving(to) : leave(to));

  return (
    <div className="page document-review">
      <section className="review-section" aria-labelledby="review-title">
        <header className="page-head">
          <Link
            to={examPath(examId)}
            className="back-link"
            onClick={(event) => {
              event.preventDefault();
              ask('exam');
            }}
          >
            חזרה למבחן
          </Link>
          <h1 id="review-title">כרטיסיות מהמסמך</h1>
          <p className="review-file">
            <bdi>{fileName}</bdi>
          </p>
          <p className="lede" role="status">
            {found > 0
              ? `${foundSuggestionsText(found)} בדקו, ערכו והורידו את הסימון ממה שלא צריך. אפשר גם לסמן עוד מושגים בטקסט.`
              : 'לא מצאנו הגדרות אוטומטית. אפשר לסמן מושגים בטקסט.'}
          </p>
          {analysis.warnings.length > 0 ? (
            <ul className="review-warnings">
              {analysis.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          ) : null}
          {leaving ? (
            <div className="practice-problem" role="alert">
              <p>{unsavedText(checkedCount)}</p>
              <div className="actions">
                <button
                  type="button"
                  className="button button-quiet"
                  autoFocus
                  onClick={() => setLeaving(null)}
                >
                  להישאר
                </button>
                <button
                  type="button"
                  className="button button-danger"
                  onClick={() => leave(leaving)}
                >
                  יציאה בלי לשמור
                </button>
              </div>
            </div>
          ) : null}
        </header>

        <div className="segmented review-switch" role="group" aria-label="מה להציג">
          <button
            type="button"
            className="tab"
            aria-pressed={view === 'cards'}
            onClick={() => setView('cards')}
          >
            כרטיסיות ({state.cards.length})
          </button>
          <button
            type="button"
            className="tab"
            aria-pressed={view === 'text'}
            onClick={() => setView('text')}
          >
            הטקסט
          </button>
        </div>

        <div className="review-columns" data-view={view}>
          <section className="panel review-cards" aria-labelledby="cards-title">
            <div className="review-panel-head">
              <h2 id="cards-title">כרטיסיות</h2>
              {state.cards.length > 1 ? (
                <button
                  type="button"
                  className="link"
                  onClick={() => dispatch({ type: 'checkAll', checked: !allChecked })}
                >
                  {allChecked ? 'ניקוי הבחירה' : 'בחירת הכול'}
                </button>
              ) : null}
            </div>
            {state.cards.length > 0 ? (
              <SuggestionList cards={state.cards} dispatch={dispatch} />
            ) : (
              <p className="empty">
                עוד אין כרטיסיות. סמנו בטקסט מושג ואת ההגדרה שלו, והכרטיסייה תופיע כאן.
              </p>
            )}
          </section>

          <section className="panel review-text" aria-labelledby="text-title">
            <div className="review-panel-head">
              <h2 id="text-title">הטקסט מהמסמך</h2>
            </div>
            <PickBar pick={state.pick} lastMarked={state.lastMarked} dispatch={dispatch} />
            <DocumentText
              blocks={analysis.blocks}
              usedBlocks={usedBlocks}
              pick={state.pick}
              dispatch={dispatch}
            />
          </section>
        </div>
      </section>

      <form action={save} className="review-bar">
        <div className="review-bar-inner">
          <button type="submit" className="button" disabled={saving || ready.length === 0}>
            {saving
              ? 'מוסיפים…'
              : ready.length > 0
                ? addCardsLabel(ready.length)
                : 'בחרו כרטיסיות להוספה'}
          </button>
          <button type="button" className="link" onClick={() => ask('file')}>
            קובץ אחר
          </button>
          <FormError message={saveState.error} />
        </div>
      </form>
    </div>
  );
}

const unsavedText = (count: number) =>
  counted(count, {
    zero: '',
    one: 'כרטיסייה אחת מסומנת ועוד לא נוספה. אם יוצאים עכשיו, היא לא תישמר.',
    many: (n) => `${n} כרטיסיות מסומנות ועוד לא נוספו. אם יוצאים עכשיו, הן לא יישמרו.`,
  });

const foundSuggestionsText = (count: number) =>
  counted(count, { zero: '', one: 'מצאנו הגדרה אחת.', many: (n) => `מצאנו ${n} הגדרות.` });

/** What is marked so far, and the way to finish the card without selecting text. */
function PickBar({
  pick,
  lastMarked,
  dispatch,
}: {
  pick: Pick | null;
  lastMarked: string | null;
  dispatch: Dispatch<DraftAction>;
}) {
  const id = useId();
  const [typed, setTyped] = useState('');

  if (!pick) {
    return (
      <p className="pick-bar" aria-live="polite">
        {lastMarked ? (
          <>
            נוספה הכרטיסייה <bdi>{lastMarked}</bdi>.{' '}
          </>
        ) : null}
        <span className="field-hint">
          סמנו מילים בטקסט ובחרו ״זה המושג״ או ״זו ההגדרה״. בטלפון נוח יותר ללחוץ על ״סימון״ ליד
          פסקה.
        </span>
      </p>
    );
  }

  const missing = pick.role === 'term' ? 'definition' : 'term';
  const finish = () => {
    dispatch({ type: 'pick', role: missing, text: typed, key: newId() });
    setTyped('');
  };

  return (
    <div className="pick-bar" data-active aria-live="polite">
      <p>
        {pick.role === 'term' ? 'המושג: ' : 'ההגדרה: '}
        <bdi className="pick-text">{pick.text}</bdi>
      </p>
      <p className="field-hint">
        {missing === 'definition'
          ? 'עכשיו סמנו את ההגדרה בטקסט, או כתבו אותה כאן.'
          : 'עכשיו סמנו את המושג בטקסט, או כתבו אותו כאן.'}
      </p>
      <form
        className="pick-form"
        onSubmit={(event) => {
          event.preventDefault();
          finish();
        }}
      >
        <label htmlFor={id} className="visually-hidden">
          {missing === 'definition' ? 'ההגדרה' : 'המושג'}
        </label>
        <input
          id={id}
          dir="auto"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          autoComplete="off"
          placeholder={missing === 'definition' ? 'ההגדרה…' : 'המושג…'}
        />
        <button type="submit" className="button button-quiet" disabled={!typed.trim()}>
          הוספה
        </button>
        <button type="button" className="link" onClick={() => dispatch({ type: 'cancelPick' })}>
          ביטול
        </button>
      </form>
    </div>
  );
}
