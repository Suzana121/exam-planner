import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { messageOf } from '../api/client';
import { useAuth, useSession } from '../auth/AuthContext';
import { FormError } from './FormError';
import { Masthead } from './Masthead';

/** The masthead of the signed-in home: switch profile, the family, sign out. */
export function SignedInMasthead() {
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
      <FormError message={error} />
    </Masthead>
  );
}
