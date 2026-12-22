import { Field } from './Field';

interface PinFieldProps {
  label: string;
  name: string;
  hint: string;
  autoFocus?: boolean;
  /** Mask the digits: when unlocking on a shared device, not when the guardian sets the PIN. */
  masked?: boolean;
}

/** A 4-digit PIN: the number pad on phones, digits only. Matches the server's `pin` schema. */
export function PinField({ masked = false, ...props }: PinFieldProps) {
  return (
    <Field
      {...props}
      type={masked ? 'password' : 'text'}
      className="pin-input"
      inputMode="numeric"
      pattern="\d{4}"
      maxLength={4}
      autoComplete="off"
      spellCheck={false}
      dir="ltr"
      required
    />
  );
}
