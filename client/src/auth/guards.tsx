import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from './AuthContext';
import { returnState, useReturnPath } from './returnPath';

/**
 * Renders nested routes only for a signed-in visitor; others go to the sign-in page, which
 * brings them back here (query included, so a `/join?code=` link keeps its code).
 */
export function RequireSession() {
  const { session } = useAuth();
  const { pathname, search } = useLocation();
  return session ? (
    <Outlet />
  ) : (
    <Navigate to="/login" replace state={returnState(pathname + search)} />
  );
}

/** Managing the family is for the guardian; a child profile goes back home. */
export function RequireGuardian() {
  const { session } = useAuth();
  return session?.user.isChild ? <Navigate to="/" replace /> : <Outlet />;
}

/**
 * Register and sign-in pages, for signed-out visitors only. This is also the one place that
 * decides where a visitor goes right after signing in.
 */
export function GuestOnly() {
  const { session } = useAuth();
  // Checked: only a path on this site (see returnPath.ts).
  const from = useReturnPath();
  if (!session) return <Outlet />;
  // A family device first asks who is studying, then goes on to the same page.
  if (session.profiles.length > 1) {
    return <Navigate to="/profiles" replace state={returnState(from)} />;
  }
  // Otherwise, back to the page that sent the visitor to sign in.
  return <Navigate to={from ?? '/'} replace />;
}
