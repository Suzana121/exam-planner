import type { ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useOwnExams } from '../shell/AppShell';
import {
  createExam,
  getExam,
  LIMITS,
  updateExam,
  type Exam,
  type ExamDetail,
  type ExamInput,
} from '../api/exams';
import { useSession } from '../auth/AuthContext';
import { DateField } from '../components/DateField';
import { Field } from '../components/Field';
import { MinutesField } from '../components/MinutesField';
import { FormError } from '../components/FormError';
import { PageStatus } from '../components/PageStatus';
import { textOf, useFormAction } from '../hooks/useFormAction';
import { useLearnerParam } from '../hooks/useLearnerParam';
import { useLoad } from '../hooks/useLoad';
import { formatDay, localToday, minExamDate } from '../lib/format';
import { examPath, examsListPath } from '../lib/paths';

const KEEP = ['title', 'examDate', 'dailyMinutes'];

/** /exams/new: a new exam for the active profile, or for a child (`?learner=<id>`). */
export function NewExam() {
  const { user } = useSession();
  const { learner, isSelf } = useLearnerParam();
  const learnerId = isSelf ? undefined : learner.id;

  return (
    <ExamFormPage
      title={isSelf ? 'מבחן חדש' : `מבחן חדש ל${learner.displayName}`}
      backTo={examsListPath(learner.id, user.id)}
      save={async (input) => (await createExam({ ...input, learnerId })).exam}
    />
  );
}

/** /exams/:examId/edit */
export function EditExam() {
  const examId = useParams().examId ?? '';
  const [exam] = useLoad((signal) => getExam(examId, signal), examId);

  if (exam.status !== 'ready') return <PageStatus load={exam} />;

  return (
    <ExamFormPage
      title="עריכת המבחן"
      exam={exam.data.exam}
      backTo={examPath(examId)}
      save={async (input) => {
        // An assigned exam's title and date are the teacher's: only the minutes are sent, so a
        // change of theirs meanwhile is neither undone nor refused.
        const body = exam.data.exam.locked ? { dailyMinutes: input.dailyMinutes } : input;
        return (await updateExam(examId, body)).exam;
      }}
    />
  );
}

interface ExamFormPageProps {
  title: string;
  /** The exam to edit; none for a new one. */
  exam?: ExamDetail;
  backTo: string;
  /** What the form holds; without its title and date fields (locked), those are empty. */
  save: (input: ExamInput) => Promise<Exam>;
}

function ExamFormPage({ title, exam, backTo, save }: ExamFormPageProps) {
  const navigate = useNavigate();
  const { refresh } = useOwnExams();
  // While the exam comes from a classroom, its teacher sets the title and the date.
  const lockedExam = exam?.locked ? exam : null;
  const [state, submit, pending] = useFormAction(async (form) => {
    const saved = await save({
      title: textOf(form, 'title'),
      examDate: textOf(form, 'examDate'),
      dailyMinutes: Number(textOf(form, 'dailyMinutes')),
    });
    refresh();
    navigate(examPath(saved.id), { replace: !exam });
  }, KEEP);

  const minutes = Number(state.values.dailyMinutes ?? exam?.dailyMinutes ?? 15);

  return (
    <div className="page form-page">
      <header className="page-head">
        <Link to={backTo} className="back-link">
          ביטול
        </Link>
        <h1 id="exam-form-title">{title}</h1>
      </header>
      <section className="panel" aria-labelledby="exam-form-title">
        <form action={submit} className="form">
          {lockedExam ? (
            <>
              <ReadOnlyField label="שם המבחן">
                <bdi>{lockedExam.title}</bdi>
              </ReadOnlyField>
              <ReadOnlyField label="תאריך המבחן">{formatDay(lockedExam.examDate)}</ReadOnlyField>
              <p className="field-hint locked-hint">
                את השם ואת התאריך קובע/ת <bdi>{lockedExam.from?.teacherName}</bdi>, והם מתעדכנים כאן
                לבד. את זמן הלמידה היומי אפשר לשנות.
              </p>
            </>
          ) : (
            <>
              <Field
                label="שם המבחן"
                name="title"
                required
                maxLength={LIMITS.titleMax}
                autoComplete="off"
                placeholder="למשל: מבחן בביולוגיה…"
                defaultValue={state.values.title ?? exam?.title}
              />
              {/* An exam whose day has passed can still be renamed without picking a new date. */}
              <DateField
                label="תאריך המבחן"
                name="examDate"
                required
                min={minExamDate(exam?.examDate, localToday())}
                defaultValue={state.values.examDate ?? exam?.examDate}
              />
            </>
          )}
          <MinutesField value={minutes} />
          <FormError message={state.error} />
          <button type="submit" className="button" disabled={pending}>
            {exam ? (pending ? 'שומרים…' : 'שמירה') : pending ? 'יוצרים…' : 'יצירת המבחן'}
          </button>
        </form>
      </section>
    </div>
  );
}

/** A value the learner sees but does not set here (the teacher does). */
function ReadOnlyField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="field read-only-field">
      <span className="read-only-label">{label}</span>
      <p className="read-only-value">{children}</p>
    </div>
  );
}
