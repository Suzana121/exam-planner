import { Link, useParams } from 'react-router';
import { getExam, type Exam } from '../api/exams';
import { getProgress, getStudySession, type ExamProgress, type StudySession } from '../api/study';
import { useSession } from '../auth/AuthContext';
import { ActivityChart } from '../components/ActivityChart';
import { CountdownSheet } from '../components/CountdownSheet';
import { Masthead } from '../components/Masthead';
import { PageStatus } from '../components/PageStatus';
import { ReadinessMeter } from '../components/ReadinessMeter';
import { useLoad } from '../hooks/useLoad';
import { daysLeftText, formatDay, shortDay, todayText } from '../lib/format';
import { examPath, importPath, practicePath } from '../lib/paths';
import {
  adviceOf,
  finalSummaryText,
  forecastMinutesText,
  readinessText,
  streakText,
} from '../progress/insights';

/** /exams/:examId/progress: "am I on track?" and "did I practise this week?" */
export function ExamProgressPage() {
  const examId = useParams().examId ?? '';
  // The three requests start together.
  const [load] = useLoad(
    (signal) =>
      Promise.all([
        getExam(examId, signal),
        getProgress(examId, signal),
        getStudySession(examId, false, signal),
      ]),
    examId,
  );
  if (load.status !== 'ready') return <PageStatus load={load} />;

  const [{ exam }, { progress }, { session }] = load.data;
  return <ProgressView exam={exam} progress={progress} session={session} />;
}

function ProgressView({
  exam,
  progress,
  session,
}: {
  exam: Exam;
  progress: ExamProgress;
  session: StudySession;
}) {
  const { user, profiles } = useSession();
  const isOwn = exam.ownerId === user.id;
  const ownerName = profiles.find((p) => p.id === exam.ownerId)?.displayName ?? '';
  const { counts, activity, phase } = progress;
  const hasCards = counts.total > 0;
  const isOver = phase === 'over';
  const advice = adviceOf(progress, session);
  const canPractise = isOwn && !isOver && session.cards.length > 0;

  return (
    <main className="page">
      <Masthead>
        <Link to={examPath(exam.id)} className="link">
          חזרה למבחן
        </Link>
      </Masthead>

      <section className="progress-page" aria-labelledby="progress-title">
        <header className="progress-head">
          <h1 id="progress-title">ההתקדמות ב{exam.title}</h1>
          <p className="lede">
            {daysLeftText(exam.daysLeft)}, {formatDay(exam.examDate)}.
            {isOwn ? null : ` המבחן של ${ownerName}.`}
          </p>
        </header>

        <div className="progress-hero">
          <CountdownSheet
            daysLeft={exam.daysLeft}
            examTitle={exam.title}
            today={isOver ? undefined : sheetTodayText(session, activity.answeredToday)}
          />

          <div className="progress-readiness">
            <h2>מוכנות למבחן</h2>
            <ReadinessMeter value={progress.readiness} size="large" />
            <p className="progress-explain">{readinessText(counts.mastered, counts.total)}</p>
          </div>
        </div>

        {isOver ? (
          <p className="progress-advice">
            {finalSummaryText(progress.readiness, activity.totalAnswers)}
          </p>
        ) : advice || canPractise ? (
          <div className="progress-advice">
            {advice ? <p>{advice}</p> : null}
            {canPractise ? (
              <Link to={practicePath(exam.id)} className="button button-today">
                {phase === 'examDay' ? 'מבט אחרון לפני המבחן' : 'לתרגול של היום'}
              </Link>
            ) : null}
          </div>
        ) : null}

        {hasCards ? (
          <>
            <Counts counts={counts} />
            <Activity activity={activity} />
            {progress.forecast.length > 0 ? (
              <Forecast forecast={progress.forecast} session={session} />
            ) : null}
          </>
        ) : (
          <div className="empty-state">
            <p className="lede">
              עוד אין כרטיסיות במבחן הזה. מוסיפים אותן בדף המבחן, או מייבאים רשימה מקובץ.
            </p>
            <Link to={importPath(exam.id)} className="button">
              ייבוא כרטיסיות
            </Link>
          </div>
        )}
      </section>
    </main>
  );
}

/** Under the sheet: what is left today, or that today's practice is done. */
function sheetTodayText(session: StudySession, answeredToday: number) {
  if (session.cards.length > 0) return todayText(session.cards.length, session.minutes);
  return answeredToday > 0 ? 'התרגול הושלם ✓' : undefined;
}

const COUNT_ROWS = [
  { key: 'new', label: 'עוד לא נלמדו' },
  { key: 'learning', label: 'בלמידה' },
  { key: 'mastered', label: 'ידועות היטב' },
  { key: 'dueToday', label: 'לחזרה היום' },
  { key: 'overdue', label: 'מהן מחכות מימים קודמים' },
] as const;

function Counts({ counts }: { counts: ExamProgress['counts'] }) {
  return (
    <section className="progress-block" aria-labelledby="counts-title">
      <h2 id="counts-title">הכרטיסיות</h2>
      <dl className="counts">
        {COUNT_ROWS.map(({ key, label }) => (
          <div key={key} className="counts-item">
            <dt>{label}</dt>
            <dd>{counts[key].toLocaleString('he-IL')}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Activity({ activity }: { activity: ExamProgress['activity'] }) {
  const weekTotal = activity.days.reduce((sum, day) => sum + day.answers, 0);
  return (
    <section className="progress-block" aria-labelledby="activity-title">
      <h2 id="activity-title">שבעת הימים האחרונים</h2>
      <p className="progress-streak">{streakText(activity.streak, activity.answeredToday)}</p>
      {activity.totalAnswers === 0 ? (
        <p className="empty">עוד אין תשובות. אחרי התרגול הראשון יופיע כאן כמה תורגל בכל יום.</p>
      ) : (
        <ActivityChart
          days={activity.days}
          caption={`תשובות בכל יום, מ${shortDay(activity.days[0]!.day)} עד היום. סך הכול השבוע: ${weekTotal}.`}
        />
      )}
    </section>
  );
}

function Forecast({
  forecast,
  session,
}: {
  forecast: ExamProgress['forecast'];
  session: StudySession;
}) {
  return (
    <section className="progress-block" aria-labelledby="forecast-title">
      <h2 id="forecast-title">הימים הקרובים</h2>
      <table className="forecast">
        <thead>
          <tr>
            <th scope="col">יום</th>
            <th scope="col">חדשות</th>
            <th scope="col">חזרות</th>
            <th scope="col">זמן</th>
          </tr>
        </thead>
        <tbody>
          {forecast.map((day, i) => (
            <tr key={day.day}>
              <th scope="row">{i === 0 ? 'היום' : i === 1 ? 'מחר' : shortDay(day.day)}</th>
              <td>{day.newCards}</td>
              <td>{day.reviews}</td>
              <td>{forecastMinutesText(day.minutes)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {session.overCapacity ? (
        <p className="progress-note">
          השורה של היום מראה את כל מה שצריך כדי לעמוד בתוכנית. בזמן היומי נכנסות{' '}
          {session.cards.length} כרטיסיות, ו־{session.overCapacity.deferred} עוברות למחר, אלא אם
          ממשיכים היום עם הכול במסך התרגול.
        </p>
      ) : null}
      <p className="progress-note">
        החזרות של הימים הבאים יכולות לגדול: כל תשובה קובעת מתי הכרטיסייה תחזור.
      </p>
    </section>
  );
}
