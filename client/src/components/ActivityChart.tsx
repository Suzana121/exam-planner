import type { DayAnswers } from '../api/study';
import { answersText, shortDay, weekdayLetterOf } from '../lib/format';

/**
 * Answers on each of the last seven days, oldest on the right (RTL reading order), today on
 * the left in highlighter. The bars are decorative: a visually hidden table says the same.
 */
export function ActivityChart({ days, caption }: { days: DayAnswers[]; caption: string }) {
  const max = Math.max(1, ...days.map((d) => d.answers));
  const lastIndex = days.length - 1;

  return (
    <figure className="activity">
      <div className="activity-bars" aria-hidden="true">
        {days.map(({ day, answers }, i) => {
          const isToday = i === lastIndex;
          return (
            <div
              key={day}
              className="activity-day"
              data-today={isToday ? 'true' : undefined}
              title={`${shortDay(day)}: ${answersText(answers)}`}
            >
              {/* Labelled sparingly: today and the busiest day. The table has every value. */}
              <span className="activity-value">
                {isToday || (answers === max && answers > 0) ? answers : ''}
              </span>
              <span className="activity-column">
                <span
                  className="activity-bar"
                  data-empty={answers === 0 ? 'true' : undefined}
                  style={{ blockSize: `${(answers / max) * 100}%` }}
                />
              </span>
              <span className="activity-label">{isToday ? 'היום' : weekdayLetterOf(day)}</span>
            </div>
          );
        })}
      </div>
      {/* Wrapped: a table cannot shrink to 1px by itself, so it would widen the page. */}
      <div className="visually-hidden">
        <table>
          <caption>{caption}</caption>
          <thead>
            <tr>
              <th scope="col">יום</th>
              <th scope="col">תשובות</th>
            </tr>
          </thead>
          <tbody>
            {days.map(({ day, answers }, i) => (
              <tr key={day}>
                <th scope="row">{i === lastIndex ? `היום, ${shortDay(day)}` : shortDay(day)}</th>
                <td>{answers}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
