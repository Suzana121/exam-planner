import { useEffect, useRef, useState } from 'react';

/** How long "הועתק" stays on the button. */
const SHOWN_MS = 2000;

export type CopyState<K extends string> =
  { status: 'idle' } | { status: 'copied'; what: K } | { status: 'failed'; what: K };

/**
 * Copies text to the clipboard and says how it went: `copied` for a moment, then idle again;
 * `failed` stays until the next try. The clipboard needs a secure page (HTTPS or localhost), so
 * on a plain-HTTP address it is missing and the copy fails.
 */
export function useCopy<K extends string>() {
  const [state, setState] = useState<CopyState<K>>({ status: 'idle' });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy(what: K, text: string) {
    clearTimeout(timer.current);
    try {
      if (!navigator.clipboard) throw new Error('No clipboard');
      await navigator.clipboard.writeText(text);
      setState({ status: 'copied', what });
      timer.current = setTimeout(() => setState({ status: 'idle' }), SHOWN_MS);
    } catch {
      setState({ status: 'failed', what });
    }
  }

  return [state, copy] as const;
}
