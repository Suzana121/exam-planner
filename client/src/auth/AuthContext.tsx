import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { getSession, logout, type Session } from '../api/auth';
import { setUnauthorizedHandler } from '../api/client';

interface AuthValue {
  /** null when signed out. */
  session: Session | null;
  setSession: (session: Session | null) => void;
  /** Reloads the session, e.g. after the family's profiles changed. */
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

/**
 * Holds the session for the whole app. Renders nothing until the first /me answer, so no
 * screen has to handle an "unknown yet" state or flash a redirect.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // Any 401 from any request means the session is gone.
    setUnauthorizedHandler(() => setSession(null));
    const controller = new AbortController();
    getSession(controller.signal)
      .then(setSession)
      // 401 or offline: stay signed out. The landing page shows the server status.
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setReady(true);
      });
    return () => {
      controller.abort();
      setUnauthorizedHandler(null);
    };
  }, []);

  const refresh = useCallback(async () => {
    setSession(await getSession());
  }, []);

  const signOut = useCallback(async () => {
    await logout();
    setSession(null);
  }, []);

  const value = useMemo(
    () => ({ session, setSession, refresh, signOut }),
    [session, refresh, signOut],
  );

  return ready ? <AuthContext value={value}>{children}</AuthContext> : null;
}

export function useAuth(): AuthValue {
  const value = use(AuthContext);
  if (!value) throw new Error('useAuth() must be used inside <AuthProvider>');
  return value;
}

/** For screens behind RequireSession, where a session is guaranteed. */
export function useSession(): Session {
  const { session } = useAuth();
  if (!session) throw new Error('useSession() used outside <RequireSession>');
  return session;
}
