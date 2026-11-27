// Keeps a list up to date without a Refresh button: calls `refresh` when a notification arrives (the bell polls every
// 15 s and fires `notifications:arrived`, e.g. R120 "a request requires action"), when the tab or window becomes
// visible again, and every `intervalMs` while the page is visible (for changes that send the viewer no
// notification, like a withdrawn request).
import { useEffect, useRef } from 'react';

export default function useAutoRefresh(refresh, { intervalMs = 60000, enabled = true } = {}) {
  const latest = useRef(refresh);
  useEffect(() => { latest.current = refresh; }, [refresh]);

  useEffect(() => {
    if (!enabled) return undefined;
    // Returning to the tab fires both focus and visibilitychange: one refresh is enough.
    let last = 0;
    const run = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 2000) return;
      last = Date.now();
      latest.current?.();
    };
    const onVisible = () => { if (document.visibilityState === 'visible') run(); };
    const timer = setInterval(run, intervalMs);
    window.addEventListener('notifications:arrived', run);
    window.addEventListener('focus', run);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener('notifications:arrived', run);
      window.removeEventListener('focus', run);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [intervalMs, enabled]);
}
