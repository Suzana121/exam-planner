import { useEffect, useRef } from 'react';
import { switchProfile, type Profile } from '../api/auth';
import { useAuth } from '../auth/AuthContext';
import { textOf, useFormAction } from '../hooks/useFormAction';
import { Field } from './Field';
import { FormError } from './FormError';
import { PinField } from './PinField';

interface UnlockDialogProps {
  profile: Profile;
  onUnlocked: () => void;
  onClose: () => void;
}

/** Asks for the child's PIN, or the guardian's password, before handing over the device. */
export function UnlockDialog({ profile, onUnlocked, onClose }: UnlockDialogProps) {
  const { setSession } = useAuth();
  const dialog = useRef<HTMLDialogElement>(null);

  // showModal() gives focus trapping, Escape to close and an inert page behind, for free.
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const [state, submit, pending] = useFormAction(async (form) => {
    setSession(await switchProfile({ userId: profile.id, secret: textOf(form, 'secret') }));
    onUnlocked();
  });

  return (
    <dialog ref={dialog} className="dialog" aria-labelledby="unlock-title" onClose={onClose}>
      <form action={submit} className="form">
        <h2 id="unlock-title">{profile.displayName}</h2>
        {profile.isChild ? (
          <PinField label="הקוד שלך" name="secret" hint="4 ספרות." autoFocus masked />
        ) : (
          <Field
            label="סיסמת ההורה"
            name="secret"
            type="password"
            // Not "current-password": the browser would offer the guardian's saved password
            // to whoever is holding the shared device.
            autoComplete="new-password"
            dir="ltr"
            required
            autoFocus
          />
        )}
        <FormError message={state.error} />
        <div className="actions">
          <button type="submit" className="button" disabled={pending}>
            {pending ? 'בודקים…' : 'כניסה'}
          </button>
          <button
            type="button"
            className="button button-quiet"
            onClick={() => dialog.current?.close()}
          >
            ביטול
          </button>
        </div>
      </form>
    </dialog>
  );
}
