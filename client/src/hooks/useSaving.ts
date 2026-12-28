import { useState } from 'react';
import { messageOf } from '../api/client';

/**
 * One save outside a form (a switch, a select): `run` marks it as saving, clears the last error,
 * and keeps the API's message if it fails.
 */
export function useSaving<A extends unknown[]>(
  save: (...args: A) => Promise<void>,
): [saving: boolean, error: string | null, run: (...args: A) => Promise<void>] {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(...args: A) {
    setSaving(true);
    setError(null);
    try {
      await save(...args);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setSaving(false);
    }
  }

  return [saving, error, run];
}
