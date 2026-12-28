import { Link } from 'react-router';
import { login } from '../api/auth';
import { useAuth } from '../auth/AuthContext';
import { returnState, useReturnPath } from '../auth/returnPath';
import { Field } from '../components/Field';
import { FormError } from '../components/FormError';
import { Masthead } from '../components/Masthead';
import { textOf, useFormAction } from '../hooks/useFormAction';

const KEEP = ['email'];

export function Login() {
  const { setSession } = useAuth();
  // Passed on, so switching between sign-in and sign-up keeps where to go next.
  const returnTo = returnState(useReturnPath());

  // On success GuestOnly moves the now signed-in visitor on.
  const [state, submit, pending] = useFormAction(async (form) => {
    setSession(await login({ email: textOf(form, 'email'), password: textOf(form, 'password') }));
  }, KEEP);

  return (
    <main className="guest">
      <Masthead />
      <section className="panel auth-panel" aria-labelledby="login-title">
        <h1 id="login-title">כניסה</h1>

        <form action={submit} className="form">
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
            autoComplete="current-password"
            dir="ltr"
            required
          />
          <FormError message={state.error} />
          <button type="submit" className="button" disabled={pending}>
            {pending ? 'נכנסים…' : 'כניסה'}
          </button>
        </form>

        <p className="form-switch">
          אין לך חשבון? {/* Keeps where to go afterwards (a classroom link, for one). */}
          <Link to="/register" state={returnTo}>
            הרשמה
          </Link>
        </p>
      </section>
    </main>
  );
}
