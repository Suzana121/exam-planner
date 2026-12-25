/** The daily-minutes buttons offered by the exam form and the share form. */
const MINUTE_CHOICES = [5, 10, 15, 20, 30, 45, 60];

interface MinutesFieldProps {
  /** The value checked at first. */
  value: number;
  legend?: string;
  hint?: string;
}

/** "How many minutes a day": one radio per choice, named `dailyMinutes`. */
export function MinutesField({
  value,
  legend = 'כמה דקות ביום ללמוד?',
  hint = 'אפשר לשנות אחר כך. גם 10 דקות ביום מספיקות, אם לומדים כל יום.',
}: MinutesFieldProps) {
  // A value made elsewhere may not be one of the buttons; keep it choosable.
  const choices = MINUTE_CHOICES.includes(value)
    ? MINUTE_CHOICES
    : [...MINUTE_CHOICES, value].sort((a, b) => a - b);

  return (
    <fieldset className="choice-group">
      <legend>{legend}</legend>
      <div className="choices">
        {choices.map((choice) => (
          <label key={choice} className="choice">
            <input
              type="radio"
              name="dailyMinutes"
              value={choice}
              defaultChecked={choice === value}
            />
            <span>{choice}</span>
          </label>
        ))}
      </div>
      <p className="field-hint">{hint}</p>
    </fieldset>
  );
}
