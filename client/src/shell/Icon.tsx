import type { NavIcon } from './nav';

const PATHS: Record<NavIcon | 'account', string> = {
  today: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  progress: 'M5 20V10M12 20V4M19 20v-7',
  children:
    'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 5.5a3 3 0 0 1 0 5.5M18 14.5c1.9.8 3 2.9 3 5.5',
  add: 'M12 5v14M5 12h14',
  account: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4.4 3.6-8 8-8s8 3.6 8 8',
};

/** A line icon for the nav. Decorative: the label next to it names the link. */
export function Icon({ name }: { name: NavIcon | 'account' }) {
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
