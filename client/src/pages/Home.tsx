import { useEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { Profile } from '../api/auth';
import { listClassrooms } from '../api/classrooms';
import { listExams, type ExamListItem, type LearnerSummary } from '../api/exams';
import { getFamilyOverview, type ChildOverview } from '../api/overview';
import { getStudySession, type StudySession } from '../api/study';
import { useSession } from '../auth/AuthContext';
import { ClassroomsStatus, NoClassroomsYet, TeachingCards } from '../classrooms/ClassroomCards';
import { HOME_CLASSROOMS } from '../classrooms/classrooms';
import { SourceChip } from '../classrooms/SourceChip';
import { ActivityChart } from '../components/ActivityChart';
import { CountdownSheet } from '../components/CountdownSheet';
import { FormError } from '../components/FormError';
import { LearnerTabs } from '../components/LearnerTabs';
import { ReadinessMeter } from '../components/ReadinessMeter';
import { useLearnerParam } from '../hooks/useLearnerParam';
import { useLoad } from '../hooks/useLoad';
import {
  aboutMinutesText,
  cardCountText,
  cardsText,
  daysLeftText,
  headingDateOf,
  localToday,
  monthDayOf,
  newCardsText,
  practiceLabel,
  shortDay,
  tomorrowText,
} from '../lib/format';
import {
  CLASSROOMS_PATH,
  examPath,
  examsListPath,
  importPath,
  newExamPath,
  practicePath,
  progressPath,
} from '../lib/paths';
import { streakText, todayStatusText, weekDaysText } from '../progress/insights';
import { useOwnExams, type ExamsLoad } from '../shell/AppShell';
import { ownListTitle } from '../lib/accountTypes';
import { focusExamOf, showsChildren, showsTeaching } from '../shell/nav';

/**
 * The signed-in home: what to study today, then every exam. A guardian can switch to the list
 * of each child (`?learner=<id>`) and manage it from here.
 */
export function Home() {
  const session = useSession();
  const { user } = session;
  const { learner, children, isSelf } = useLearnerParam();
  const tabs = (
    <LearnerTabs label="של מי המבחנים" pathFor={(learnerId) => examsListPath(learnerId, user.id)} />
  );

  return isSelf ? (
    <OwnHome tabs={tabs} family={showsChildren(session)} hasChildren={children.length > 0} />
  ) : (
    <ChildHome learner={learner} tabs={tabs} />
  );
}

/**
 * The profile's own home. Its exams come from the shell, which already loaded them. `family`
 * matches the nav's "הילדים" (`showsChildren`), so a parent without child profiles yet is
 * invited to add one.
 */
function OwnHome({
  tabs,
  family,
  hasChildren,
}: {
  tabs: ReactNode;
  family: boolean;
  hasChildren: boolean;
}) {
  const { user } = useSession();
  const { load: exams, refresh } = useOwnExams();
  // The shell loads the list once per profile; coming home over an older list reloads it.
  const loadedOnMount = useRef(exams.status === 'ready');
  useEffect(() => {
    if (loadedOnMount.current) refresh();
  }, [refresh]);

  return (
    <div className="page home">
      <header className="home-head">
        <div>
          <p className="home-date">{headingDateOf(localToday())}</p>
          <h1>מה לומדים היום</h1>
        </div>
        {exams.status === 'ready' ? (
          <p className="home-week">{weekDaysText(exams.data.learner.week)}</p>
        ) : null}
      </header>
      {tabs}

      {exams.status === 'ready' ? (
        <TodayHero exams={exams.data.exams} />
      ) : (
        <ExamsStatus load={exams} />
      )}

      {user.isChild ? null : <HomeClassrooms />}

      {exams.status === 'ready' && exams.data.exams.length > 0 ? (
        <section aria-labelledby="exams-title" className="home-section">
          <h2 id="exams-title">{ownListTitle(user.accountType)}</h2>
          <ExamGrid
            exams={exams.data.exams}
            learner={exams.data.learner}
            canPractice
            newExam={newExamPath(user.id, user.id)}
          />
        </section>
      ) : null}

      {family ? hasChildren ? <FamilyOverview selfId={user.id} /> : <FamilyInvite /> : null}
    </div>
  );
}

/**
 * The classrooms of anyone who teaches (`showsTeaching`), above their material: the newest few
 * and the way to all of them. Loads on its own, alongside the exams; for other adults it shows
 * nothing, unless the list says they teach after all.
 */
function HomeClassrooms() {
  const session = useSession();
  const [load] = useLoad((signal) => listClassrooms(undefined, signal), session.user.id);
  const teaching = load.status === 'ready' ? load.data.teaching : [];
  if (!showsTeaching(session, teaching.length)) return null;

  return (
    <section className="home-section" aria-labelledby="classes-title">
      <div className="section-head">
        <h2 id="classes-title">הכיתות שלי</h2>
        {teaching.length > 0 ? (
          <Link to={CLASSROOMS_PATH} className="link">
            כל הכיתות
          </Link>
        ) : null}
      </div>
      {load.status !== 'ready' ? (
        <ClassroomsStatus load={load} />
      ) : teaching.length > 0 ? (
        <TeachingCards classrooms={teaching.slice(0, HOME_CLASSROOMS)} />
      ) : (
        <NoClassroomsYet />
      )}
    </section>
  );
}

/** A guardian looking at one child's exams: no practice from here, the child answers. */
function ChildHome({ learner, tabs }: { learner: Profile; tabs: ReactNode }) {
  const { user } = useSession();
  const [exams] = useLoad((signal) => listExams(learner.id, signal), learner.id);
  const newExam = newExamPath(learner.id, user.id);

  return (
    <div className="page home">
      <header className="home-head">
        <h1>המבחנים של {learner.displayName}</h1>
      </header>
      {tabs}
      {exams.status !== 'ready' ? (
        <ExamsStatus load={exams} />
      ) : exams.data.exams.length === 0 ? (
        <div className="panel empty-state">
          <p className="lede">
            ל{learner.displayName} עוד אין מבחנים. הוסיפו את המבחן הקרוב, ואת החומר שלו.
          </p>
          <Link to={newExam} className="button">
            מבחן חדש
          </Link>
        </div>
      ) : (
        <ExamGrid
          exams={exams.data.exams}
          learner={exams.data.learner}
          canPractice={false}
          newExam={newExam}
        />
      )}
    </div>
  );
}

function ExamsStatus({ load }: { load: Exclude<ExamsLoad, { status: 'ready' }> }) {
  return load.status === 'error' ? (
    <FormError message={load.error} />
  ) : (
    <p className="lede" aria-busy="true">
      טוענים את המבחנים…
    </p>
  );
}

/**
 * The one panel that says what to do now: the exam today is about on its tear-off sheet,
 * today's plan, and the way into practice.
 */
function TodayHero({ exams }: { exams: ExamListItem[] }) {
  const { user } = useSession();
  const focus = focusExamOf(exams);

  if (!focus) {
    return (
      <section className="hero-panel" aria-labelledby="today-title">
        <div className="hero-copy">
          <h2 id="today-title">
            {exams.length === 0 ? 'מתחילים במבחן הקרוב' : 'אין מבחנים קרובים'}
          </h2>
          <p className="lede">
            {user.isChild
              ? 'מוסיפים את תאריך המבחן, ואחר כך את המושגים. אפשר גם לבקש מההורה.'
              : 'מוסיפים את תאריך המבחן, ואחר כך את המושגים. כל יום תחכה כאן תוכנית קצרה.'}
          </p>
          <div className="actions">
            <Link to={newExamPath(user.id, user.id)} className="button button-today">
              מבחן חדש
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="hero-panel" aria-labelledby="today-title">
      <CountdownSheet daysLeft={focus.daysLeft} examTitle={focus.title} />
      {focus.cardCount === 0 ? (
        <div className="hero-copy">
          <h2 id="today-title">עוד אין כרטיסיות ב{focus.title}</h2>
          <p className="lede">
            מוסיפים מושגים והגדרות: אחד אחד, או רשימה שלמה מקובץ, מטקסט או מסיכום. מחר כבר תחכה כאן
            תוכנית.
          </p>
          <div className="actions">
            <Link to={importPath(focus.id)} className="button button-today">
              ייבוא כרטיסיות
            </Link>
            <Link to={examPath(focus.id)} className="link">
              הוספה אחת אחת
            </Link>
          </div>
        </div>
      ) : (
        <TodayPlan
          exam={focus}
          // Loaded again after an answer elsewhere changed today's count.
          loadKey={`${focus.id}:${focus.cardCount}:${focus.answeredToday}`}
        />
      )}
    </section>
  );
}

const PLAN_TEXT = {
  learning: 'מראים את הכרטיסייה, נזכרים בתשובה, ואז בודקים. כל תשובה נשמרת מיד.',
  finalReview: 'הימים האחרונים לפני המבחן: עוברים פעם אחרונה על הכול.',
  examDay: 'המבחן היום. מבט אחרון קצר על הכרטיסיות שהכי כדאי לרענן, בלי חובה לסיים.',
} as const;

function TodayPlan({ exam, loadKey }: { exam: ExamListItem; loadKey: string }) {
  const [load] = useLoad((signal) => getStudySession(exam.id, 'plan', signal), loadKey);

  if (load.status === 'error') {
    return (
      <div className="hero-copy">
        <h2 id="today-title">התוכנית של היום</h2>
        <FormError message={load.error} />
      </div>
    );
  }
  // The heading holds its place while the plan loads, so the panel does not jump.
  const session = load.status === 'ready' ? load.data.session : null;

  if (session && session.cards.length === 0) {
    return (
      <div className="hero-copy">
        <h2 id="today-title">
          {session.answeredToday > 0 ? 'התרגול של היום הושלם ✓' : 'אין מה לתרגל היום'}
        </h2>
        <p className="lede">
          {session.answeredToday > 0
            ? `היום עניתם על ${cardsText(session.answeredToday)} ב${exam.title}. `
            : null}
          {tomorrowText(exam.daysLeft)}
        </p>
        <div className="actions">
          <Link to={progressPath(exam.id)} className="link">
            ההתקדמות ב{exam.title}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="hero-copy" aria-busy={session ? undefined : true}>
      <h2 id="today-title">
        {session ? `התוכנית של היום: ${aboutMinutesText(session.minutes)}` : 'התוכנית של היום'}
      </h2>
      <p className="lede">
        {session && session.phase !== 'over' ? PLAN_TEXT[session.phase] : '\u00a0'}
      </p>
      {session ? <PlanChips session={session} examTitle={exam.title} /> : null}
      <div className="actions">
        <Link to={practicePath(exam.id)} className="button button-today button-large">
          {practiceLabel(session?.phase)}
        </Link>
      </div>
    </div>
  );
}

/** What today's plan holds, by kind: chips, each with its number in words. */
function PlanChips({ session, examTitle }: { session: StudySession; examTitle: string }) {
  let fresh = 0;
  for (const card of session.cards) if (card.kind === 'new') fresh += 1;
  const reviews = session.cards.length - fresh;
  return (
    <ul className="chips">
      {reviews > 0 ? <li className="chip">{cardsText(reviews)} לחזרה</li> : null}
      {fresh > 0 ? <li className="chip">{newCardsText(fresh)}</li> : null}
      <li className="chip">{examTitle}</li>
    </ul>
  );
}

/** Every exam as a card, a tile to add one, and the week's practice. */
function ExamGrid({
  exams,
  learner,
  canPractice,
  newExam,
}: {
  exams: ExamListItem[];
  learner: LearnerSummary;
  canPractice: boolean;
  newExam: string;
}) {
  const { week } = learner;
  return (
    <div className="card-grid">
      <ul className="exam-cards">
        {exams.map((exam) => (
          <ExamCard key={exam.id} exam={exam} canPractice={canPractice} />
        ))}
        <li>
          <Link to={newExam} className="add-tile">
            + מבחן חדש
          </Link>
        </li>
      </ul>
      <section className="panel week-panel" aria-labelledby="week-title">
        <h3 id="week-title">השבוע</h3>
        <ActivityChart
          days={week}
          caption={`תשובות בכל יום, מ${shortDay(week[0]!.day)} עד היום.`}
        />
        <p className="panel-note">{streakText(learner.streak, learner.answeredToday)}</p>
      </section>
    </div>
  );
}

function ExamCard({ exam, canPractice }: { exam: ExamListItem; canPractice: boolean }) {
  const ahead = exam.daysLeft >= 0;
  return (
    <li className="exam-card" data-past={ahead ? undefined : 'true'}>
      <div className="exam-card-head">
        {/* The title link covers the whole card; the practice button sits above it. */}
        <Link to={examPath(exam.id)} className="exam-card-title">
          {exam.title}
        </Link>
        <span className="exam-card-date">{monthDayOf(exam.examDate)}</span>
      </div>
      {exam.from ? <SourceChip from={exam.from} /> : null}
      <p className="exam-card-meta">
        {exam.daysLeft === 0 ? <mark>{daysLeftText(0)}</mark> : daysLeftText(exam.daysLeft)}
        {', '}
        {cardCountText(exam.cardCount)}
      </p>
      {exam.cardCount > 0 ? <ReadinessMeter value={exam.readiness} /> : null}
      {exam.cardCount > 0 && ahead ? (
        <div className="exam-card-foot">
          <span className="exam-card-today">{todayStatusText(exam.answeredToday)}</span>
          {canPractice ? (
            <Link
              to={practicePath(exam.id)}
              className="button button-quiet button-small exam-practice"
              aria-label={`תרגול ב${exam.title}`}
            >
              תרגול
            </Link>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/**
 * For a guardian: each child at a glance (practised today, streak, readiness per exam).
 * Loads on its own, alongside the guardian's own exams.
 */
function FamilyOverview({ selfId }: { selfId: string }) {
  const [load] = useLoad((signal) => getFamilyOverview(signal), selfId);

  return (
    <section className="home-section" aria-labelledby="family-title">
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

/** A parent with no child profiles yet: the family section, with the way to add one. */
function FamilyInvite() {
  return (
    <section className="home-section" aria-labelledby="family-title">
      <h2 id="family-title">הילדים היום</h2>
      <div className="panel empty-state">
        <p className="lede">
          עוד אין כאן פרופילים לילדים. מוסיפים פרופיל לכל ילד, ואז רואים כאן כל יום מה תרגלו.
        </p>
        <Link to="/children" className="button">
          הוספת פרופיל לילד
        </Link>
      </div>
    </section>
  );
}

function ChildSummary({ child, selfId }: { child: ChildOverview; selfId: string }) {
  const upcoming = child.exams.filter((exam) => exam.daysLeft >= 0);
  return (
    <li className="panel family-child">
      <div className="family-child-head">
        <Link to={examsListPath(child.id, selfId)} className="family-child-name">
          {child.displayName}
        </Link>
        <span className="chip" data-tone={child.answeredToday > 0 ? 'ok' : undefined}>
          {todayStatusText(child.answeredToday)}
        </span>
      </div>
      <p className="panel-note">{streakText(child.streak, child.answeredToday)}</p>
      {upcoming.length === 0 ? (
        <p className="panel-note">אין מבחנים קרובים.</p>
      ) : (
        <ul className="family-exams">
          {upcoming.map((exam) => (
            <li key={exam.id}>
              <Link to={progressPath(exam.id)} className="family-exam">
                <span className="family-exam-title">{exam.title}</span>
                <span className="family-exam-when">{daysLeftText(exam.daysLeft)}</span>
                {exam.from ? <SourceChip from={exam.from} /> : null}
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
