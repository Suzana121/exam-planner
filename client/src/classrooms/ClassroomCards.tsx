import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { LearnerClassroom, TeacherClassroom } from '../api/classrooms';
import { FormError } from '../components/FormError';
import type { Load } from '../hooks/useLoad';
import { studentsText } from '../lib/format';
import { classroomPath, NEW_CLASSROOM_PATH } from '../lib/paths';
import { classroomTitle } from './classrooms';

type Named = Pick<TeacherClassroom, 'schoolName' | 'subject' | 'group'>;

/**
 * The school above the classroom's name. `title` renders the name: a heading on the
 * classroom's page, a link that covers the card in a list.
 */
export function SchoolAndTitle({
  classroom,
  schoolClassName,
  title,
}: {
  classroom: Named;
  schoolClassName: string;
  title: (name: ReactNode) => ReactNode;
}) {
  return (
    <>
      <p className={schoolClassName}>
        <bdi>{classroom.schoolName}</bdi>
      </p>
      {title(<bdi>{classroomTitle(classroom)}</bdi>)}
    </>
  );
}

/** The classrooms a teacher runs, as cards, with a tile to open another one. */
export function TeachingCards({ classrooms }: { classrooms: TeacherClassroom[] }) {
  return (
    <ul className="exam-cards">
      {classrooms.map((classroom) => (
        <li key={classroom.id} className="exam-card class-card">
          <ClassroomHead classroom={classroom} />
          <ul className="chips">
            <li className="chip">{studentsText(classroom.studentCount)}</li>
            {classroom.joinOpen ? null : (
              <li className="chip" data-tone="quiet">
                ההצטרפות סגורה
              </li>
            )}
          </ul>
        </li>
      ))}
      <li>
        <Link to={NEW_CLASSROOM_PATH} className="add-tile">
          + כיתה חדשה
        </Link>
      </li>
    </ul>
  );
}

/** The classrooms a learner is in, as cards, each with its teacher. */
export function EnrolledCards({ classrooms }: { classrooms: LearnerClassroom[] }) {
  return (
    <ul className="exam-cards">
      {classrooms.map((classroom) => (
        <li key={classroom.id} className="exam-card class-card">
          <ClassroomHead classroom={classroom} />
          <p className="exam-card-meta">
            המורה: <bdi>{classroom.teacherName}</bdi>
          </p>
        </li>
      ))}
    </ul>
  );
}

/** A teacher with no classrooms yet (the classrooms page and Home): the way to the first. */
export function NoClassroomsYet() {
  return (
    <div className="panel empty-state">
      <p className="lede">עוד אין לך כיתות. פותחים כיתה, שולחים לתלמידים את הקוד, והם מצטרפים.</p>
      <Link to={NEW_CLASSROOM_PATH} className="button">
        כיתה חדשה
      </Link>
    </div>
  );
}

/** The classrooms list while it loads, or why it could not. */
export function ClassroomsStatus({ load }: { load: Exclude<Load<unknown>, { status: 'ready' }> }) {
  return load.status === 'error' ? (
    <FormError message={load.error} />
  ) : (
    <p className="lede" aria-busy="true">
      טוענים את הכיתות…
    </p>
  );
}

/** The school above the classroom's name, which links to it and covers the card. */
function ClassroomHead({ classroom }: { classroom: TeacherClassroom | LearnerClassroom }) {
  return (
    <div className="class-card-head">
      <SchoolAndTitle
        classroom={classroom}
        schoolClassName="class-card-school"
        title={(name) => (
          <Link to={classroomPath(classroom.id)} className="exam-card-title">
            {name}
          </Link>
        )}
      />
    </div>
  );
}
