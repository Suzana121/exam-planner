import { Link } from 'react-router';

/**
 * The wordmark with a mini tear-off sheet. The sheet shows the days left to the exam today is
 * about, or (with none ahead, and for visitors) today's date, like a real desk calendar.
 */
export function Logo({ daysLeft }: { daysLeft?: number }) {
  const number = daysLeft !== undefined && daysLeft > 0 ? daysLeft : new Date().getDate();
  return (
    <Link to="/" className="logo">
      <span className="logo-sheet" aria-hidden="true">
        <span className="logo-binding" />
        <span className="logo-number">{number}</span>
      </span>
      <span className="logo-word">מתכנן למבחן</span>
    </Link>
  );
}
