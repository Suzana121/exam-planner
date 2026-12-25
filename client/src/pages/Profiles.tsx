import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { Profile } from '../api/auth';
import { useSession } from '../auth/AuthContext';
import { useReturnPath } from '../auth/returnPath';
import { Masthead } from '../components/Masthead';
import { UnlockDialog } from '../components/UnlockDialog';

/** "Who's studying?" on the shared family device. */
export function Profiles() {
  const { user, profiles } = useSession();
  const navigate = useNavigate();
  // Right after sign-in, the page that sent the visitor there (a classroom link, for one).
  const next = useReturnPath() ?? '/';
  const [unlocking, setUnlocking] = useState<Profile | null>(null);

  function choose(profile: Profile) {
    if (profile.id === user.id) navigate(next);
    else setUnlocking(profile);
  }

  return (
    <main className="guest">
      <Masthead />
      <section className="panel picker" aria-labelledby="picker-title">
        <h1 id="picker-title">מי לומד עכשיו?</h1>
        <ul className="profile-list">
          {profiles.map((profile) => (
            <li key={profile.id}>
              <button
                type="button"
                className="profile-tag"
                aria-current={profile.id === user.id ? 'true' : undefined}
                onClick={() => choose(profile)}
              >
                <span className="profile-initial" aria-hidden="true">
                  {profile.displayName.slice(0, 1)}
                </span>
                <span className="profile-name">{profile.displayName}</span>
                {profile.id === user.id ? (
                  <span className="profile-note">הפרופיל הפעיל</span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      </section>

      {unlocking ? (
        <UnlockDialog
          profile={unlocking}
          onUnlocked={() => navigate(next)}
          onClose={() => setUnlocking(null)}
        />
      ) : null}
    </main>
  );
}
