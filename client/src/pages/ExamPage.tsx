import { memo, useCallback, useEffect, useRef, useState, type Ref } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import {
  addCard,
  deleteCard,
  deleteExam,
  getExam,
  LIMITS,
  listCards,
  updateCard,
  type Card,
  type CardText,
  type Exam,
} from '../api/exams';
import { getStudySession } from '../api/study';
import { useSession } from '../auth/AuthContext';
import { SourceChip } from '../classrooms/SourceChip';
import { ConfirmAction } from '../components/ConfirmAction';
import { CountdownSheet } from '../components/CountdownSheet';
import { Field } from '../components/Field';
import { FormError } from '../components/FormError';
import { PageStatus } from '../components/PageStatus';
import { textOf, useFormAction } from '../hooks/useFormAction';
import { useLoad } from '../hooks/useLoad';
import { daysLeftText, formatDay, practiceLabel, todayText } from '../lib/format';
import { examsListPath, practicePath } from '../lib/paths';
import { useOwnExams } from '../shell/AppShell';

type CardsUpdate = (update: (cards: Card[]) => Card[]) => void;

const KEEP = ['front', 'back'];

const cardFrom = (form: FormData): CardText => ({
  front: textOf(form, 'front'),
  back: textOf(form, 'back'),
});

/** /exams/:examId: the exam and its cards, written and edited in place. */
export function ExamPage() {
  const examId = useParams().examId ?? '';
  const { user, profiles } = useSession();
  // The import screen says how many cards it added.
  const notice: unknown = useLocation().state?.notice;

  // Both requests start together.
  const [load, setData] = useLoad(
    (signal) => Promise.all([getExam(examId, signal), listCards(examId, signal)]),
    examId,
  );
  const setCards: CardsUpdate = useCallback(
    (update) => setData(([exam, body]) => [exam, { cards: update(body.cards) }]),
    [setData],
  );

  // The shell's links depend on whether an exam has cards (progress, the exam today is about).
  const { refresh } = useOwnExams();
  const hasCards = load.status === 'ready' ? load.data[1].cards.length > 0 : null;
  const hadCards = useRef(hasCards);
  useEffect(() => {
    // null while another exam loads, so moving between exams is not a change.
    if (hasCards === null || hadCards.current === null) {
      hadCards.current = hasCards;
      return;
    }
    if (hadCards.current !== hasCards) refresh();
    hadCards.current = hasCards;
  }, [hasCards, refresh]);

  if (load.status !== 'ready') return <PageStatus load={load} />;

  const [{ exam }, { cards }] = load.data;
  const ownerName = profiles.find((p) => p.id === exam.ownerId)?.displayName ?? '';
  const isOwn = exam.ownerId === user.id;

  return (
    <div className="page">
      <header className="page-head">
        <Link to={examsListPath(exam.ownerId, user.id)} className="back-link">
          {isOwn ? 'לכל המבחנים' : `למבחנים של ${ownerName}`}
        </Link>
        <h1 id="exam-title">{exam.title}</h1>
        {exam.from ? <SourceChip from={exam.from} /> : null}
        <p className="lede">
          {daysLeftText(exam.daysLeft)}, {formatDay(exam.examDate)}. {exam.dailyMinutes} דקות ביום.
          {isOwn ? null : ` המבחן של ${ownerName}.`}
        </p>
        <div className="actions">
          {cards.length > 0 ? (
            <Link to="progress" className="button button-quiet">
              ההתקדמות
            </Link>
          ) : null}
          {exam.canEditCards ? (
            <Link to="import" className={cards.length > 0 ? 'button button-quiet' : 'button'}>
              ייבוא כרטיסיות
            </Link>
          ) : null}
          <Link to="edit" className="button button-quiet">
            עריכת המבחן
          </Link>
        </div>
      </header>

      {typeof notice === 'string' ? (
        <p className="notice" role="status">
          {notice}
        </p>
      ) : null}

      <div className="exam-layout">
        <aside className="panel exam-today" aria-label="הספירה לאחור">
          <CountdownSheet daysLeft={exam.daysLeft} examTitle={exam.title} />
          {cards.length > 0 && exam.daysLeft >= 0 ? (
            <TodayPractice
              examId={exam.id}
              cardCount={cards.length}
              learnerName={isOwn ? null : ownerName}
            />
          ) : null}
        </aside>

        <section className="panel cards-section" aria-labelledby="cards-title">
          <h2 id="cards-title">
            הכרטיסיות{' '}
            {cards.length > 0 ? (
              <span className="count">({cards.length.toLocaleString('he-IL')})</span>
            ) : null}
          </h2>
          {exam.canEditCards ? (
            <>
              <AddCardForm examId={exam.id} setCards={setCards} />
              {cards.length === 0 ? (
                <p className="empty">
                  כתבו כאן למעלה מושג והגדרה, או ייבאו רשימה שלמה מקובץ Excel או מטקסט.
                </p>
              ) : (
                <ol className="card-list">
                  {cards.map((card) => (
                    <CardRow key={card.id} examId={exam.id} card={card} setCards={setCards} />
                  ))}
                </ol>
              )}
            </>
          ) : (
            // Shared material: the teacher writes the cards, the learner practises them.
            <>
              <p className="panel-note">
                את הכרטיסיות כותב/ת <bdi>{exam.from?.teacherName}</bdi>. אפשר לתרגל אותן כרגיל.
              </p>
              {cards.length === 0 ? (
                <p className="empty">עוד אין כאן כרטיסיות. כשיתווספו, הן יופיעו כאן.</p>
              ) : (
                <ol className="card-list">
                  {cards.map((card) => (
                    <li key={card.id} className="card-row">
                      <CardSides card={card} />
                    </li>
                  ))}
                </ol>
              )}
            </>
          )}
        </section>
      </div>

      <DeleteExam exam={exam} />
    </div>
  );
}

/**
 * Today's practice: the way in for the learner, a look at today's plan for the guardian.
 * Loads on its own (and again when cards are added), so the page never waits for it.
 */
function TodayPractice({
  examId,
  cardCount,
  learnerName,
}: {
  examId: string;
  cardCount: number;
  learnerName: string | null;
}) {
  const [load] = useLoad(
    (signal) => getStudySession(examId, 'plan', signal),
    `${examId}:${cardCount}`,
  );
  const session = load.status === 'ready' ? load.data.session : null;
  const who = learnerName === null ? 'היום' : `היום ל${learnerName}`;
  // A blank line holds the place while it loads, so the page does not jump.
  const summary = session
    ? session.cards.length > 0
      ? `${who}: ${todayText(session.cards.length, session.minutes)}.`
      : `${who}: אין עוד מה לתרגל.`
    : '\u00a0';

  return (
    <div className="today-practice">
      {learnerName === null ? (
        <Link to={practicePath(examId)} className="button button-today button-wide">
          {practiceLabel(session?.phase)}
        </Link>
      ) : null}
      <p className="today-practice-meta" aria-live="polite">
        {summary}
      </p>
    </div>
  );
}

/** The term and definition inputs, shared by the add and edit forms. */
function CardFields({
  values,
  frontRef,
  autoFocus,
}: {
  values: Partial<CardText>;
  frontRef?: Ref<HTMLInputElement>;
  autoFocus?: boolean;
}) {
  const common = { required: true, maxLength: LIMITS.cardTextMax, autoComplete: 'off' } as const;
  return (
    <>
      <Field
        ref={frontRef}
        label="מושג"
        name="front"
        autoFocus={autoFocus}
        defaultValue={values.front}
        {...common}
      />
      <Field label="הגדרה" name="back" defaultValue={values.back} {...common} />
    </>
  );
}

function AddCardForm({ examId, setCards }: { examId: string; setCards: CardsUpdate }) {
  const front = useRef<HTMLInputElement>(null);
  const [state, add, adding] = useFormAction(async (form) => {
    const { card } = await addCard(examId, cardFrom(form));
    setCards((cards) => [...cards, card]);
    // Ready for the next card: writing a list should not need the mouse.
    front.current?.focus();
  }, KEEP);

  return (
    <form action={add} className="card-form" aria-label="הוספת כרטיסייה">
      <CardFields values={state.values} frontRef={front} />
      <button type="submit" className="button" disabled={adding}>
        {adding ? 'מוסיפים…' : 'הוספה'}
      </button>
      <FormError message={state.error} />
    </form>
  );
}

/** A card's two sides, as the list shows them. */
function CardSides({ card }: { card: Card }) {
  return (
    // <bdi>: an English term or "7 × 8" keeps its own direction inside the RTL page.
    <div className="card-text">
      <span className="card-front">
        <bdi>{card.front}</bdi>
      </span>
      <span className="card-back">
        <bdi>{card.back}</bdi>
      </span>
    </div>
  );
}

/** Memoized: adding or editing one card does not re-render thousands of rows. */
const CardRow = memo(function CardRow({
  examId,
  card,
  setCards,
}: {
  examId: string;
  card: Card;
  setCards: CardsUpdate;
}) {
  const [mode, setMode] = useState<'view' | 'edit' | 'confirm-delete'>('view');

  const [editState, save, saving] = useFormAction(async (form) => {
    const { card: saved } = await updateCard(examId, card.id, cardFrom(form));
    setCards((cards) => cards.map((c) => (c.id === saved.id ? saved : c)));
    setMode('view');
  }, KEEP);

  if (mode === 'edit') {
    return (
      <li className="card-row">
        <form action={save} className="card-form" aria-label={`עריכת ${card.front}`}>
          <CardFields values={{ ...card, ...editState.values }} autoFocus />
          <div className="actions">
            <button type="submit" className="button" disabled={saving}>
              {saving ? 'שומרים…' : 'שמירה'}
            </button>
            <button type="button" className="button button-quiet" onClick={() => setMode('view')}>
              ביטול
            </button>
          </div>
          <FormError message={editState.error} />
        </form>
      </li>
    );
  }

  return (
    <li className="card-row">
      <CardSides card={card} />
      {mode === 'confirm-delete' ? (
        <ConfirmAction
          prompt={`למחוק את הכרטיסייה "${card.front}"?`}
          confirmLabel="מחיקה"
          pendingLabel="מוחקים…"
          onConfirm={async () => {
            await deleteCard(examId, card.id);
            setCards((cards) => cards.filter((c) => c.id !== card.id));
          }}
          onCancel={() => setMode('view')}
        />
      ) : (
        <div className="row-actions">
          <button
            type="button"
            className="link"
            aria-label={`עריכת ${card.front}`}
            onClick={() => setMode('edit')}
          >
            עריכה
          </button>
          <button
            type="button"
            className="link"
            aria-label={`מחיקת ${card.front}`}
            onClick={() => setMode('confirm-delete')}
          >
            מחיקה
          </button>
        </div>
      )}
    </li>
  );
});

/** Deleting takes every card with it, so it asks once more before acting. */
function DeleteExam({ exam }: { exam: Exam }) {
  const { user } = useSession();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="danger-zone">
      {confirming ? (
        <ConfirmAction
          prompt={
            // The cards go with the exam only when they are the learner's own material.
            exam.from
              ? `למחוק את "${exam.title}"? ההתקדמות בו תימחק, ואי אפשר לשחזר אותה. הכרטיסיות נשארות אצל ${exam.from.teacherName}.`
              : `למחוק את "${exam.title}"? כל הכרטיסיות שלו יימחקו, ואי אפשר לשחזר אותן.`
          }
          confirmLabel="מחיקת המבחן"
          pendingLabel="מוחקים…"
          onConfirm={async () => {
            await deleteExam(exam.id);
            navigate(examsListPath(exam.ownerId, user.id), { replace: true });
          }}
          onCancel={() => setConfirming(false)}
        />
      ) : (
        <button type="button" className="link link-danger" onClick={() => setConfirming(true)}>
          מחיקת המבחן
        </button>
      )}
    </div>
  );
}
