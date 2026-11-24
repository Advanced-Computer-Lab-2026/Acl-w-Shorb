import { useCallback, useEffect, useState } from 'react';
import { getDeadlineStatus } from '../utils/schedule';

const MAX_TIMEOUT = 2_147_483_647;

export default function useDeadlineStatus(deadline) {
  const [referenceTime, setReferenceTime] = useState(Date.now);
  const { isKnown, isPassed, timestamp } = getDeadlineStatus(deadline, referenceTime);

  const refreshDeadline = useCallback(() => {
    const now = Date.now();
    setReferenceTime(now);
    return now;
  }, []);

  useEffect(() => {
    if (!isKnown || isPassed) return undefined;

    const delay = Math.min(Math.max(timestamp - Date.now() + 1, 0), MAX_TIMEOUT);
    const timeout = window.setTimeout(refreshDeadline, delay);
    document.addEventListener('visibilitychange', refreshDeadline);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener('visibilitychange', refreshDeadline);
    };
  }, [isKnown, isPassed, timestamp, referenceTime, refreshDeadline]);

  return { isKnown, isPassed, refreshDeadline };
}
