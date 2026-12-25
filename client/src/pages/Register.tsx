import { useId, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { register, type AccountType } from '../api/auth';
import { useAuth } from '../auth/AuthContext';
import { returnState, useReturnPath } from '../auth/returnPath';
import { Field } from '../components/Field';
import { FormError } from '../components/FormError';
import { Masthead } from '../components/Masthead';
import { textOf, useFormAction } from '../hooks/useFormAction';
import { ACCOUNT_TYPE_OPTIONS } from '../lib/accountTypes';
import { Icon } from '../shell/Icon';

const KEEP = ['accountType', 'email', 'displayName'];
const CHOOSE_TYPE = 'בחרו סוג חשבון: מה מתאר אתכם הכי טוב?';

export function Register() {
  const { setSession } = useAuth();
  // Passed on, so switching between sign-in and sign-up keeps where to go next.
  const returnTo = returnState(useReturnPath());
  // Checked here before anything is sent, so this message always shows on the tiles.
  const [typeMissing, setTypeMissing] = useState(false);

  // On success GuestOnly moves the now signed-in visitor on.
  const [state, submit, pending] = useFormAction(async (form) => {
    setSession(
      await register({
        // checkType has made sure one of the radios is chosen.
        accountType: textOf(form, 'accountType') as AccountType,
        email: textOf(form, 'email'),
        password: textOf(form, 'password'),
        displayName: textOf(form, 'displayName'),
      }),
    );
  }, KEEP);

  // Runs before the action; stopping the submit keeps everything typed so far.
  function checkType(event: FormEvent<HTMLFormElement>) {
    const missing = !new FormData(event.currentTarget).get('accountType');
    setTypeMissing(missing);
    if (!missing) return;
    event.preventDefault();
    event.currentTarget.querySelector<HTMLInputElement>('input[name="accountType"]')?.focus();
  }

  return (
    <main className="guest">
      <Masthead />
      <section className="panel auth-panel register-panel" aria-labelledby="register-title">
        <h1 id="register-title">פתיחת חשבון</h1>
        <p className="lede">החשבון שלך. אחר כך אפשר להוסיף פרופילים לילדים.</p>

        <form action={submit} onSubmit={checkType} className="form">
          <AccountTypeTiles
            chosen={state.values.accountType ?? ''}
            error={typeMissing ? CHOOSE_TYPE : null}
            onChoose={() => setTypeMissing(false)}
          />
          <Field
            label="השם שלך"
            name="displayName"
            autoComplete="name"
            required
            maxLength={40}
            defaultValue={state.values.displayName}
          />
          <Field
            label="מייל"
            name="email"
            type="email"
            autoComplete="email"
            spellCheck={false}
            dir="ltr"
            required
            defaultValue={state.values.email}
          />
          <Field
            label="סיסמה"
            name="password"
            type="password"
            autoComplete="new-password"
            dir="ltr"
            required
            minLength={8}
            hint="8 תווים לפחות."
          />
          <FormError message={state.error} />
          <button type="submit" className="button" disabled={pending}>
            {pending ? 'פותחים חשבון…' : 'פתיחת חשבון'}
          </button>
        </form>

        <p className="form-switch">
          כבר יש לך חשבון? {/* Keeps where to go afterwards (a classroom link, for one). */}
          <Link to="/login" state={returnTo}>
            כניסה
          </Link>
        </p>
      </section>
    </main>
  );
}

/**
 * "Who are you?" as native radios inside labels, on a native fieldset and legend: arrow keys
 * move within the group, the form submits the choice, and each label (title and sentence)
 * names its radio. Nothing is preselected and there
 * is no `required`: the form checks the choice itself and shows its message here.
 */
function AccountTypeTiles({
  chosen,
  error,
  onChoose,
}: {
  chosen: string;
  error: string | null;
  onChoose: () => void;
}) {
  const errorId = useId();
  return (
    <fieldset
      className="choice-group type-tiles"
      aria-describedby={error ? errorId : undefined}
      data-invalid={error ? 'true' : undefined}
      onChange={onChoose}
    >
      <legend>מי אתם?</legend>
      <div className="type-tiles-grid">
        {ACCOUNT_TYPE_OPTIONS.map((option) => (
          <label key={option.value} className="choice type-tile">
            <input
              type="radio"
              name="accountType"
              value={option.value}
              defaultChecked={chosen === option.value}
            />
            <span>
              <span className="type-tile-icon">
                <Icon name={option.icon} />
              </span>
              <span className="type-tile-text">
                <span className="type-tile-title">{option.label}</span>
                <span className="type-tile-description">{option.description}</span>
              </span>
            </span>
          </label>
        ))}
      </div>
      <FormError id={errorId} message={error} />
    </fieldset>
  );
}
