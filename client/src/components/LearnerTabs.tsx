import { Link } from 'react-router';
import { useSession } from '../auth/AuthContext';
import { useLearnerParam } from '../hooks/useLearnerParam';

/**
 * A guardian's pick of whose screen is open: their own ("שלי"), or one child's. Nothing for
 * someone without child profiles. `pathFor` builds each learner's link (`?learner=`).
 */
export function LearnerTabs({
  pathFor,
  label,
}: {
  pathFor: (learnerId: string) => string;
  /** The nav's accessible name, such as "של מי המבחנים". */
  label: string;
}) {
  const { user } = useSession();
  const { learner, children } = useLearnerParam();
  if (children.length === 0) return null;

  return (
    <nav className="segmented" aria-label={label}>
      {[user, ...children].map((profile) => (
        <Link
          key={profile.id}
          to={pathFor(profile.id)}
          className="segment"
          aria-current={profile.id === learner.id ? 'page' : undefined}
        >
          {profile.id === user.id ? 'שלי' : <bdi>{profile.displayName}</bdi>}
        </Link>
      ))}
    </nav>
  );
}
