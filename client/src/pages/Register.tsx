import { Link } from 'react-router';
import { register } from '../api/auth';
import { useAuth } from '../auth/AuthContext';
import { Field } from '../components/Field';
import { FormError } from '../components/FormError';
import { Masthead } from '../components/Masthead';
import { textOf, useFormAction } from '../hooks/useFormAction';

const KEEP = ['email', 'displayName'];

export function Register() {
  const { setSession } = useAuth();

  // On success GuestOnly moves the now signed-in visitor on.
  const [state, submit, pending] = useFormAction(async (form) => {
    setSession(
      await register({
        email: textOf(form, 'email'),
        password: textOf(form, 'password'),
        displayName: textOf(form, 'displayName'),
      }),
    );
  }, KEEP);

  return (
    <main className="guest">
      <Masthead />
      <section className="panel auth-panel" aria-labelledby="register-title">
        <h1 id="register-title">פתיחת חשבון</h1>
        <p className="lede">החשבון שלך. אחר כך אפשר להוסיף פרופילים לילדים.</p>

        <form action={submit} className="form">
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
          כבר יש לך חשבון? <Link to="/login">כניסה</Link>
        </p>
      </section>
    </main>
  );
}
