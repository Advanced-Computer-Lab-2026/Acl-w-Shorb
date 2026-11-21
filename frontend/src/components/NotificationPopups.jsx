import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { Bell, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import useAuth from '../context/useAuth';
import { areNotificationPopupsEnabled, subscribeNotificationPopups } from '../utils/notificationPopups';

function Popup({ notification, inbox, onDismiss }) {
  const [top, setTop] = useState(72);

  useEffect(() => {
    let frame;
    const place = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        setTop((document.querySelector('header')?.getBoundingClientRect().bottom ?? 64) + 8);
      });
    };
    const observer = new ResizeObserver(place);
    const header = document.querySelector('header');
    if (header) observer.observe(header);
    window.addEventListener('resize', place);
    place();
    return () => {
      cancelAnimationFrame(frame); observer.disconnect();
      window.removeEventListener('resize', place);
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(onDismiss, 3000);
    return () => clearTimeout(timer);
  }, [onDismiss]);

  return <div style={{ top }}
    className="fixed right-6 z-30 flex w-80 max-w-[calc(100vw-3rem)] items-start gap-2 rounded-xl bg-white p-4 shadow-lg"
    onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); onDismiss(); } }}>
    <Bell aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" />
    <Link to={inbox} onClick={onDismiss} className="min-w-0 flex-1 rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600">
      <span className="line-clamp-2 break-words text-sm font-semibold text-gray-900">{notification.title}</span>
      <span className="mt-1 line-clamp-2 break-words text-sm text-gray-600">{notification.message}</span>
      <span className="mt-2 block text-xs font-semibold text-indigo-700">Open notification inbox</span>
    </Link>
    <button type="button" onClick={onDismiss} aria-label="Dismiss notification popup"
      className="shrink-0 rounded-lg p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600">
      <X aria-hidden="true" className="h-4 w-4" />
    </button>
  </div>;
}

function PopupQueue({ user }) {
  const enabled = useSyncExternalStore(subscribeNotificationPopups, () => areNotificationPopupsEnabled(user._id), () => false);
  const [queue, setQueue] = useState([]);
  const dismiss = useCallback(() => setQueue((items) => items.slice(1)), []);
  useEffect(() => {
    const receive = ({ detail }) => {
      if (detail.userId !== user._id || !areNotificationPopupsEnabled(user._id)) return;
      setQueue((items) => [...items, ...detail.notifications.filter((note) => !items.some((item) => item.id === note.id))]);
    };
    const unsubscribe = subscribeNotificationPopups(() => {
      if (!areNotificationPopupsEnabled(user._id)) setQueue([]);
    });
    window.addEventListener('notifications:arrived', receive);
    return () => { unsubscribe(); window.removeEventListener('notifications:arrived', receive); };
  }, [user._id]);

  return <div role="status" aria-live="polite" aria-atomic="true">
    {enabled && queue[0] && <Popup key={queue[0].id} notification={queue[0]} onDismiss={dismiss}
      inbox={user.role === 'student' ? '/student/notifications' : '/notifications'} />}
  </div>;
}

export default function NotificationPopups() {
  const { user } = useAuth();
  return user ? <PopupQueue key={user._id} user={user} /> : null;
}
