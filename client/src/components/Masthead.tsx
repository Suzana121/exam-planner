import type { ReactNode } from 'react';
import { Link } from 'react-router';

/** The wordmark on every page, with page actions (sign-out, switch profile) at the far end. */
export function Masthead({ children }: { children?: ReactNode }) {
  return (
    <header className="masthead">
      <Link to="/" className="wordmark">
        מתכנן למבחן
      </Link>
      {children ? <nav className="masthead-nav">{children}</nav> : null}
    </header>
  );
}
