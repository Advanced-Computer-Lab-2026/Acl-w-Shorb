const key = (userId) => `usms:notification-popups:${userId}`;
const fallback = new Map();

export function areNotificationPopupsEnabled(userId) {
  if (!userId) return false;
  try { return (window.localStorage.getItem(key(userId)) ?? fallback.get(userId)) !== 'false'; }
  catch { return fallback.get(userId) !== 'false'; }
}

export function setNotificationPopupsEnabled(userId, enabled) {
  if (!userId) return;
  fallback.set(userId, String(Boolean(enabled)));
  try { window.localStorage.setItem(key(userId), String(Boolean(enabled))); } catch { /* Session-only preference. */ }
  window.dispatchEvent(new Event('notifications:popup-preference'));
}

export function subscribeNotificationPopups(listener) {
  window.addEventListener('notifications:popup-preference', listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener('notifications:popup-preference', listener);
    window.removeEventListener('storage', listener);
  };
}

export function notificationPosition(notification) {
  return notification ? { time: Date.parse(notification.createdAt), id: String(notification.id) } : null;
}

const newer = (position, boundary) => position && Number.isFinite(position.time)
  && (!boundary || position.time > boundary.time || (position.time === boundary.time && position.id > boundary.id));

// Traverse every new page before advancing the watermark. Initial history stays silent.
export async function collectNotificationArrivals(list, boundary, initialized) {
  let page = await list({ limit: 100 });
  const newest = notificationPosition(page.notifications[0]);
  const unreadCount = page.unreadCount;
  const arrivals = [];
  if (initialized) {
    while (true) {
      const fresh = page.notifications.filter((note) => newer(notificationPosition(note), boundary));
      arrivals.push(...fresh.filter((note) => !note.isRead));
      if (fresh.length < page.notifications.length || !page.nextCursor) break;
      page = await list({ limit: 100, cursor: page.nextCursor });
    }
  }
  return { unreadCount, boundary: newer(newest, boundary) ? newest : boundary, arrivals: arrivals.reverse() };
}

