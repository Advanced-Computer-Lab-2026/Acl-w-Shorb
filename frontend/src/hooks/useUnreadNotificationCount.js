import { useEffect, useState } from 'react';
import { getUnreadNotificationCount } from '../api/notificationApi';

export default function useUnreadNotificationCount(userId) {
  const [count, setCount] = useState(null);
  useEffect(() => {
    if (!userId) return;
    let active = true;
    let latest = 0;
    const refresh = async () => {
      if (document.visibilityState === 'hidden') return;
      const request = ++latest;
      try {
        const value = await getUnreadNotificationCount();
        if (active && request === latest) setCount({ userId, value });
      } catch { /* Polling must not interrupt the current task. */ }
    };
    void refresh();
    const timer = setInterval(refresh, 60000);
    window.addEventListener('focus', refresh);
    window.addEventListener('notifications:read', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('notifications:read', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [userId]);
  return count?.userId === userId ? count.value : null;
}
