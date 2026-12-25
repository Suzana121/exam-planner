import { memo, useCallback, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  deleteClassroom,
  getClassroom,
  removeStudent,
  renewJoinCode,
  updateClassroom,
  type ClassroomView,
  type LearnerClassroom,
  type Student,
  type TeacherClassroom,
} from '../api/classrooms';
import { useSession } from '../auth/AuthContext';
import { SchoolAndTitle } from '../classrooms/ClassroomCards';
import { CLASSROOM_FIELDS, ClassroomFields, detailsFrom } from '../classrooms/ClassroomFields';
import { classroomTitle } from '../classrooms/classrooms';
import { LearnerMaterials, TeacherMaterials, type SetAssignments } from '../classrooms/Materials';
import { useCopy } from '../classrooms/useCopy';
import { ConfirmAction } from '../components/ConfirmAction';
import { FormError } from '../components/FormError';
import { PageStatus } from '../components/PageStatus';
import { useFormAction } from '../hooks/useFormAction';
import { useLoad } from '../hooks/useLoad';
import { useSaving } from '../hooks/useSaving';
import { instantDateText } from '../lib/format';
import { classroomsPath, CLASSROOMS_PATH, joinPath } from '../lib/paths';
import { useOwnExams } from '../shell/AppShell';

type TeacherView = Extract<ClassroomView, { role: 'teacher' }>;
type LearnerView = Extract<ClassroomView, { role: 'learner' }>;
type SetTeacherView = (update: (view: TeacherView) => TeacherView) => void;

/** What comes with per-student progress (7e); said once, instead of an empty tab. */
const LATER_FOR_TEACHER = 'בהמשך יופיע כאן גם מה כל תלמיד ותלמידה כבר יודעים.';

/** /classrooms/:id: the teacher runs the classroom; a learner (or their guardian) sees it. */
export function ClassroomPage() {
  const id = useParams().id ?? '';
  const [load, setData] = useLoad((signal) => getClassroom(id, signal), id);
  // Only a teacher's view is ever updated in place. Stable, so student rows can skip renders.
  const setView = useCallback<SetTeacherView>(
    (update) => setData((data) => (data.role === 'teacher' ? update(data) : data)),
    [setData],
  );
  // A learner's view changes only when a deleted exam comes back.
  const setExamId = useCallback(
    (assignmentId: string, examId: string) =>
      setData((data) =>
        data.role === 'learner'
          ? {
              ...data,
              assignments: data.assignments.map((a) =>
                a.id === assignmentId ? { ...a, examId } : a,
              ),
            }
          : data,
      ),
    [setData],
  );

  if (load.status !== 'ready') {
    return <PageStatus load={load} backTo={CLASSROOMS_PATH} backLabel="לכל הכיתות" />;
  }
  const view = load.data;
  if (view.role === 'learner') {
    return <LearnerClassroomPage view={view} setExamId={setExamId} />;
  }
  return <TeacherClassroomPage view={view} setView={setView} />;
}

/** The school above the classroom's name, the page's heading. */
function ClassroomTitle({ classroom }: { classroom: TeacherClassroom | LearnerClassroom }) {
  return (
    <SchoolAndTitle
      classroom={classroom}
      schoolClassName="class-school"
      title={(name) => <h1 id="classroom-title">{name}</h1>}
    />
  );
}

function TeacherClassroomPage({ view, setView }: { view: TeacherView; setView: SetTeacherView }) {
  const { classroom, students, assignments } = view;
  const [editing, setEditing] = useState(false);
  const setClassroom = (next: TeacherClassroom) => setView((v) => ({ ...v, classroom: next }));
  const setAssignments = useCallback<SetAssignments>(
    (update) => setView((v) => ({ ...v, assignments: update(v.assignments) })),
    [setView],
  );

  return (
    <div className="page">
      <header className="page-head">
        <Link to={CLASSROOMS_PATH} className="back-link">
          לכל הכיתות
        </Link>
        <ClassroomTitle classroom={classroom} />
        {editing ? null : (
          <div className="actions">
            <button type="button" className="button button-quiet" onClick={() => setEditing(true)}>
              עריכת הפרטים
            </button>
          </div>
        )}
      </header>

      {editing ? (
        <EditDetails
          classroom={classroom}
          onSaved={(next) => {
            setClassroom(next);
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      ) : null}

      <div className="class-detail-layout">
        <JoinCodePanel classroom={classroom} onChange={setClassroom} />
        <StudentsPanel classroomId={classroom.id} students={students} setView={setView} />
      </div>

      <TeacherMaterials
        classroomId={classroom.id}
        assignments={assignments}
        setAssignments={setAssignments}
      />

      <p className="panel-note">{LATER_FOR_TEACHER}</p>

      <DeleteClassroom classroom={classroom} />
    </div>
  );
}

function EditDetails({
  classroom,
  onSaved,
  onCancel,
}: {
  classroom: TeacherClassroom;
  onSaved: (classroom: TeacherClassroom) => void;
  onCancel: () => void;
}) {
  const [state, submit, pending] = useFormAction(async (form) => {
    onSaved((await updateClassroom(classroom.id, detailsFrom(form))).classroom);
  }, CLASSROOM_FIELDS);
  const values = {
    schoolName: classroom.schoolName,
    subject: classroom.subject,
    group: classroom.group ?? '',
    ...state.values,
  };

  return (
    <section className="panel form-panel" aria-labelledby="edit-title">
      <h2 id="edit-title">עריכת הפרטים</h2>
      <form action={submit} className="form">
        <ClassroomFields values={values} autoFocus />
        <FormError message={state.error} />
        <div className="actions">
          <button type="submit" className="button" disabled={pending}>
            {pending ? 'שומרים…' : 'שמירה'}
          </button>
          <button type="button" className="button button-quiet" onClick={onCancel}>
            ביטול
          </button>
        </div>
      </form>
    </section>
  );
}

type CopyWhat = 'code' | 'link';
const COPY_ORDER: CopyWhat[] = ['code', 'link'];
const COPY: Record<CopyWhat, { label: string; done: string; noun: string }> = {
  code: { label: 'העתקת הקוד', done: 'הקוד הועתק.', noun: 'הקוד' },
  link: { label: 'העתקת הקישור', done: 'הקישור הועתק.', noun: 'הקישור' },
};

/** The code to share, the link, whether new students may join, and a fresh code. */
function JoinCodePanel({
  classroom,
  onChange,
}: {
  classroom: TeacherClassroom;
  onChange: (classroom: TeacherClassroom) => void;
}) {
  const [copy, copyText] = useCopy<CopyWhat>();
  const [renewing, setRenewing] = useState(false);
  const [saving, error, setJoinOpen] = useSaving(async (joinOpen: boolean) => {
    onChange((await updateClassroom(classroom.id, { joinOpen })).classroom);
  });
  const text: Record<CopyWhat, string> = {
    code: classroom.joinCode,
    link: `${window.location.origin}${joinPath(classroom.joinCode)}`,
  };

  return (
    <aside className="panel code-panel" aria-labelledby="code-title">
      <h2 id="code-title">קוד ההצטרפות</h2>
      <p className="join-code" dir="ltr" data-closed={classroom.joinOpen ? undefined : 'true'}>
        {classroom.joinCode}
      </p>
      <p className="panel-note">התלמידים כותבים את הקוד במסך ״הכיתות שלי״, או פותחים את הקישור.</p>
      <div className="actions">
        {COPY_ORDER.map((what) => (
          <CopyButton
            key={what}
            label={COPY[what].label}
            copied={copy.status === 'copied' && copy.what === what}
            onClick={() => void copyText(what, text[what])}
          />
        ))}
      </div>
      <p className="visually-hidden" role="status">
        {copy.status === 'copied' ? COPY[copy.what].done : ''}
      </p>
      {copy.status === 'failed' ? (
        <p className="form-error" role="alert">
          לא הצלחנו להעתיק. סמנו את {COPY[copy.what].noun} והעתיקו בעצמכם:{' '}
          <bdi dir="ltr" className="copy-fallback">
            {text[copy.what]}
          </bdi>
        </p>
      ) : null}

      <label className="switch">
        <input
          type="checkbox"
          role="switch"
          checked={classroom.joinOpen}
          disabled={saving}
          aria-describedby="join-open-hint"
          onChange={(event) => void setJoinOpen(event.target.checked)}
        />
        <span className="switch-track" aria-hidden="true" />
        <span>אפשר להצטרף עם הקוד</span>
      </label>
      <p id="join-open-hint" className="field-hint">
        {classroom.joinOpen
          ? 'תלמידים חדשים יכולים להצטרף עם הקוד.'
          : 'אף אחד חדש לא יכול להצטרף. מי שכבר בכיתה נשאר בה.'}
      </p>
      <FormError message={error} />

      {renewing ? (
        <ConfirmAction
          prompt={`ליצור קוד חדש? הקוד ${classroom.joinCode} והקישור שלו יפסיקו לעבוד. מי שכבר בכיתה נשאר בה.`}
          confirmLabel="יצירת קוד חדש"
          pendingLabel="יוצרים…"
          onConfirm={async () => {
            onChange((await renewJoinCode(classroom.id)).classroom);
            setRenewing(false);
          }}
          onCancel={() => setRenewing(false)}
        />
      ) : (
        <div>
          <button type="button" className="link" onClick={() => setRenewing(true)}>
            קוד חדש
          </button>
        </div>
      )}
    </aside>
  );
}

/** The label turns to "הועתק" for a moment; both sit in one cell, so the button keeps its size. */
function CopyButton({
  label,
  copied,
  onClick,
}: {
  label: string;
  copied: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="button button-quiet button-small copy-button"
      data-copied={copied ? 'true' : undefined}
      onClick={onClick}
    >
      <span className="copy-label">{label}</span>
      <span className="copy-done">הועתק ✓</span>
    </button>
  );
}

function StudentsPanel({
  classroomId,
  students,
  setView,
}: {
  classroomId: string;
  students: Student[];
  setView: SetTeacherView;
}) {
  return (
    <section className="panel" aria-labelledby="students-title">
      <h2 id="students-title">
        התלמידים{' '}
        {students.length > 0 ? (
          <span className="count">({students.length.toLocaleString('he-IL')})</span>
        ) : null}
      </h2>
      {students.length === 0 ? (
        <p className="empty">
          עוד אין תלמידים. שלחו להם את הקוד או את הקישור, וכל מי שמצטרף יופיע כאן.
        </p>
      ) : (
        <ol className="row-list student-list">
          {students.map((student) => (
            <StudentRow
              key={student.id}
              classroomId={classroomId}
              student={student}
              setView={setView}
            />
          ))}
        </ol>
      )}
    </section>
  );
}

// Memoized: one row asking "are you sure?" does not re-render the whole class.
const StudentRow = memo(function StudentRow({
  classroomId,
  student,
  setView,
}: {
  classroomId: string;
  student: Student;
  setView: SetTeacherView;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <li className="row student-row">
      <div className="student-text">
        <span className="student-name">
          <bdi>{student.displayName}</bdi>
        </span>
        <span className="student-joined">בכיתה מ־{instantDateText(student.joinedAt)}</span>
      </div>
      {confirming ? (
        <ConfirmAction
          prompt={`להוציא את ${student.displayName} מהכיתה? המבחנים מהכיתה יישארו אצלו/ה, עם ההתקדמות. אפשר להצטרף שוב עם הקוד, כל עוד ההצטרפות פתוחה.`}
          confirmLabel="הוצאה מהכיתה"
          pendingLabel="מוציאים…"
          onConfirm={async () => {
            await removeStudent(classroomId, student.id);
            setView((view) => ({
              ...view,
              classroom: { ...view.classroom, studentCount: view.classroom.studentCount - 1 },
              students: view.students.filter((s) => s.id !== student.id),
            }));
          }}
          onCancel={() => setConfirming(false)}
        />
      ) : (
        <div className="row-actions">
          <button
            type="button"
            className="link"
            onClick={() => setConfirming(true)}
            aria-label={`הוצאת ${student.displayName} מהכיתה`}
          >
            הוצאה מהכיתה
          </button>
        </div>
      )}
    </li>
  );
});

function DeleteClassroom({ classroom }: { classroom: TeacherClassroom }) {
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const title = classroomTitle(classroom);
  const who =
    classroom.studentCount > 0
      ? ' כל מי שבכיתה ייצא ממנה, והקוד יפסיק לעבוד. כל תלמיד ישמור את המבחנים ואת ההתקדמות שלו.'
      : ' הקוד יפסיק לעבוד.';

  return (
    <div className="danger-zone">
      {confirming ? (
        <ConfirmAction
          prompt={`למחוק את הכיתה ״${title}״?${who} אי אפשר לבטל את זה.`}
          confirmLabel="מחיקת הכיתה"
          pendingLabel="מוחקים…"
          onConfirm={async () => {
            await deleteClassroom(classroom.id);
            navigate(CLASSROOMS_PATH, { replace: true });
          }}
          onCancel={() => setConfirming(false)}
        />
      ) : (
        <button type="button" className="link link-danger" onClick={() => setConfirming(true)}>
          מחיקת הכיתה
        </button>
      )}
    </div>
  );
}

/** What a learner, or their guardian, sees: the details and the way out. */
function LearnerClassroomPage({
  view,
  setExamId,
}: {
  view: LearnerView;
  setExamId: (assignmentId: string, examId: string) => void;
}) {
  const { classroom, learnerId, assignments } = view;
  const { user, profiles } = useSession();
  const { refresh } = useOwnExams();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const isSelf = learnerId === user.id;
  const learnerName = profiles.find((p) => p.id === learnerId)?.displayName ?? '';
  const backTo = classroomsPath({ learnerId, activeUserId: user.id });
  const name = <bdi>{learnerName}</bdi>;
  const since = instantDateText(classroom.joinedAt);
  const wording = isSelf
    ? {
        back: 'לכל הכיתות',
        joined: <>הצטרפת ב־{since}.</>,
        prompt:
          'לעזוב את הכיתה? המבחנים מהכיתה נשארים אצלך, עם ההתקדמות. כדי לחזור צריך שוב את הקוד מהמורה.',
        confirm: 'עזיבת הכיתה',
        leave: 'עזיבת הכיתה',
      }
    : {
        back: <>לכיתות של {name}</>,
        joined: (
          <>
            {name} בכיתה מ־{since}.
          </>
        ),
        prompt: `להוציא את ${learnerName} מהכיתה? המבחנים מהכיתה נשארים, עם ההתקדמות. כדי לחזור צריך שוב את הקוד מהמורה.`,
        confirm: 'הוצאה מהכיתה',
        leave: <>הוצאת {name} מהכיתה</>,
      };

  return (
    <div className="page">
      <header className="page-head">
        <Link to={backTo} className="back-link">
          {wording.back}
        </Link>
        <ClassroomTitle classroom={classroom} />
        <p className="lede">
          המורה: <bdi>{classroom.teacherName}</bdi>. {wording.joined}
        </p>
      </header>

      <LearnerMaterials
        classroomId={classroom.id}
        learnerId={learnerId}
        learnerName={isSelf ? null : learnerName}
        assignments={assignments}
        onExamBack={(assignmentId, examId) => {
          setExamId(assignmentId, examId);
          // The exam is back in the learner's list (the shell lists the active profile's).
          if (isSelf) refresh();
        }}
      />

      <div className="danger-zone">
        {confirming ? (
          <ConfirmAction
            prompt={wording.prompt}
            confirmLabel={wording.confirm}
            pendingLabel="יוצאים…"
            onConfirm={async () => {
              await removeStudent(classroom.id, learnerId);
              // The exams stay, no longer from the classroom: the list's chips change.
              if (isSelf) refresh();
              navigate(backTo, { replace: true });
            }}
            onCancel={() => setConfirming(false)}
          />
        ) : (
          <button type="button" className="link link-danger" onClick={() => setConfirming(true)}>
            {wording.leave}
          </button>
        )}
      </div>
    </div>
  );
}
