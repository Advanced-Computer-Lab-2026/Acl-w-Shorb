import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { X } from 'lucide-react';
import { Link } from 'react-router-dom';
import useAuth from '../context/useAuth';
import { areNotificationPopupsEnabled, subscribeNotificationPopups } from '../utils/notificationPopups';
import NotificationNotice from './layout/NotificationNotice';

const visibleFor = 5000;
const fadeFor = 300;

function Popup({ notification, inbox, inboxOpen, onDismiss }) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [fading, setFading] = useState(false);
  const paused = !inboxOpen && (hovered || focused);

  useEffect(() => {
    if (paused) return;
    const timer = fading ? setTimeout(onDismiss, fadeFor) : setTimeout(() => setFading(true), visibleFor);
    return () => clearTimeout(timer);
  }, [fading, onDismiss, paused]);

  if (inboxOpen) return null;
  return (
    <section className="notification-inbox-panel notification-arrival-popup"
      data-fading={fading || undefined}
      aria-label="New notification"
      onMouseEnter={() => { setHovered(true); setFading(false); }} onMouseLeave={() => setHovered(false)}
      onFocus={() => { setFocused(true); setFading(false); }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
      onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); onDismiss(); } }}>
      <header className="notification-inbox-head">
        <h2>Notifications</h2>
        <button className="notification-inbox-close" type="button" aria-label="Dismiss notification popup" onClick={onDismiss}>
          <X size={19} aria-hidden="true" />
        </button>
      </header>
      <div className="notification-inbox-scroll">
        <ul><NotificationNotice item={notification} expanded /></ul>
      </div>
      <footer className="notification-inbox-footer">
        <Link className="notification-inbox-link" to={inbox} onClick={onDismiss}>View all notifications</Link>
      </footer>
    </section>
  );
}

function PopupQueue({ user, inbox, inboxOpen }) {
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
      inbox={inbox} inboxOpen={inboxOpen} />}
  </div>;
}

export default function NotificationPopups({ inbox, inboxOpen }) {
  const { user } = useAuth();
  return user ? <PopupQueue key={user._id} user={user} inbox={inbox} inboxOpen={inboxOpen} /> : null;
}
