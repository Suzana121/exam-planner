/**
 * Readiness, 0–100, as a filling bar. The number is always written next to it, so the bar
 * only repeats what the text says.
 */
export function ReadinessMeter({
  value,
  size = 'small',
}: {
  value: number;
  size?: 'small' | 'large';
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
          <span>מוכנות למבחן</span>
          <span className="readiness-value">{value}%</span>
        </span>
      )}
      <span className="readiness-track" aria-hidden="true">
        <span className="readiness-fill" style={{ inlineSize: `${value}%` }} />
      </span>
    </span>
  );
}
