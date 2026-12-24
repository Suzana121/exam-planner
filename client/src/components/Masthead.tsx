import type { ReactNode } from 'react';
import { Logo } from '../shell/Logo';

/** The top bar of the screens outside the app shell: the logo, then page actions. */
export function Masthead({ children }: { children?: ReactNode }) {
  return (
    <header className="masthead">
      <Logo />
      {children ? <nav className="masthead-nav">{children}</nav> : null}
    </header>
  );
}
