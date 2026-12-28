import { Link, useParams } from 'react-router';
import {
  getMaterialProgress,
  type HardCard,
  type MaterialProgress,
  type StudentProgress,
} from '../api/classrooms';
import {
  byReadiness,
  hardCardText,
  lastPractisedText,
  practisedTodayText,
  streakText,
} from '../classrooms/materialProgress';
import { PageStatus } from '../components/PageStatus';
import { ReadinessMeter } from '../components/ReadinessMeter';
import { useLoad } from '../hooks/useLoad';
import { cardCountText, localToday, monthDayOf, whenText } from '../lib/format';
import { classroomPath } from '../lib/paths';

/** /classrooms/:id/materials/:assignmentId: how each student is doing on one shared material. */
export function MaterialProgressPage() {
  const { id = '', assignmentId = '' } = useParams();
  const [load] = useLoad(
    (signal) => getMaterialProgress(id, assignmentId, signal),
    `${id}/${assignmentId}`,
  );
  if (load.status !== 'ready') {
    return <PageStatus load={load} backTo={classroomPath(id)} backLabel="לכיתה" />;
  }
  return <MaterialProgressView classroomId={id} progress={load.data.progress} />;
}

function MaterialProgressView({
  classroomId,
  progress,
}: {
  classroomId: string;
  progress: MaterialProgress;
}) {
  const { assignment, students, hardCards, hardFrom } = progress;
  return (
    <div className="page">
      <header className="page-head">
        <Link to={classroomPath(classroomId)} className="back-link">
          לכיתה
        </Link>
        <h1>
          <bdi>{assignment.title}</bdi>
        </h1>
        <p className="lede">
          {whenText(assignment)}, {cardCountText(assignment.cardCount)}.
        </p>
      </header>

      <div className="material-progress-layout">
        <section className="panel students-panel" aria-labelledby="students-title">
          <h2 id="students-title">התלמידים</h2>
          {students.length === 0 ? (
            <p className="empty">
              עוד אין תלמידים בכיתה. את קוד ההצטרפות אפשר להעתיק{' '}
              <Link to={classroomPath(classroomId)} className="link">
                בדף הכיתה
              </Link>
              .
            </p>
          ) : (
            <>
              <p className="panel-note">{practisedTodayText(students)}</p>
              <StudentTable students={students} />
            </>
          )}
        </section>

        <HardCards cards={hardCards} from={hardFrom} />
      </div>
    </div>
  );
}

/**
 * One table. In a narrow panel (a container query) each row stacks and each cell names its
 * column (`data-label`). The explicit roles keep it a table for screen readers,
 * which some browsers stop announcing once `display` changes.
 */
function StudentTable({ students }: { students: StudentProgress[] }) {
  const today = localToday();
  return (
    <table className="student-table" role="table" aria-labelledby="students-title">
      <thead role="rowgroup">
        <tr role="row">
          <th role="columnheader" scope="col">
            תלמיד
          </th>
          <th role="columnheader" scope="col">
            מוכנות למבחן
          </th>
          <th role="columnheader" scope="col">
            תשובות היום
          </th>
          <th role="columnheader" scope="col">
            רצף
          </th>
          <th role="columnheader" scope="col">
            תרגול אחרון
          </th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {byReadiness(students).map((student) => (
          <tr key={student.id} role="row" data-deleted={student.examId === null || undefined}>
            <th role="rowheader" scope="row" className="student-name">
              <bdi>{student.displayName}</bdi>
            </th>
            {student.readiness === null ? (
              <td role="cell" colSpan={4} className="student-deleted">
                המבחן נמחק אצל התלמיד
              </td>
            ) : (
              <>
                <td role="cell" data-label="מוכנות למבחן" className="student-readiness">
                  <ReadinessMeter value={student.readiness} label={null} />
                </td>
                <td role="cell" data-label="תשובות היום" className="number">
                  {student.answeredToday.toLocaleString('he-IL')}
                </td>
                <td role="cell" data-label="רצף" className="number">
                  {streakText(student.streak)}
                </td>
                <td role="cell" data-label="תרגול אחרון">
                  {lastPractisedText(student.lastPracticedOn, today)}
                </td>
              </>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The cards answered "again" most in the last two weeks: what the class may need to go over. */
function HardCards({ cards, from }: { cards: HardCard[]; from: string }) {
  return (
    <section className="panel hard-cards-panel" aria-labelledby="hard-cards-title">
      <h2 id="hard-cards-title">מה קשה לכיתה</h2>
      <p className="panel-note">הכרטיסיות שקיבלו הכי הרבה תשובות ׳שוב׳ מאז {monthDayOf(from)}.</p>
      {cards.length === 0 ? (
        <p className="empty">בשבועיים האחרונים לא היו כרטיסיות קשות במיוחד.</p>
      ) : (
        <ol className="hard-card-list">
          {cards.map((card) => (
            <li key={card.cardId} className="hard-card">
              <span className="hard-card-front">
                <bdi>{card.front}</bdi>
              </span>
              <span className="hard-card-back">
                <bdi>{card.back}</bdi>
              </span>
              <span className="hard-card-count">{hardCardText(card.again, card.learners)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
