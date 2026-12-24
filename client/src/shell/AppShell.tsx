import {
  createContext,
  use,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from 'react';
import { Link, NavLink, Outlet, useMatch, useNavigate } from 'react-router';
import type { Session } from '../api/auth';
import { messageOf } from '../api/client';
import { listExams } from '../api/exams';
import { useAuth } from '../auth/AuthContext';
import { FormError } from '../components/FormError';
import { useLoad, type Load } from '../hooks/useLoad';
import { daysLeftShortText } from '../lib/format';
import { examPath, NEW_EXAM_PATH } from '../lib/paths';
import { Icon } from './Icon';
import { Logo } from './Logo';
import {
  focusExamOf,
  mainLinks,
  ROLE_LABEL,
  roleOf,
  tabLinks,
  upcomingExams,
  type NavLinkItem,
  type ShellRole,
} from './nav';

export type ExamsLoad = Load<Awaited<ReturnType<typeof listExams>>>;

interface OwnExams {
  load: ExamsLoad;
  /** Loads the list again, after something changed it (an exam saved, cards imported). */
  refresh: () => void;
}

const OwnExamsContext = createContext<OwnExams | null>(null);

/**
 * The active profile's own exams, as the shell loaded them for its sidebar. Home reads them
 * from here instead of asking the server a second time.
 */
export function useOwnExams(): OwnExams {
  const value = use(OwnExamsContext);
  if (!value) throw new Error('useOwnExams() used outside <AppShell>');
  return value;
}

/** Lets a page with unsaved work (practice, document review) hold the shell's links. */
const UnsavedContext = createContext<((unsaved: boolean) => void) | null>(null);

/**
 * While `unsaved` is true, the sidebar, tab bar and account menu ask before leaving the page,
 * as the page's own exit link does.
 */
export function useUnsavedGuard(unsaved: boolean) {
  const setUnsaved = use(UnsavedContext);
  useEffect(() => {
    if (!setUnsaved) return;
    setUnsaved(unsaved);
    return () => setUnsaved(false);
  }, [setUnsaved, unsaved]);
}

/** How many upcoming exams the sidebar lists; the home page has them all. */
const SIDEBAR_EXAMS = 5;

/**
 * The frame of every signed-in screen: a dark sidebar from 52rem, a bottom tab bar on phones.
 * For a visitor it renders the page alone, so the front page can be either.
 */
export function AppShell() {
  const { session } = useAuth();
  return session ? <SignedInShell session={session} /> : <Outlet />;
}

function SignedInShell({ session }: { session: Session }) {
  // Loaded once per profile, and again on refresh(); the old list stays on screen meanwhile,
  // so the sidebar does not blink.
  const [revision, setRevision] = useState(0);
  const [exams] = useLoad(
    (signal) => listExams(undefined, signal),
    `${session.user.id}:${revision}`,
    { keepPrevious: true },
  );
  const refresh = useCallback(() => setRevision((n) => n + 1), []);
  const ownExams = useMemo(() => ({ load: exams, refresh }), [exams, refresh]);
  const list = exams.status === 'ready' ? exams.data.exams : [];
  const role = roleOf(session);
  const focus = focusExamOf(list);
  // Practice takes the whole phone screen: its answers sit at the bottom, under the thumb.
  const focusMode = useMatch('/exams/:examId/practice') !== null;
  const [unsaved, setUnsaved] = useState(false);
  const [leavingTo, setLeavingTo] = useState<string | null>(null);
  const navigate = useNavigate();

  // One check for every shell link: a page's unsaved work is not dropped by the chrome around it.
  function holdLinks(event: MouseEvent) {
    if (!unsaved) return;
    const link = (event.target as HTMLElement).closest('a');
    // Links inside the page are its own to guard; the skip link stays on the page.
    if (!link || link.closest('#main') || link.getAttribute('href')?.startsWith('#')) return;
    event.preventDefault();
    event.stopPropagation();
    (document.querySelector('[popover]:popover-open') as HTMLElement | null)?.hidePopover();
    setLeavingTo(link.getAttribute('href'));
  }

  function leave(to: string) {
    setLeavingTo(null);
    setUnsaved(false);
    navigate(to);
  }

  return (
    <OwnExamsContext value={ownExams}>
      <UnsavedContext value={setUnsaved}>
        <div
          className="shell"
          data-focus={focusMode ? 'true' : undefined}
          onClickCapture={holdLinks}
        >
          <a className="skip-link" href="#main">
            דילוג לתוכן
          </a>
          <aside className="sidebar">
            <Logo daysLeft={focus?.daysLeft} />
            <nav aria-label="ניווט ראשי">
              <ul>
                {mainLinks(role, focus).map((link) => (
                  <li key={link.to}>
                    <NavLink to={link.to} end={link.end} className="sidebar-link">
                      {link.label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </nav>
            <section className="sidebar-exams" aria-labelledby="sidebar-exams-title">
              <h2 id="sidebar-exams-title" className="sidebar-heading">
                המבחנים הקרובים
              </h2>
              <ul>
                {upcomingExams(list)
                  .slice(0, SIDEBAR_EXAMS)
                  .map((exam) => (
                    <li key={exam.id}>
                      <NavLink to={examPath(exam.id)} className="sidebar-exam">
                        <span className="sidebar-exam-title">{exam.title}</span>
                        <span className="sidebar-exam-days">
                          {daysLeftShortText(exam.daysLeft)}
                        </span>
                      </NavLink>
                    </li>
                  ))}
              </ul>
              <Link to={NEW_EXAM_PATH} className="sidebar-add">
                + מבחן חדש
              </Link>
            </section>
            <div className="sidebar-account">
              <Who session={session} role={role} />
              <AccountActions session={session} role={role} />
            </div>
          </aside>

          <main id="main" className="shell-main" tabIndex={-1}>
            {leavingTo !== null && unsaved ? (
              <LeaveAsk onStay={() => setLeavingTo(null)} onLeave={() => leave(leavingTo)} />
            ) : null}
            <Outlet />
          </main>

          {focusMode ? null : (
            <TabBar session={session} role={role} links={tabLinks(role, focus)} />
          )}
        </div>
      </UnsavedContext>
    </OwnExamsContext>
  );
}

function LeaveAsk({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) {
  const stayRef = useRef<HTMLButtonElement>(null);
  useEffect(() => stayRef.current?.focus(), []);
  return (
    <div className="practice-problem leave-ask" role="alert">
      <p>יש כאן עבודה שעוד לא נשמרה. אם יוצאים עכשיו, היא לא תישמר.</p>
      <div className="actions">
        <button type="button" className="button button-quiet" ref={stayRef} onClick={onStay}>
          להישאר
        </button>
        <button type="button" className="link" onClick={onLeave}>
          יציאה בלי לשמור
        </button>
      </div>
    </div>
  );
}

function Who({ session, role }: { session: Session; role: ShellRole }) {
  const name = session.user.displayName;
  return (
    <p className="who">
      <span className="avatar" aria-hidden="true">
        {name.slice(0, 1)}
      </span>
      <span>
        {name}, {ROLE_LABEL[role]}
      </span>
    </p>
  );
}

/** Switch profile, the family (until there is one, from here), sign out. */
function AccountActions({ session, role }: { session: Session; role: ShellRole }) {
  const { signOut } = useAuth();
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
    <div className="account-actions">
      {session.profiles.length > 1 ? (
        <Link to="/profiles" className="link">
          החלפת פרופיל
        </Link>
      ) : null}
      {role === 'learner' ? (
        <Link to="/children" className="link">
          הוספת פרופיל לילד
        </Link>
      ) : null}
      <button type="button" className="link" onClick={handleSignOut}>
        יציאה
      </button>
      <FormError message={error} />
    </div>
  );
}

/** Phones: up to three links and the account menu, icon above label. */
function TabBar({
  session,
  role,
  links,
}: {
  session: Session;
  role: ShellRole;
  links: NavLinkItem[];
}) {
  const menuId = useId();

  return (
    <>
      <nav className="tabbar" aria-label="ניווט ראשי">
        <ul>
          {links.map((link) => (
            <li key={link.to}>
              <NavLink to={link.to} end={link.end} className="tabbar-item">
                <Icon name={link.icon} />
                <span>{link.shortLabel ?? link.label}</span>
              </NavLink>
            </li>
          ))}
          <li>
            <button type="button" className="tabbar-item" popoverTarget={menuId}>
              <Icon name="account" />
              <span>החשבון</span>
            </button>
          </li>
        </ul>
      </nav>
      {/* A native popover: light dismiss, Escape and focus return come with it. */}
      <div
        id={menuId}
        popover="auto"
        className="account-menu"
        onClick={(event) => {
          // A chosen link leads away, so the menu closes behind it.
          if ((event.target as HTMLElement).closest('a')) event.currentTarget.hidePopover();
        }}
      >
        <Who session={session} role={role} />
        <AccountActions session={session} role={role} />
      </div>
    </>
  );
}
