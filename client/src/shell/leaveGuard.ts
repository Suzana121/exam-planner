import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from 'react';

/**
 * Leaving a page with unsaved work (practice answers, cards picked from a document) asks first.
 * A page reports its state with `useUnsavedGuard`; the shell asks before its own links, sign-out
 * and the browser's back button. The page's own exit link keeps its own ask.
 *
 * `BrowserRouter` has no navigation blocker, so the back button is held with one extra history
 * entry for the same address: going back lands on the real entry, nothing changes on screen, and
 * the shell asks. The extra entry is taken out again once the work is saved.
 */

interface LeaveGuard {
  setUnsaved: (unsaved: boolean) => void;
  /** Runs `leave` now, or once the person confirms when there is unsaved work. */
  ask: (leave: () => void) => void;
}

export const LeaveGuardContext = createContext<LeaveGuard | null>(null);

/** While `unsaved` is true, leaving through the shell or the back button asks first. */
export function useUnsavedGuard(unsaved: boolean) {
  const guard = use(LeaveGuardContext);
  const setUnsaved = guard?.setUnsaved;
  useEffect(() => {
    if (!setUnsaved) return;
    setUnsaved(unsaved);
    return () => setUnsaved(false);
  }, [setUnsaved, unsaved]);
}

/** Sign-out and the like: asks first when the page has unsaved work. */
export function useAskBeforeLeaving() {
  const guard = use(LeaveGuardContext);
  return guard ? guard.ask : (leave: () => void) => leave();
}

const MARK = 'unsavedWorkGuard';
const onGuardEntry = () =>
  (window.history.state as Record<string, unknown> | null)?.[MARK] === true;
const pushGuardEntry = () =>
  // The router's own state (key, index) is copied, so to the router it is the same entry.
  window.history.pushState({ ...window.history.state, [MARK]: true }, '', window.location.href);

/** The shell's side: the state, the pending departure, and the back-button hold. */
export function useLeaveGuard() {
  const [unsaved, setUnsaved] = useState(false);
  const [pending, setPending] = useState<(() => void) | null>(null);
  const unsavedRef = useRef(false);
  const leavingBack = useRef(false);

  useEffect(() => {
    unsavedRef.current = unsaved;
    if (!unsaved) return;
    if (!onGuardEntry()) pushGuardEntry();

    function onPop() {
      if (leavingBack.current) {
        leavingBack.current = false;
        return;
      }
      // Forward onto the extra entry again: nothing to ask.
      if (onGuardEntry()) return;
      pushGuardEntry();
      setPending(() => () => {
        leavingBack.current = true;
        // Past the extra entry and the page itself, to where back was meant to go.
        window.history.go(-2);
      });
    }

    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      // Saved after all: take the extra entry out, unless this was only a re-run of the effect
      // (React's development double run) or the page was left.
      setTimeout(() => {
        if (!unsavedRef.current && !leavingBack.current && onGuardEntry()) window.history.back();
      });
    };
  }, [unsaved]);

  const ask = useCallback((leave: () => void) => {
    if (unsavedRef.current) setPending(() => leave);
    else leave();
  }, []);

  const value = useMemo(() => ({ setUnsaved, ask }), [ask]);

  return {
    value,
    ask,
    unsaved,
    /** The departure waiting for an answer, if any. */
    pending: unsaved ? pending : null,
    stay: () => setPending(null),
    leave: () => {
      const go = pending;
      setPending(null);
      go?.();
    },
  };
}
