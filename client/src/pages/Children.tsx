import { useState } from 'react';
import { Link } from 'react-router';
import { addChild, removeChild, type Profile } from '../api/auth';
import { useAuth, useSession } from '../auth/AuthContext';
import { Field } from '../components/Field';
import { FormError } from '../components/FormError';
import { Masthead } from '../components/Masthead';
import { PinField } from '../components/PinField';
import { textOf, useFormAction } from '../hooks/useFormAction';

const KEEP = ['displayName'];

/** The guardian adds and removes child profiles. The list comes from the session's profiles. */
export function Children() {
  const { refresh } = useAuth();
  const children = useSession().profiles.filter((profile) => profile.isChild);

  const [addState, add, adding] = useFormAction(async (form) => {
    await addChild({ displayName: textOf(form, 'displayName'), pin: textOf(form, 'pin') });
    await refresh();
  }, KEEP);

  return (
    <main className="page">
      <Masthead>
        <Link to="/" className="link">
          חזרה לדף הבית
        </Link>
      </Masthead>

      <section className="form-page" aria-labelledby="children-title">
        <h1 id="children-title">הילדים שלי</h1>
        <p className="lede">
          כל ילד מקבל פרופיל משלו, עם קוד של 4 ספרות. כך אפשר ללמוד על אותו מכשיר בלי להתבלבל.
        </p>

        {children.length > 0 ? (
          <ul className="child-list">
            {children.map((child) => (
              <ChildRow key={child.id} child={child} />
            ))}
          </ul>
        ) : (
          <p className="empty">עוד אין פרופילים לילדים. הוסיפו את הראשון כאן למטה.</p>
        )}

        <form action={add} className="form" aria-labelledby="add-child-title">
          <h2 id="add-child-title">הוספת ילד</h2>
          <Field
            label="שם"
            name="displayName"
            autoComplete="off"
            required
            maxLength={40}
            defaultValue={addState.values.displayName}
          />
          <PinField
            label="קוד כניסה"
            name="pin"
            hint="4 ספרות שהילד יזכור. הוא יקליד אותן כדי להיכנס לפרופיל."
          />
          <FormError message={addState.error} />
          <button type="submit" className="button" disabled={adding}>
            {adding ? 'מוסיפים…' : 'הוספה'}
          </button>
        </form>
      </section>
    </main>
  );
}

/** Removing deletes the child's exams too, so it asks once more before acting. */
function ChildRow({ child }: { child: Profile }) {
  const { refresh } = useAuth();
  const [confirming, setConfirming] = useState(false);

  const [state, remove, removing] = useFormAction(async () => {
    await removeChild(child.id);
    await refresh();
  });

  return (
    <li className="child-row">
      <span className="child-name">{child.displayName}</span>
      {confirming ? (
        <form action={remove} className="child-confirm">
          <p>להסיר את {child.displayName}? גם המבחנים והכרטיסיות של הפרופיל יימחקו.</p>
          <div className="actions">
            <button type="submit" className="button button-danger" disabled={removing}>
              {removing ? 'מסירים…' : 'הסרה'}
            </button>
            {/* The "remove" button that had focus is gone; the safe choice takes it. */}
            <button
              type="button"
              className="button button-quiet"
              autoFocus
              onClick={() => setConfirming(false)}
            >
              ביטול
            </button>
          </div>
          <FormError message={state.error} />
        </form>
      ) : (
        <button type="button" className="button button-quiet" onClick={() => setConfirming(true)}>
          הסרה
        </button>
      )}
    </li>
  );
}
