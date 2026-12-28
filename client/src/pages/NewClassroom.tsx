import { Link, useNavigate } from 'react-router';
import { createClassroom } from '../api/classrooms';
import { CLASSROOM_FIELDS, ClassroomFields, detailsFrom } from '../classrooms/ClassroomFields';
import { FormError } from '../components/FormError';
import { useFormAction } from '../hooks/useFormAction';
import { classroomPath, CLASSROOMS_PATH } from '../lib/paths';

/** /classrooms/new: a classroom the active (adult) profile teaches. */
export function NewClassroom() {
  const navigate = useNavigate();
  const [state, submit, pending] = useFormAction(async (form) => {
    const { classroom } = await createClassroom(detailsFrom(form));
    // The new classroom's page shows its code, ready to share.
    navigate(classroomPath(classroom.id), { replace: true });
  }, CLASSROOM_FIELDS);

  return (
    <div className="page form-page">
      <header className="page-head">
        <Link to={CLASSROOMS_PATH} className="back-link">
          ביטול
        </Link>
        <h1 id="classroom-form-title">כיתה חדשה</h1>
        <p className="lede">אחרי היצירה מקבלים קוד, ושולחים אותו לתלמידים כדי שיצטרפו.</p>
      </header>
      <section className="panel" aria-labelledby="classroom-form-title">
        <form action={submit} className="form">
          <ClassroomFields values={state.values} />
          <FormError message={state.error} />
          <button type="submit" className="button" disabled={pending}>
            {pending ? 'יוצרים…' : 'יצירת הכיתה'}
          </button>
        </form>
      </section>
    </div>
  );
}
