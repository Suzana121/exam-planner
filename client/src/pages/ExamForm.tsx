import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useOwnExams } from '../shell/AppShell';
import { createExam, getExam, LIMITS, updateExam, type Exam, type ExamInput } from '../api/exams';
import { useSession } from '../auth/AuthContext';
import { Field } from '../components/Field';
import { FormError } from '../components/FormError';
import { PageStatus } from '../components/PageStatus';
import { textOf, useFormAction } from '../hooks/useFormAction';
import { useLoad } from '../hooks/useLoad';
import { localToday } from '../lib/format';
import { examPath, examsListPath } from '../lib/paths';

const MINUTE_CHOICES = [5, 10, 15, 20, 30, 45, 60];
const KEEP = ['title', 'examDate', 'dailyMinutes'];

/** /exams/new: a new exam for the active profile, or for a child (`?learner=<id>`). */
export function NewExam() {
  const { user, profiles } = useSession();
  const [params] = useSearchParams();
  const child = user.isChild
    ? undefined
    : profiles.find((p) => p.isChild && p.id === params.get('learner'));

  return (
    <ExamFormPage
      title={child ? `מבחן חדש ל${child.displayName}` : 'מבחן חדש'}
      backTo={examsListPath(child?.id ?? user.id, user.id)}
      save={async (input) => (await createExam({ ...input, learnerId: child?.id })).exam}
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
      save={async (input) => (await updateExam(examId, input)).exam}
    />
  );
}

interface ExamFormPageProps {
  title: string;
  /** The exam to edit; none for a new one. */
  exam?: Exam;
  backTo: string;
  save: (input: ExamInput) => Promise<Exam>;
}

function ExamFormPage({ title, exam, backTo, save }: ExamFormPageProps) {
  const navigate = useNavigate();
  const { refresh } = useOwnExams();
  const [state, submit, pending] = useFormAction(async (form) => {
    const saved = await save({
      title: textOf(form, 'title'),
      examDate: textOf(form, 'examDate'),
      dailyMinutes: Number(textOf(form, 'dailyMinutes')),
    });
    refresh();
    navigate(examPath(saved.id), { replace: !exam });
  }, KEEP);

  // An exam whose day has passed can still be renamed without picking a new date.
  const today = localToday();
  const minDate = exam && exam.examDate < today ? exam.examDate : today;
  const minutes = Number(state.values.dailyMinutes ?? exam?.dailyMinutes ?? 15);
  // An exam made elsewhere may use a value that is not one of the buttons; keep it choosable.
  const choices = MINUTE_CHOICES.includes(minutes)
    ? MINUTE_CHOICES
    : [...MINUTE_CHOICES, minutes].sort((a, b) => a - b);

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
          <Field
            label="שם המבחן"
            name="title"
            required
            maxLength={LIMITS.titleMax}
            autoComplete="off"
            placeholder="למשל: מבחן בביולוגיה…"
            defaultValue={state.values.title ?? exam?.title}
          />
          <Field
            label="תאריך המבחן"
            name="examDate"
            type="date"
            required
            min={minDate}
            defaultValue={state.values.examDate ?? exam?.examDate}
          />
          <fieldset className="choice-group">
            <legend>כמה דקות ביום ללמוד?</legend>
            <div className="choices">
              {choices.map((value) => (
                <label key={value} className="choice">
                  <input
                    type="radio"
                    name="dailyMinutes"
                    value={value}
                    defaultChecked={value === minutes}
                  />
                  <span>{value}</span>
                </label>
              ))}
            </div>
            <p className="field-hint">
              אפשר לשנות אחר כך. גם 10 דקות ביום מספיקות, אם לומדים כל יום.
            </p>
          </fieldset>
          <FormError message={state.error} />
          <button type="submit" className="button" disabled={pending}>
            {exam ? (pending ? 'שומרים…' : 'שמירה') : pending ? 'יוצרים…' : 'יצירת המבחן'}
          </button>
        </form>
      </section>
    </div>
  );
}
