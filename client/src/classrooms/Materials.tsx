// A classroom's shared material (stage 7d): the teacher's list and share form, the learner's list.
import { memo, useId, useState } from 'react';
import { Link } from 'react-router';
import {
  getExamBack,
  shareMaterial,
  stopSharing,
  updateAssignment,
  type LearnerAssignment,
  type TeacherAssignment,
} from '../api/classrooms';
import { LIMITS } from '../api/exams';
import { ConfirmAction } from '../components/ConfirmAction';
import { DateField } from '../components/DateField';
import { Field } from '../components/Field';
import { FormError } from '../components/FormError';
import { MinutesField } from '../components/MinutesField';
import { textOf, useFormAction } from '../hooks/useFormAction';
import { useSaving } from '../hooks/useSaving';
import { cardCountText, localToday, minExamDate, whenText } from '../lib/format';
import { examPath, materialProgressPath, NEW_EXAM_PATH } from '../lib/paths';
import { useOwnExams } from '../shell/AppShell';
import { isOwnMaterialWithCards, shareableExams, withAssignment } from './assignments';

/** Changes the teacher's list in place; stable, so rows can skip renders. */
export type SetAssignments = (
  update: (assignments: TeacherAssignment[]) => TeacherAssignment[],
) => void;

const SHARE_KEEP = ['examId', 'examDate', 'dailyMinutes'];
const EDIT_KEEP = ['title', 'examDate'];

/** The teacher's view: what the classroom studies, and a form to share more. */
export function TeacherMaterials({
  classroomId,
  assignments,
  setAssignments,
}: {
  classroomId: string;
  assignments: TeacherAssignment[];
  setAssignments: SetAssignments;
}) {
  return (
    <section className="panel materials-panel" aria-labelledby="materials-title">
      <h2 id="materials-title">
        חומרים{' '}
        {assignments.length > 0 ? (
          <span className="count">({assignments.length.toLocaleString('he-IL')})</span>
        ) : null}
      </h2>
      {assignments.length === 0 ? (
        <p className="empty">
          עוד לא שיתפתם חומר. כל חומר שתשתפו יהפוך למבחן אצל כל תלמיד, עם הכרטיסיות שלכם.
        </p>
      ) : (
        <ol className="row-list material-list">
          {assignments.map((assignment) => (
            <AssignmentRow
              key={assignment.id}
              classroomId={classroomId}
              assignment={assignment}
              setAssignments={setAssignments}
            />
          ))}
        </ol>
      )}
      <ShareMaterial
        classroomId={classroomId}
        assignments={assignments}
        setAssignments={setAssignments}
      />
    </section>
  );
}

// Memoized: editing or confirming on one row does not re-render the others.
const AssignmentRow = memo(function AssignmentRow({
  classroomId,
  assignment,
  setAssignments,
}: {
  classroomId: string;
  assignment: TeacherAssignment;
  setAssignments: SetAssignments;
}) {
  const [mode, setMode] = useState<'view' | 'edit' | 'confirm-stop'>('view');
  const { id, title, cardCount, sourceExamId } = assignment;

  if (mode === 'edit') {
    return (
      <li className="row material-row">
        <EditAssignment
          classroomId={classroomId}
          assignment={assignment}
          onSaved={(saved) => {
            setAssignments((list) => withAssignment(list, saved));
            setMode('view');
          }}
          onCancel={() => setMode('view')}
        />
      </li>
    );
  }

  return (
    <li className="row material-row">
      <div className="material-text">
        <span className="material-title">
          <bdi>{title}</bdi>
        </span>
        <span className="material-meta">
          {whenText(assignment)}, {cardCountText(cardCount)}
        </span>
      </div>
      {mode === 'confirm-stop' ? (
        <ConfirmAction
          prompt={`להפסיק לשתף את ״${title}״? כל תלמיד ישמור את המבחן ואת ההתקדמות שלו, ותלמידים שיצטרפו מעכשיו לא יקבלו אותו.`}
          confirmLabel="הפסקת השיתוף"
          pendingLabel="מפסיקים…"
          onConfirm={async () => {
            await stopSharing(classroomId, id);
            setAssignments((list) => list.filter((a) => a.id !== id));
          }}
          onCancel={() => setMode('view')}
        />
      ) : (
        <div className="row-actions">
          <Link
            to={materialProgressPath(classroomId, id)}
            className="link"
            aria-label={`ההתקדמות של התלמידים ב${title}`}
          >
            ההתקדמות
          </Link>
          {sourceExamId ? (
            <Link to={examPath(sourceExamId)} className="link">
              עריכת הכרטיסיות
            </Link>
          ) : null}
          <button
            type="button"
            className="link"
            aria-label={`עריכת השם והתאריך של ${title}`}
            onClick={() => setMode('edit')}
          >
            עריכה
          </button>
          <button
            type="button"
            className="link"
            aria-label={`הפסקת השיתוף של ${title}`}
            onClick={() => setMode('confirm-stop')}
          >
            הפסקת השיתוף
          </button>
        </div>
      )}
    </li>
  );
});

/** The title and the date, in place. Both reach every student's exam at once. */
function EditAssignment({
  classroomId,
  assignment,
  onSaved,
  onCancel,
}: {
  classroomId: string;
  assignment: TeacherAssignment;
  onSaved: (assignment: TeacherAssignment) => void;
  onCancel: () => void;
}) {
  const [state, save, saving] = useFormAction(async (form) => {
    // The whole form: a date that has passed may be sent back as it is.
    const patch = { title: textOf(form, 'title'), examDate: textOf(form, 'examDate') };
    onSaved((await updateAssignment(classroomId, assignment.id, patch)).assignment);
  }, EDIT_KEEP);

  return (
    <form
      action={save}
      className="material-edit"
      aria-label={`עריכת השם והתאריך של ${assignment.title}`}
    >
      <Field
        label="שם החומר"
        name="title"
        required
        maxLength={LIMITS.titleMax}
        autoComplete="off"
        autoFocus
        defaultValue={state.values.title ?? assignment.title}
      />
      <DateField
        label="תאריך המבחן"
        name="examDate"
        required
        min={minExamDate(assignment.examDate, localToday())}
        defaultValue={state.values.examDate ?? assignment.examDate}
      />
      <p className="field-hint material-edit-hint">
        השם והתאריך מתעדכנים אצל כל התלמידים. ההתקדמות של כל אחד נשארת.
      </p>
      <div className="actions">
        <button type="submit" className="button" disabled={saving}>
          {saving ? 'שומרים…' : 'שמירה'}
        </button>
        <button type="button" className="button button-quiet" onClick={onCancel}>
          ביטול
        </button>
      </div>
      <FormError message={state.error} />
    </form>
  );
}

/** Picks one of the teacher's own exams and shares its material with the classroom. */
function ShareMaterial({
  classroomId,
  assignments,
  setAssignments,
}: {
  classroomId: string;
  assignments: TeacherAssignment[];
  setAssignments: SetAssignments;
}) {
  const { load } = useOwnExams();
  const selectId = useId();
  const [picked, setPicked] = useState('');
  const [sharedTitle, setSharedTitle] = useState<string | null>(null);
  const options = load.status === 'ready' ? shareableExams(load.data.exams, assignments) : [];
  // The first one until something is picked, and again once the picked one is shared.
  const chosen = options.find((exam) => exam.id === picked) ?? options[0];

  const [state, share, sharing] = useFormAction(async (form) => {
    const { assignment } = await shareMaterial(classroomId, {
      examId: textOf(form, 'examId'),
      examDate: textOf(form, 'examDate'),
      dailyMinutes: Number(textOf(form, 'dailyMinutes')),
    });
    setAssignments((list) => withAssignment(list, assignment));
    setSharedTitle(assignment.title);
  }, SHARE_KEEP);

  // What was typed before a failed share, while the same exam is still picked.
  const kept = chosen && state.values.examId === chosen.id ? state.values : {};

  let body;
  if (load.status === 'loading') {
    body = (
      <p className="panel-note" aria-busy="true">
        טוענים את המבחנים שלכם…
      </p>
    );
  } else if (load.status === 'error') {
    body = <FormError message={load.error} />;
  } else if (!chosen) {
    const anyOwn = load.data.exams.some(isOwnMaterialWithCards);
    body = anyOwn ? (
      <p className="panel-note">
        כל המבחנים שלכם עם כרטיסיות כבר משותפים עם הכיתה, או שהתאריך שלהם עבר.
      </p>
    ) : (
      <div className="empty-state">
        <p className="lede">
          כדי לשתף חומר צריך קודם מבחן משלכם עם כרטיסיות. יוצרים מבחן, כותבים או מייבאים כרטיסיות,
          ואז חוזרים לכאן.
        </p>
        <Link to={NEW_EXAM_PATH} className="button">
          מבחן חדש
        </Link>
      </div>
    );
  } else {
    body = (
      <form action={share} className="form share-form">
        <div className="field">
          <label htmlFor={selectId}>החומר</label>
          <select
            id={selectId}
            value={chosen.id}
            onChange={(event) => {
              setPicked(event.target.value);
              setSharedTitle(null);
            }}
            aria-describedby={`${selectId}-hint`}
          >
            {options.map((exam) => (
              <option key={exam.id} value={exam.id}>
                {exam.title} ({cardCountText(exam.cardCount)})
              </option>
            ))}
          </select>
          <p id={`${selectId}-hint`} className="field-hint">
            מבחנים שלכם עם כרטיסיות. כל תלמיד יקבל מבחן משלו, ויראה כל כרטיסייה שתוסיפו או תתקנו.
          </p>
        </div>
        {/* Keyed by the exam, so its date and minutes become the defaults when it is picked. */}
        <div key={chosen.id} className="share-fields">
          <input type="hidden" name="examId" value={chosen.id} />
          <DateField
            label="תאריך המבחן בכיתה"
            name="examDate"
            required
            min={localToday()}
            defaultValue={kept.examDate ?? chosen.examDate}
          />
          <MinutesField
            value={Number(kept.dailyMinutes ?? chosen.dailyMinutes)}
            legend="כמה דקות ביום, בהתחלה?"
            hint="כל תלמיד יכול לשנות את זה אצלו."
          />
        </div>
        <FormError message={state.error} />
        <button type="submit" className="button" disabled={sharing}>
          {sharing ? 'משתפים…' : 'שיתוף עם הכיתה'}
        </button>
      </form>
    );
  }

  return (
    <div className="share-material">
      <h3>שיתוף חומר</h3>
      {/* Said once the new row is in the list above; cleared by the next pick. */}
      <p className="visually-hidden" role="status">
        {sharedTitle ? `״${sharedTitle}״ שותף עם הכיתה.` : ''}
      </p>
      {body}
    </div>
  );
}

/** The learner's view (or their guardian's): the classroom's material, each their own exam. */
export function LearnerMaterials({
  classroomId,
  learnerId,
  learnerName,
  assignments,
  onExamBack,
}: {
  classroomId: string;
  /** Who is enrolled: the viewer, or the guardian's child. */
  learnerId: string;
  /** Null on the learner's own screen; a child's name for their guardian. */
  learnerName: string | null;
  assignments: LearnerAssignment[];
  /** A deleted exam is back: the row links to it. */
  onExamBack: (assignmentId: string, examId: string) => void;
}) {
  return (
    <section className="panel materials-panel" aria-labelledby="materials-title">
      <h2 id="materials-title">חומרים</h2>
      {assignments.length === 0 ? (
        <p className="empty">
          המורה עוד לא שיתף/ה חומר עם הכיתה. כשיהיה, הוא יופיע כאן וגם ברשימת המבחנים.
        </p>
      ) : (
        <ol className="row-list material-list">
          {assignments.map((assignment) => (
            <LearnerAssignmentRow
              key={assignment.id}
              classroomId={classroomId}
              learnerId={learnerId}
              learnerName={learnerName}
              assignment={assignment}
              onExamBack={onExamBack}
            />
          ))}
        </ol>
      )}
    </section>
  );
}

function LearnerAssignmentRow({
  classroomId,
  learnerId,
  learnerName,
  assignment,
  onExamBack,
}: {
  classroomId: string;
  learnerId: string;
  learnerName: string | null;
  assignment: LearnerAssignment;
  onExamBack: (assignmentId: string, examId: string) => void;
}) {
  const { id, examId } = assignment;
  const [restoring, error, restore] = useSaving(async () => {
    const { exam } = await getExamBack(classroomId, id, learnerId);
    onExamBack(id, exam.id);
  });
  const title = <bdi>{assignment.title}</bdi>;
  const where =
    learnerName === null ? (
      'אצלך'
    ) : (
      <>
        אצל <bdi>{learnerName}</bdi>
      </>
    );

  return (
    <li className="row material-row">
      <div className="material-text">
        {examId ? (
          <Link to={examPath(examId)} className="material-title material-link">
            {title}
          </Link>
        ) : (
          <span className="material-title">{title}</span>
        )}
        <span className="material-meta">{whenText(assignment)}</span>
        {examId ? null : <span className="material-deleted">המבחן נמחק {where}.</span>}
        <FormError message={error} />
      </div>
      {examId ? null : (
        <div className="row-actions">
          <button
            type="button"
            className="button button-small"
            aria-label={`החזרת המבחן ${assignment.title}`}
            disabled={restoring}
            onClick={() => void restore()}
          >
            {restoring ? 'מחזירים…' : 'החזרה'}
          </button>
        </div>
      )}
    </li>
  );
}
