import { useCallback, useEffect, useState } from 'react';
import { messageOf } from '../api/client';

export type Load<T> =
  { status: 'loading' } | { status: 'error'; error: string } | { status: 'ready'; data: T };

/**
 * Loads data for a screen and reloads when `key` changes. A newer load aborts the older one,
 * so a slow answer never overwrites a newer screen. `setData` applies local edits (an added
 * card) without fetching again.
 */
export function useLoad<T>(load: (signal: AbortSignal) => Promise<T>, key: string) {
  const [state, setState] = useState<Load<T> & { key: string }>({ status: 'loading', key });

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(
      (data) => setState({ status: 'ready', data, key }),
      (err: unknown) => {
        if (!controller.signal.aborted) setState({ status: 'error', error: messageOf(err), key });
      },
    );
    return () => controller.abort();
    // `load` is a new function each render; `key` names what it loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // While a new key loads, the old key's data is not shown as if it were the new one.
  const current: Load<T> = state.key === key ? state : { status: 'loading' };

  // Stable, so rows that receive it can skip re-rendering.
  const setData = useCallback((update: (data: T) => T) => {
    setState((previous) =>
      previous.status === 'ready' ? { ...previous, data: update(previous.data) } : previous,
    );
  }, []);

  return [current, setData] as const;
}
