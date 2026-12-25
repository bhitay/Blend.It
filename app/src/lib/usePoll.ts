// Repeating checks ("did the other side answer yet?") without piling up.
//
// - Never two at once: if a check is still waiting (slow network), the next tick is skipped
//   instead of starting another request on top of it.
// - Nothing while the app is in the background.
// - The latest `fn` is used, but the timer itself only restarts when `ms` or `enabled` change,
//   so a parent re-rendering can't reset or multiply it.

import { useEffect, useRef } from 'react';

export function usePoll(fn: () => unknown, ms: number, enabled = true): void {
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => {
    if (!enabled) return;
    let busy = false;
    const timer = setInterval(async () => {
      if (busy) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      busy = true;
      try {
        await latest.current();
      } catch {
        // A failed check just waits for the next tick.
      } finally {
        busy = false;
      }
    }, ms);
    return () => clearInterval(timer);
  }, [ms, enabled]);
}
