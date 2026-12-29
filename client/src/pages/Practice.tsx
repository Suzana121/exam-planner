import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { getExam, type Exam } from '../api/exams';
import { getStudySession, type Grade, type Phase, type StudySession } from '../api/study';
import { useSession } from '../auth/AuthContext';
import { FormError } from '../components/FormError';
import { PageStatus } from '../components/PageStatus';
import { useUnsavedGuard } from '../shell/leaveGuard';
import { useLoad } from '../hooks/useLoad';
import { aboutMinutesText, cardsText, sheetOf, todayText, tomorrowText } from '../lib/format';
import { examPath, examsListPath, importPath, newExamPath } from '../lib/paths';
import { usePractice } from '../practice/usePractice';

/** The four answers, in the order they sit (right to left) and their number keys. */
const GRADES: { grade: Grade; label: string; hint: string }[] = [
  { grade: 'AGAIN', label: 'שוב', hint: 'לא זכרתי' },
  { grade: 'HARD', label: 'קשה', hint: 'זכרתי בקושי' },
  { grade: 'GOOD', label: 'טוב', hint: 'זכרתי' },
  { grade: 'EASY', label: 'קל', hint: 'ידעתי מיד' },
];

const KIND_LABEL = { new: 'כרטיסייה חדשה', review: 'חזרה', again: 'עוד פעם' } as const;

const INTRO_TEXT: Record<Exclude<Phase, 'over'>, string> = {
  learning: 'מראים את הכרטיסייה, נזכרים בתשובה, ואז בודקים. כל תשובה נשמרת מיד.',
  finalReview: 'הימים האחרונים לפני המבחן: עוברים פעם אחרונה על הכול. כל תשובה נשמרת מיד.',
  examDay: 'המבחן היום. אלה הכרטיסיות שהכי כדאי לרענן, ואין חובה לעבור על כולן.',
};

/** /exams/:examId/practice: today's cards, one at a time. */
export function PracticePage() {
  const examId = useParams().examId ?? '';
  const [load] = useLoad(
    (signal) => Promise.all([getExam(examId, signal), getStudySession(examId, 'plan', signal)]),
    examId,
  );
  if (load.status !== 'ready') return <PageStatus load={load} />;

  const [{ exam }, { session }] = load.data;
  return <PracticeGate key={exam.id} exam={exam} session={session} />;
}

/** Everything that comes before practice: whose exam it is, whether it is over, any cards. */
function PracticeGate({ exam, session }: { exam: Exam; session: StudySession }) {
  const { user, profiles } = useSession();

  if (exam.ownerId !== user.id) {
    const owner = profiles.find((p) => p.id === exam.ownerId)?.displayName ?? 'הילד';
    return (
      <Notice exam={exam} title={`התרגול של ${owner}`}>
        <p className="lede">
          את התשובות עונים מהפרופיל של {owner}, כדי שהתוכנית תתאים למה שהוא או היא זוכרים.
          {session.cards.length > 0 ? ` בתרגול של היום: ${cardsText(session.cards.length)}.` : null}
        </p>
        <div className="actions">
          <Link to="/profiles" className="button">
            מעבר לפרופיל של {owner}
          </Link>
          <Link to={examPath(exam.id)} className="button button-quiet">
            חזרה למבחן
          </Link>
        </div>
      </Notice>
    );
  }

  if (session.phase === 'over') {
    return (
      <Notice exam={exam} title="המבחן כבר עבר">
        <p className="lede">
          אין יותר תרגול ב{exam.title}. מקווים שהלך טוב! למבחן הבא אפשר ליצור מבחן חדש.
        </p>
        <div className="actions">
          <Link to={newExamPath(user.id, user.id)} className="button">
            מבחן חדש
          </Link>
          <Link to={examsListPath(user.id, user.id)} className="button button-quiet">
            לכל המבחנים
          </Link>
        </div>
      </Notice>
    );
  }

  if (session.totalCards === 0) {
    return (
      <Notice exam={exam} title="עוד אין כרטיסיות לתרגל">
        <p className="lede">
          כדי להתחיל, מוסיפים למבחן מושגים והגדרות: אחד אחד, או רשימה שלמה מקובץ או מטקסט.
        </p>
        <div className="actions">
          <Link to={importPath(exam.id)} className="button">
            ייבוא כרטיסיות
          </Link>
          <Link to={examPath(exam.id)} className="button button-quiet">
            הוספה אחת אחת
          </Link>
        </div>
      </Notice>
    );
  }

  return <Practice exam={exam} first={session} />;
}

/** A page with one message and its actions, instead of practice. */
function Notice({ exam, title, children }: { exam: Exam; title: string; children: ReactNode }) {
  return (
    <div className="page">
      <section className="panel practice-notice" aria-labelledby="notice-title">
        <Link to={examPath(exam.id)} className="back-link">
          חזרה ל{exam.title}
        </Link>
        <h1 id="notice-title">{title}</h1>
        {children}
      </section>
    </div>
  );
}

type PracticeApi = ReturnType<typeof usePractice>;

function Practice({ exam, first }: { exam: Exam; first: StudySession }) {
  const practice = usePractice(exam.id, first);
  const { stage } = practice.state;
  useUnsavedGuard(practice.unsaved);
  // Leaving now would drop answers not saved yet, so the exit link asks first.
  const [confirmExit, setConfirmExit] = useState(false);

  return (
    <div className="page practice-page">
      <header className="practice-bar">
        <Link
          to={examPath(exam.id)}
          className="back-link"
          onClick={(event) => {
            if (!practice.unsaved) return;
            event.preventDefault();
            setConfirmExit(true);
          }}
        >
          {stage === 'practice' ? 'הפסקה' : `חזרה ל${exam.title}`}
        </Link>
        {stage === 'practice' ? <ProgressLine practice={practice} /> : null}
        {confirmExit && practice.unsaved ? (
          <div className="practice-problem practice-exit" role="alert">
            <p>חלק מהתשובות עוד לא נשמרו. אם יוצאים עכשיו, הן לא ייספרו.</p>
            <div className="actions">
              <button
                type="button"
                className="button button-quiet"
                onClick={() => setConfirmExit(false)}
              >
                להישאר
              </button>
              <Link to={examPath(exam.id)} className="link">
                יציאה בלי לשמור
              </Link>
            </div>
          </div>
        ) : null}
      </header>

      {stage === 'intro' ? <Intro exam={exam} practice={practice} /> : null}
      {stage === 'practice' ? <CardStage practice={practice} /> : null}
      {stage === 'done' ? <Finish exam={exam} practice={practice} /> : null}
    </div>
  );
}

/** "7 מתוך 14", announced politely after each answer. */
function ProgressLine({ practice }: { practice: PracticeApi }) {
  const { answered, queue } = practice.state;
  const total = answered + queue.length;
  return (
    <div className="practice-progress">
      <p aria-live="polite" aria-atomic="true">
        {total > 0 ? `${Math.min(answered + 1, total)} מתוך ${total}` : 'כמעט סיימנו'}
      </p>
      <span className="practice-track" aria-hidden="true">
        <span
          className="practice-fill"
          style={{ transform: `scaleX(${total > 0 ? answered / total : 1})` }}
        />
      </span>
    </div>
  );
}

/** Today's whole plan, past the daily time: offered at the start and at the finish. */
function LoadAllButton({ practice, label }: { practice: PracticeApi; label: string }) {
  return (
    <button
      type="button"
      className="link"
      disabled={practice.loading !== null}
      onClick={practice.loadAll}
    >
      {practice.loading === 'all' ? 'טוענים…' : label}
    </button>
  );
}

function Intro({ exam, practice }: { exam: Exam; practice: PracticeApi }) {
  const { session, error } = practice.state;
  const over = session.overCapacity;
  const lastLook = session.phase === 'examDay';
  return (
    <section className="panel practice-intro" aria-labelledby="intro-title">
      <h1 id="intro-title">{lastLook ? 'מבט אחרון לפני המבחן' : 'התרגול של היום'}</h1>
      <p className="practice-intro-exam">{exam.title}</p>
      <p className="practice-today">
        <mark>{todayText(session.cards.length, session.minutes)}</mark>
      </p>
      {session.phase === 'over' ? null : <p className="lede">{INTRO_TEXT[session.phase]}</p>}

      {over ? (
        <div className="practice-over" role="note">
          <p>
            התוכנית המלאה להיום צריכה {aboutMinutesText(over.minutesNeeded)}, יותר מ־
            {exam.dailyMinutes} הדקות שבחרתם. לכן {cardsText(over.deferred)} עוברות למחר.
          </p>
          <LoadAllButton practice={practice} label="להמשיך היום עם הכול" />
        </div>
      ) : null}

      <button
        type="button"
        className="button button-today button-large practice-start"
        autoFocus
        onClick={practice.start}
      >
        {lastLook ? 'התחלת המבט האחרון' : 'התחלת התרגול'}
      </button>
      <FormError message={error} />
    </section>
  );
}

function CardStage({ practice }: { practice: PracticeApi }) {
  const { state, reveal, grade, retry, failed } = practice;
  const card = state.queue[0];
  const answerRef = useRef<HTMLDivElement>(null);

  // After the flip the reveal button is gone: the answer takes focus, so a screen reader
  // reads it, and Tab leads on to the answers.
  useEffect(() => {
    if (state.revealed) answerRef.current?.focus({ preventScroll: true });
  }, [state.revealed]);

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
    const target = event.target as HTMLElement;
    if (target.closest('input, textarea, select, [contenteditable="true"]')) return;
    if (event.key === ' ' || event.key === 'Enter') {
      // A focused button or link answers Space and Enter by itself.
      if (target.closest('button, a') || state.revealed) return;
      event.preventDefault();
      reveal();
      return;
    }
    const choice = GRADES[Number(event.key) - 1];
    if (choice && state.revealed) {
      event.preventDefault();
      grade(choice.grade);
    }
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  const notice = state.notice ? (
    <p className="practice-note" role="status">
      {state.notice}
    </p>
  ) : null;

  const problem =
    failed || state.error ? (
      <div className="practice-problem" role="alert">
        <p>
          {state.error ??
            'חלק מהתשובות עוד לא נשמרו, כי אין חיבור לשרת. הן מחכות כאן: בדקו את החיבור ונסו שוב.'}
        </p>
        <button type="button" className="button button-quiet" onClick={retry}>
          ניסיון חוזר
        </button>
      </div>
    ) : null;

  if (!card) {
    return (
      <section className="practice-wait" aria-busy={!problem}>
        {notice}
        {problem ?? <p className="lede">שומרים ובודקים אם נשאר עוד משהו להיום…</p>}
      </section>
    );
  }

  const size = Math.max(card.front.length, state.revealed ? card.back.length : 0);
  return (
    <section
      className="practice-stage"
      aria-label={state.session.phase === 'examDay' ? 'מבט אחרון' : 'תרגול'}
    >
      {notice}
      {problem}
      <div
        className="flashcard"
        data-revealed={state.revealed}
        data-size={size > 300 ? 'long' : size > 90 ? 'medium' : undefined}
        // A new card (or the same card again) starts on its front, without flipping back.
        key={state.answered}
      >
        <div className="flashcard-face flashcard-front" aria-hidden={state.revealed}>
          <span className="flashcard-kind">{KIND_LABEL[card.kind]}</span>
          <p className="flashcard-text" dir="auto">
            {card.front}
          </p>
        </div>
        <div
          className="flashcard-face flashcard-back"
          ref={answerRef}
          tabIndex={-1}
          aria-hidden={!state.revealed}
        >
          <span className="flashcard-kind">{KIND_LABEL[card.kind]}</span>
          <p className="flashcard-question" dir="auto">
            {card.front}
          </p>
          <p className="flashcard-text" dir="auto">
            {card.back}
          </p>
        </div>
      </div>

      <div className="practice-actions">
        {state.revealed ? (
          <fieldset className="grades">
            <legend>כמה טוב זכרתם?</legend>
            {GRADES.map((choice, index) => (
              <button
                key={choice.grade}
                type="button"
                className="grade"
                data-grade={choice.grade}
                onClick={() => grade(choice.grade)}
              >
                <span className="grade-label">{choice.label}</span>
                <span className="grade-hint">{choice.hint}</span>
                <kbd className="key-hint" aria-hidden="true">
                  {index + 1}
                </kbd>
              </button>
            ))}
          </fieldset>
        ) : (
          <button type="button" className="button reveal" autoFocus onClick={reveal}>
            הצגת התשובה
            <kbd className="key-hint" aria-hidden="true">
              רווח
            </kbd>
          </button>
        )}
      </div>
    </section>
  );
}

function finishTitle(phase: Phase, finishedNow: boolean, answeredToday: number) {
  if (phase === 'over') return 'המבחן כבר עבר';
  if (phase === 'examDay') return 'בהצלחה במבחן!';
  if (finishedNow) return 'סיימתם להיום';
  return answeredToday > 0 ? 'התרגול של היום כבר נעשה' : 'אין מה לתרגל היום';
}

function Finish({ exam, practice }: { exam: Exam; practice: PracticeApi }) {
  const { user } = useSession();
  const { session, answered, error, notice } = practice.state;
  const lastLook = session.phase === 'examDay';
  const over = session.phase === 'over';
  const finishedNow = answered > 0;
  const deferred = session.overCapacity?.deferred ?? 0;
  const headingRef = useRef<HTMLHeadingElement>(null);

  // The card and its buttons are gone: focus goes to the result, which is read out.
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <section className="panel practice-finish" aria-labelledby="finish-title">
      <TearOff daysLeft={over ? -1 : exam.daysLeft} tear={finishedNow && !lastLook && !over} />
      <div className="practice-finish-copy">
        <h1 id="finish-title" tabIndex={-1} ref={headingRef}>
          {finishTitle(session.phase, finishedNow, session.answeredToday)}
        </h1>
        <p className="lede">
          {session.answeredToday > 0
            ? `היום עניתם על ${cardsText(session.answeredToday)} ב${exam.title}. `
            : null}
          {over ? notice : lastLook ? 'עכשיו נשאר רק להגיע רגועים.' : tomorrowText(exam.daysLeft)}
        </p>
        {deferred > 0 ? (
          <p className="lede">
            {cardsText(deferred)} חיכו למחר כי נגמר הזמן היומי.{' '}
            <LoadAllButton practice={practice} label="להמשיך איתן עכשיו" />
          </p>
        ) : null}
        {deferred === 0 && session.moreNewCards > 0 ? <LearnMore practice={practice} /> : null}
        <FormError message={error} />
        <div className="actions">
          <Link to={examsListPath(exam.ownerId, user.id)} className="button">
            חזרה למבחנים
          </Link>
        </div>
      </div>
    </section>
  );
}

/**
 * "Learn more": brings the next new cards forward. The plan is recomputed every day, so the days
 * ahead simply get fewer new cards; the copy says so.
 */
function LearnMore({ practice }: { practice: PracticeApi }) {
  const count = practice.state.session.moreNewCards;
  return (
    <div className="practice-more">
      <p>
        רוצים להמשיך? אפשר ללמוד כבר עכשיו {cardsText(count)} מהימים הבאים, והם יהיו קצרים יותר.
      </p>
      <button
        type="button"
        className="button button-quiet"
        disabled={practice.loading !== null}
        onClick={practice.learnMore}
      >
        {practice.loading === 'more' ? 'טוענים…' : `ללמוד עוד ${cardsText(count)}`}
      </button>
    </div>
  );
}

/**
 * Today's sheet tears off the countdown pad and tomorrow's shows under it: the finish line.
 * Decorative; the heading next to it says it in words.
 */
function TearOff({ daysLeft, tear }: { daysLeft: number; tear: boolean }) {
  return (
    <div className="tear" aria-hidden="true">
      <SheetFace daysLeft={tear ? daysLeft - 1 : daysLeft} tomorrow={tear} />
      {tear ? <SheetFace daysLeft={daysLeft} torn /> : null}
    </div>
  );
}

/** `tomorrow`: the sheet left once today's is torn off, labelled "מחר" under the number. */
function SheetFace({
  daysLeft,
  torn,
  tomorrow,
}: {
  daysLeft: number;
  torn?: boolean;
  tomorrow?: boolean;
}) {
  const { big, unit } = sheetOf(daysLeft);
  return (
    <div className={torn ? 'sheet tear-torn' : 'sheet'}>
      <div className="sheet-binding" />
      <div className="sheet-body">
        <span className="sheet-number" data-word={daysLeft <= 0 ? 'true' : undefined}>
          {big}
        </span>
        {unit ? <span className="sheet-unit">{unit}</span> : null}
      </div>
      {tomorrow ? (
        <p className="sheet-today">
          <mark>מחר</mark>
        </p>
      ) : null}
    </div>
  );
}
