import { useCallback, useEffect, useState } from 'react';
import { messageOf } from '../api/client';

export type Load<T> =
  { status: 'loading' } | { status: 'error'; error: string } | { status: 'ready'; data: T };

/** What `useLoad` keeps: the last load, and the key it was for. */
export type KeyedLoad<T> = Load<T> & { key: string };

/**
 * A local edit made while `key` was on screen. It applies only to that key's data: an edit that
 * ends after the screen moved on (a join that finishes once the guardian picked another child)
 * is dropped instead of landing in the other screen's data.
 */
export function updateFor<T>(
  state: KeyedLoad<T>,
  key: string,
  update: (data: T) => T,
): KeyedLoad<T> {
  return state.status === 'ready' && state.key === key
    ? { ...state, data: update(state.data) }
    : state;
}

/**
 * Loads data for a screen and reloads when `key` changes. A newer load aborts the older one,
 * so a slow answer never overwrites a newer screen. `setData` applies local edits (an added
 * card) without fetching again, to the data of the key it was made under (`updateFor`). With `keepPrevious`, the last data stays on screen while a new
 * key loads (for chrome such as the sidebar, which should not blink on every navigation).
 */
export function useLoad<T>(
  load: (signal: AbortSignal) => Promise<T>,
  key: string,
  { keepPrevious = false }: { keepPrevious?: boolean } = {},
) {
  const [state, setState] = useState<KeyedLoad<T>>({ status: 'loading', key });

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
  const current: Load<T> =
    state.key === key || (keepPrevious && state.status === 'ready') ? state : { status: 'loading' };

  // Stable for a key, so rows that receive it can skip re-rendering.
  const setData = useCallback(
    (update: (data: T) => T) => setState((previous) => updateFor(previous, key, update)),
    [key],
  );

  return [current, setData] as const;
}
