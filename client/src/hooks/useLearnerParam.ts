import { useSearchParams } from 'react-router';
import type { Profile } from '../api/auth';
import { useSession } from '../auth/AuthContext';

/**
 * Whose screen this is, from `?learner=<id>`: the active profile, or (for a guardian) one of
 * their children. An unknown id (a removed child, an edited link) falls back to the active
 * profile. `children` is empty for a child profile.
 */
export function useLearnerParam(): { learner: Profile; children: Profile[]; isSelf: boolean } {
  const { user, profiles } = useSession();
  const [params] = useSearchParams();
  const children = user.isChild ? [] : profiles.filter((profile) => profile.isChild);
  const learner = children.find((child) => child.id === params.get('learner')) ?? user;
  return { learner, children, isSelf: learner.id === user.id };
}
