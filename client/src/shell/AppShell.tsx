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
import { updateAccountType, type AccountType, type Session } from '../api/auth';
import { messageOf } from '../api/client';
import { listExams } from '../api/exams';
import { useAuth } from '../auth/AuthContext';
import { FormError } from '../components/FormError';
import { useLoad, type Load } from '../hooks/useLoad';
import { ACCOUNT_TYPE_OPTIONS } from '../lib/accountTypes';
import { daysLeftShortText } from '../lib/format';
import { examPath, NEW_EXAM_PATH } from '../lib/paths';
import { Icon } from './Icon';
import { LeaveGuardContext, useAskBeforeLeaving, useLeaveGuard } from './leaveGuard';
import { Logo } from './Logo';
import {
  accountMenu,
  focusExamOf,
  mainLinks,
  ROLE_LABEL,
  roleOf,
  tabLinks,
  upcomingExams,
  type AccountMenu,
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
  // Worked out once, so the sidebar and the phone's menu offer the same.
  const role = roleOf(session);
  const menu = accountMenu(session);
  const focus = focusExamOf(list);
  // Practice takes the whole phone screen: its answers sit at the bottom, under the thumb.
  const focusMode = useMatch('/exams/:examId/practice') !== null;
  const guard = useLeaveGuard();
  const navigate = useNavigate();

  // One check for every shell link: a page's unsaved work is not dropped by the chrome around it.
  function holdLinks(event: MouseEvent) {
    if (!guard.unsaved) return;
    const link = (event.target as HTMLElement).closest('a');
    // Links inside the page are its own to guard; the skip link stays on the page.
    if (!link || link.closest('#main') || link.getAttribute('href')?.startsWith('#')) return;
    event.preventDefault();
    event.stopPropagation();
    (document.querySelector('[popover]:popover-open') as HTMLElement | null)?.hidePopover();
    const to = link.getAttribute('href') ?? '/';
    guard.ask(() => navigate(to));
  }

  return (
    <OwnExamsContext value={ownExams}>
      <LeaveGuardContext value={guard.value}>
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
                {mainLinks(session, focus).map((link) => (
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
              <AccountActions session={session} menu={menu} />
            </div>
          </aside>

          <main id="main" className="shell-main" tabIndex={-1}>
            {guard.pending ? <LeaveAsk onStay={guard.stay} onLeave={guard.leave} /> : null}
            <Outlet />
          </main>

          {focusMode ? null : (
            <TabBar session={session} role={role} menu={menu} links={tabLinks(session, focus)} />
          )}
        </div>
      </LeaveGuardContext>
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

/** The account type, switch profile, the family (until there is one, from here), sign out. */
function AccountActions({ session, menu }: { session: Session; menu: AccountMenu }) {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const askBeforeLeaving = useAskBeforeLeaving();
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
      {menu.changeType ? <AccountTypeSelect current={session.user.accountType} /> : null}
      {session.profiles.length > 1 ? (
        <Link to="/profiles" className="link">
          החלפת פרופיל
        </Link>
      ) : null}
      {menu.addChild ? (
        <Link to="/children" className="link">
          הוספת פרופיל לילד
        </Link>
      ) : null}
      <button
        type="button"
        className="link"
        onClick={(event) => {
          // From the phone's menu: close it, so the question (or the front page) shows.
          (event.currentTarget.closest('[popover]') as HTMLElement | null)?.hidePopover();
          askBeforeLeaving(() => void handleSignOut());
        }}
      >
        יציאה
      </button>
      <FormError message={error} />
    </div>
  );
}

/**
 * An adult changes what the app is shaped for. Only the view changes: permissions do not
 * depend on the type. The answer is the new session, so the nav follows at once.
 */
function AccountTypeSelect({ current }: { current: AccountType }) {
  const { setSession } = useAuth();
  const id = useId();
  const errorId = `${id}-error`;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(accountType: AccountType) {
    setSaving(true);
    setError(null);
    try {
      setSession(await updateAccountType(accountType));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="field account-type">
      <label htmlFor={id}>סוג החשבון</label>
      <select
        id={id}
        value={current}
        disabled={saving}
        aria-busy={saving || undefined}
        aria-describedby={error ? errorId : undefined}
        // The options are the account types, so the value is one of them.
        onChange={(event) => void change(event.target.value as AccountType)}
      >
        {ACCOUNT_TYPE_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <FormError id={errorId} message={error} />
    </div>
  );
}

/** Phones: up to three links and the account menu, icon above label. */
function TabBar({
  session,
  role,
  menu,
  links,
}: {
  session: Session;
  role: ShellRole;
  menu: AccountMenu;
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
        <AccountActions session={session} menu={menu} />
      </div>
    </>
  );
}
