import { useEffect, useState } from 'react';
import { listMyNotifications } from '../api/notificationApi';
import { createNotificationArrivalTracker, isNotificationSoundEnabled, playNotificationSound, prepareNotificationAudio } from '../utils/notificationSound';

export default function useUnreadNotificationCount(userId) {
  const [count, setCount] = useState(null);
  useEffect(() => {
    if (!userId) return;
    let active = true;
    let latest = 0;
    const arrived = createNotificationArrivalTracker();
    const unlockSound = () => { if (isNotificationSoundEnabled(userId)) void prepareNotificationAudio(); };
    const refresh = async () => {
      if (document.visibilityState === 'hidden' && !isNotificationSoundEnabled(userId)) return;
      const request = ++latest;
      try {
        const summary = await listMyNotifications({ limit: 1, unreadOnly: true });
        if (active && request === latest) {
          setCount({ userId, value: summary.unreadCount });
          if (arrived(summary.notifications[0])) playNotificationSound(userId, summary.notifications[0].id);
        }
      } catch { /* Polling must not interrupt the current task. */ }
    };
    void refresh();
    const timer = setInterval(refresh, 60000);
    window.addEventListener('focus', refresh);
    window.addEventListener('notifications:read', refresh);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pointerdown', unlockSound);
    window.addEventListener('keydown', unlockSound);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('notifications:read', refresh);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('pointerdown', unlockSound);
      window.removeEventListener('keydown', unlockSound);
    };
  }, [userId]);
  return count?.userId === userId ? count.value : null;
}
