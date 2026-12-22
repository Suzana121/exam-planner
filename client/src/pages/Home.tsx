import { Link, useSearchParams } from 'react-router';
import type { Profile } from '../api/auth';
import { listExams, type ExamListItem } from '../api/exams';
import { useSession } from '../auth/AuthContext';
import { DaysStub } from '../components/DaysStub';
import { FormError } from '../components/FormError';
import { SignedInMasthead } from '../components/SignedInMasthead';
import { useLoad } from '../hooks/useLoad';
import { cardCountText, daysLeftText, formatDay } from '../lib/format';
import { examPath, examsListPath, newExamPath, practicePath } from '../lib/paths';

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
