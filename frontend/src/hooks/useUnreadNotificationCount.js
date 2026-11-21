import { useEffect, useState } from 'react';
import { listMyNotifications } from '../api/notificationApi';
import { isNotificationSoundEnabled, playNotificationSound, prepareNotificationAudio } from '../utils/notificationSound';
import { collectNotificationArrivals } from '../utils/notificationPopups';

export default function useUnreadNotificationCount(userId) {
  const [count, setCount] = useState(null);
  useEffect(() => {
    if (!userId) return;
    let active = true;
    let fetching = false;
    let initialized = false;
    let boundary = null;
    const unlockSound = () => { if (isNotificationSoundEnabled(userId)) void prepareNotificationAudio(); };
    const refresh = async () => {
      if (document.visibilityState === 'hidden' && !isNotificationSoundEnabled(userId)) return;
      if (fetching) return;
      fetching = true;
      try {
        const summary = await collectNotificationArrivals(listMyNotifications, boundary, initialized);
        if (active) {
          initialized = true;
          boundary = summary.boundary;
          setCount({ userId, value: summary.unreadCount });
          if (summary.arrivals.length) {
            playNotificationSound(userId, summary.arrivals.at(-1).id);
            window.dispatchEvent(new CustomEvent('notifications:arrived', { detail: { userId, notifications: summary.arrivals } }));
          }
        }
      } catch { /* Polling must not interrupt the current task. */ }
      finally { fetching = false; }
    };
    void refresh();
    const timer = setInterval(refresh, 15000);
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
