import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from './AuthContext';

/** Renders nested routes only for a signed-in visitor; others go to the sign-in page. */
export function RequireSession() {
  const { session } = useAuth();
  const location = useLocation();
  return session ? (
    <Outlet />
  ) : (
    <Navigate to="/login" replace state={{ from: location.pathname }} />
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
  const from: unknown = useLocation().state?.from;
  if (!session) return <Outlet />;
  // A family device first asks who is studying.
  if (session.profiles.length > 1) return <Navigate to="/profiles" replace />;
  // Otherwise, back to the page that sent the visitor to sign in.
  return <Navigate to={typeof from === 'string' ? from : '/'} replace />;
}
