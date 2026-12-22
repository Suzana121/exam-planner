import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { messageOf } from '../api/client';
import { useAuth, useSession } from '../auth/AuthContext';
import { FormError } from '../components/FormError';
import { Masthead } from '../components/Masthead';

/** Placeholder until exams arrive in stage 3: whose profile is active, and the family actions. */
export function Home() {
  const { signOut } = useAuth();
  const { user, profiles } = useSession();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  async function handleSignOut() {
    try {
      await signOut();
      navigate('/', { replace: true });
    } catch (err) {
      setError(messageOf(err));
    }
  }

  return (
    <main className="page">
      <Masthead>
        {profiles.length > 1 ? (
          <Link to="/profiles" className="link">
            החלפת פרופיל
          </Link>
        ) : null}
        {user.isChild ? null : (
          <Link to="/children" className="link">
            הילדים שלי
          </Link>
        )}
        <button type="button" className="link" onClick={handleSignOut}>
          יציאה
        </button>
      </Masthead>

      <section className="home" aria-labelledby="home-title">
        <h1 id="home-title">שלום, {user.displayName}</h1>
        <p className="lede">
          {user.isChild
            ? 'עוד אין לך מבחנים. כשההורה יוסיף מבחן, הוא יופיע כאן.'
            : 'עוד אין מבחנים. בקרוב תוכלו להוסיף מבחן ואת החומר שלו.'}
        </p>
        <FormError message={error} />
      </section>
    </main>
  );
}
