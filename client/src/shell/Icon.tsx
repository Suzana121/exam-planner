import type { NavIcon } from './nav';

/** The sign-up tiles' icons, one per account type (see lib/accountTypes.ts). */
type AccountTypeIcon = 'cap' | 'book' | 'family' | 'board';

export type IconName = NavIcon | 'account' | AccountTypeIcon;

const PATHS: Record<IconName, string> = {
  today: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  progress: 'M5 20V10M12 20V4M19 20v-7',
  classes: 'M3 5h18v11H3zM7 20h10M12 16v4M7 9h4',
  children:
    'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 5.5a3 3 0 0 1 0 5.5M18 14.5c1.9.8 3 2.9 3 5.5',
  add: 'M12 5v14M5 12h14',
  account: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4.4 3.6-8 8-8s8 3.6 8 8',
  cap: 'M2 9l10-5 10 5-10 5zM6 11v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5M22 9v6',
  book: 'M4 5.5C4 4.7 4.7 4 5.5 4H11v16H5.5c-.8 0-1.5-.7-1.5-1.5zM13 4h5.5c.8 0 1.5.7 1.5 1.5v13c0 .8-.7 1.5-1.5 1.5H13z',
  family:
    'M8 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20c0-3.3 2.7-6 6-6s6 2.7 6 6M17 13a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM15 20c0-2.2 1-4 3-4.5 2 .5 3 2.3 3 4.5',
  board: 'M3 4h18v11H3zM8 20l4-5 4 5M7 8h6M7 11h4',
};

/** A line icon. Decorative: the label next to it names the link or choice. */
export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      className="icon"
      aria-hidden="true"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
