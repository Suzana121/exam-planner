/**
 * Readiness, 0–100, as a filling bar. The number is always written next to it, so the bar
 * only repeats what the text says. `label={null}` drops the words where a column header
 * already says them.
 */
export function ReadinessMeter({
  value,
  size = 'small',
  label = 'מוכנות למבחן',
}: {
  value: number;
  size?: 'small' | 'large';
  label?: string | null;
}) {
  return (
    <span className="readiness" data-size={size}>
      {size === 'large' ? (
        <span className="readiness-number">
          {value}
          <span className="readiness-percent">%</span>
        </span>
      ) : (
        <span className="readiness-label">
          {label === null ? null : <span>{label}</span>}
          <span className="readiness-value">{value}%</span>
        </span>
      )}
      <span className="readiness-track" aria-hidden="true">
        <span className="readiness-fill" style={{ inlineSize: `${value}%` }} />
      </span>
    </span>
  );
}
