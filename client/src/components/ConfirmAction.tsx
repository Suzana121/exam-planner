import { useFormAction } from '../hooks/useFormAction';
import { FormError } from './FormError';

interface ConfirmActionProps {
  /** The question, naming what will be lost. */
  prompt: string;
  confirmLabel: string;
  pendingLabel: string;
  onConfirm: () => Promise<void>;
  onCancel: () => void;
}

/** "Are you sure?" in place, for an action that cannot be undone. */
export function ConfirmAction({
  prompt,
  confirmLabel,
  pendingLabel,
  onConfirm,
  onCancel,
}: ConfirmActionProps) {
  const [state, confirm, pending] = useFormAction(onConfirm);
  return (
    <form action={confirm} className="confirm">
      <p>{prompt}</p>
      <div className="actions">
        <button type="submit" className="button button-danger" disabled={pending}>
          {pending ? pendingLabel : confirmLabel}
        </button>
        {/* The button that opened this is gone; the safe choice takes its focus. */}
        <button type="button" className="button button-quiet" autoFocus onClick={onCancel}>
          ביטול
        </button>
      </div>
      <FormError message={state.error} />
    </form>
  );
}
