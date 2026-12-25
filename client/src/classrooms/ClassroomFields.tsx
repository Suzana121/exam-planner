import { CLASSROOM_LIMITS, type ClassroomDetails } from '../api/classrooms';
import { Field } from '../components/Field';
import { textOf } from '../hooks/useFormAction';

/** The fields a form restores after a failed save (`useFormAction`'s `keep`). */
export const CLASSROOM_FIELDS = ['schoolName', 'subject', 'group'];

export const detailsFrom = (form: FormData): ClassroomDetails => ({
  schoolName: textOf(form, 'schoolName'),
  subject: textOf(form, 'subject'),
  group: textOf(form, 'group'),
});

/** School, subject and the optional group: shared by the new-classroom and edit forms. */
export function ClassroomFields({
  values,
  autoFocus,
}: {
  values: Partial<Record<keyof ClassroomDetails, string>>;
  autoFocus?: boolean;
}) {
  return (
    <>
      <Field
        label="בית הספר"
        name="schoolName"
        required
        maxLength={CLASSROOM_LIMITS.schoolNameMax}
        autoComplete="organization"
        placeholder="למשל: מכללת ספיר…"
        autoFocus={autoFocus}
        defaultValue={values.schoolName}
      />
      <Field
        label="המקצוע"
        name="subject"
        required
        maxLength={CLASSROOM_LIMITS.subjectMax}
        autoComplete="off"
        placeholder='למשל: חדו"א 1…'
        defaultValue={values.subject}
      />
      <Field
        label="קבוצה או כיתה (לא חובה)"
        name="group"
        maxLength={CLASSROOM_LIMITS.groupMax}
        autoComplete="off"
        placeholder="למשל: קבוצה א, ח'2…"
        hint="כך מבדילים בין כמה כיתות באותו מקצוע."
        defaultValue={values.group}
      />
    </>
  );
}
