import { Link, useSearchParams } from 'react-router';
import type { Profile } from '../api/auth';
import { listExams, type ExamListItem } from '../api/exams';
import { getFamilyOverview, type ChildOverview } from '../api/overview';
import { useSession } from '../auth/AuthContext';
import { DaysStub } from '../components/DaysStub';
import { FormError } from '../components/FormError';
import { ReadinessMeter } from '../components/ReadinessMeter';
import { SignedInMasthead } from '../components/SignedInMasthead';
import { useLoad } from '../hooks/useLoad';
import { cardCountText, daysLeftText, formatDay } from '../lib/format';
import { examPath, examsListPath, newExamPath, practicePath, progressPath } from '../lib/paths';
import { streakText, todayStatusText } from '../progress/insights';

/**
 * The signed-in home: the exams of the active profile. A guardian can switch to the list of
 * each child (`?learner=<id>`) and manage it from here.
 */
export function Home() {
  const { user, profiles } = useSession();
  const [params] = useSearchParams();
  const children = user.isChild ? [] : profiles.filter((profile) => profile.isChild);
  // An unknown id (a removed child, an edited link) falls back to the guardian's own list.
  const learner = children.find((child) => child.id === params.get('learner')) ?? user;
  const learnerId = learner.id === user.id ? undefined : learner.id;

  const [exams] = useLoad((signal) => listExams(learnerId, signal), learner.id);
  const newExam = newExamPath(learner.id, user.id);

  return (
    <main className="page">
      <SignedInMasthead />

      <section className="exams" aria-labelledby="exams-title">
        <div className="exams-head">
          <h1 id="exams-title">
            {learnerId ? `המבחנים של ${learner.displayName}` : 'המבחנים שלי'}
          </h1>
          {children.length > 0 ? (
            <LearnerTabs self={user} learners={children} currentId={learner.id} />
          ) : null}
        </div>

        {exams.status === 'loading' ? (
          <p className="lede" aria-busy="true">
            טוענים את המבחנים…
          </p>
        ) : exams.status === 'error' ? (
          <FormError message={exams.error} />
        ) : exams.data.exams.length === 0 ? (
          <div className="empty-state">
            <p className="lede">
              {learnerId
                ? `ל${learner.displayName} עוד אין מבחנים. הוסיפו את המבחן הקרוב, ואת החומר שלו.`
                : user.isChild
                  ? 'עוד אין לך מבחנים. אפשר להוסיף מבחן לבד, או לבקש מההורה.'
                  : 'עוד אין מבחנים. מתחילים בתאריך של המבחן הקרוב, ואחר כך מוסיפים את החומר.'}
            </p>
            <Link to={newExam} className="button">
              מבחן חדש
            </Link>
          </div>
        ) : (
          <>
            <p className="learner-streak">
              {streakText(exams.data.learner.streak, exams.data.learner.answeredToday)}
            </p>
            <ul className="exam-list">
              {exams.data.exams.map((exam) => (
                <ExamRow key={exam.id} exam={exam} canPractice={!learnerId} />
              ))}
            </ul>
            <Link to={newExam} className="button button-quiet exams-add">
              מבחן חדש
            </Link>
          </>
        )}

        {!learnerId && children.length > 0 ? <FamilyOverview selfId={user.id} /> : null}
      </section>
    </main>
  );
}

function ExamRow({ exam, canPractice }: { exam: ExamListItem; canPractice: boolean }) {
  return (
    <li className="exam-item">
      <Link to={examPath(exam.id)} className="exam-row">
        <DaysStub daysLeft={exam.daysLeft} />
        <span className="exam-row-text">
          <span className="exam-row-title">{exam.title}</span>
          <span className="exam-row-meta">
            {exam.daysLeft === 0 ? <mark>{daysLeftText(0)}</mark> : daysLeftText(exam.daysLeft)}
            {', '}
            {formatDay(exam.examDate)}
          </span>
          <span className="exam-row-meta">{cardCountText(exam.cardCount)}</span>
          {exam.cardCount > 0 ? (
            <span className="exam-row-progress">
              <ReadinessMeter value={exam.readiness} />
              {exam.daysLeft >= 0 ? (
                <span className="exam-row-today">{todayStatusText(exam.answeredToday)}</span>
              ) : null}
            </span>
          ) : null}
        </span>
      </Link>
      {canPractice && exam.cardCount > 0 && exam.daysLeft >= 0 ? (
        <Link
          to={practicePath(exam.id)}
          className="button button-today exam-practice"
          aria-label={`תרגול ב${exam.title}`}
        >
          תרגול
        </Link>
      ) : null}
    </li>
  );
}

/** Notebook tab dividers: one per learner the guardian looks after. */
function LearnerTabs({
  self,
  learners,
  currentId,
}: {
  self: Profile;
  learners: Profile[];
  currentId: string;
}) {
  return (
    <nav className="tabs" aria-label="של מי המבחנים">
      {[self, ...learners].map((profile) => (
        <Link
          key={profile.id}
          to={examsListPath(profile.id, self.id)}
          className="tab"
          aria-current={profile.id === currentId ? 'page' : undefined}
        >
          {profile.id === self.id ? 'שלי' : profile.displayName}
        </Link>
      ))}
    </nav>
  );
}

/**
 * For a guardian: each child at a glance (practised today, streak, readiness per exam).
 * Loads on its own, alongside the guardian's own exams.
 */
function FamilyOverview({ selfId }: { selfId: string }) {
  const [load] = useLoad((signal) => getFamilyOverview(signal), selfId);

  return (
    <section className="family" aria-labelledby="family-title">
      <h2 id="family-title">הילדים היום</h2>
      {load.status === 'loading' ? (
        <p className="lede" aria-busy="true">
          טוענים…
        </p>
      ) : load.status === 'error' ? (
        <FormError message={load.error} />
      ) : (
        <ul className="family-list">
          {load.data.children.map((child) => (
            <ChildSummary key={child.id} child={child} selfId={selfId} />
          ))}
        </ul>
      )}
    </section>
  );
}

function ChildSummary({ child, selfId }: { child: ChildOverview; selfId: string }) {
  const upcoming = child.exams.filter((exam) => exam.daysLeft >= 0);
  return (
    <li className="family-child">
      <div className="family-child-head">
        <Link to={examsListPath(child.id, selfId)} className="family-child-name">
          {child.displayName}
        </Link>
        <span
          className="family-child-today"
          data-done={child.answeredToday > 0 ? 'true' : undefined}
        >
          {todayStatusText(child.answeredToday)}
        </span>
      </div>
      <p className="family-child-streak">{streakText(child.streak, child.answeredToday)}</p>
      {upcoming.length === 0 ? (
        <p className="family-child-empty">אין מבחנים קרובים.</p>
      ) : (
        <ul className="family-exams">
          {upcoming.map((exam) => (
            <li key={exam.id}>
              <Link to={progressPath(exam.id)} className="family-exam">
                <span className="family-exam-title">{exam.title}</span>
                <span className="family-exam-when">{daysLeftText(exam.daysLeft)}</span>
                {exam.cardCount > 0 ? (
                  <ReadinessMeter value={exam.readiness} />
                ) : (
                  <span className="family-exam-empty">{cardCountText(0)}</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
