import { useActionState } from 'react';
import { messageOf } from '../api/client';

export interface FormState {
  /** The error to show under the form, or null. */
  error: string | null;
  /**
   * What was typed in the fields listed in `keep`, after a failed attempt. React resets a form
   * after its action runs, so those fields pass these back as `defaultValue`.
   */
  values: Record<string, string>;
}

const initial: FormState = { error: null, values: {} };

/**
 * A form action that turns any thrown error into a message for the user.
 * Use the returned action as `<form action>`, as with `useActionState`.
 * `keep` names the fields to restore after a failure; never list a password or PIN.
 */
export function useFormAction(
  run: (form: FormData) => Promise<void>,
  keep: readonly string[] = [],
) {
  return useActionState<FormState, FormData>(async (_previous, form) => {
    try {
      await run(form);
      return initial;
    } catch (err) {
      return {
        error: messageOf(err),
        values: Object.fromEntries(keep.map((name) => [name, textOf(form, name)])),
      };
    }
  }, initial);
}

/** Reads a text field from submitted form data. */
export function textOf(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}
