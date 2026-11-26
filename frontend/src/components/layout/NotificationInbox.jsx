import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, X } from 'lucide-react';
import NotificationBellIcon from '../NotificationBellIcon';
import { listMyNotifications } from '../../api/notificationApi';
import './NotificationInbox.css';

const previewLimit = 3;
const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'Africa/Cairo' });
const unreadLabel = (count) => `${count} unread notification${count === 1 ? '' : 's'}`;

function Notice({ item }) {
  const date = Date.parse(item.createdAt);
  return (
    <li className="notification-inbox-notice">
      <span className="notification-inbox-dot" aria-hidden="true" />
      <div>
        {Number.isFinite(date) && <time className="notification-inbox-date" dateTime={item.createdAt}>{dateFormat.format(date)}</time>}
        <details className="notification-inbox-details">
          <summary className="notification-inbox-title">
            <span>{item.title}</span><ChevronDown size={16} aria-hidden="true" />
          </summary>
          {item.message && <p className="notification-inbox-message">{item.message}</p>}
        </details>
      </div>
    </li>
  );
}
export default function NotificationInbox({ unread, ringing, open, onOpen, onClose, historyPath }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const anchor = useRef(null);
  const closeButton = useRef(null);

  useEffect(() => {
    if (!open) return;
    let sequence = 0;
    const fetchUnread = () => {
      const request = ++sequence;
      listMyNotifications({ unreadOnly: true, limit: previewLimit })
        .then((result) => {
          if (request !== sequence) return;
          setData(result);
          setError('');
        })
        .catch(() => { if (request === sequence) setError('Could not load notifications.'); });
    };
    fetchUnread();
    window.addEventListener('notifications:read', fetchUnread);
    return () => {
      sequence++;
      window.removeEventListener('notifications:read', fetchUnread);
    };
  }, [open, unread, refresh]);

  useLayoutEffect(() => {
    if (!open) return;
    closeButton.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (event) => { if (!anchor.current?.contains(event.target)) onClose(false); };
    const escape = (event) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open, onClose]);

  const count = data?.unreadCount ?? unread;
  const items = data?.notifications ?? [];
  const preview = items.slice(0, previewLimit);
  const status = error ? <p role="alert">{error} <button type="button" className="notification-inbox-link"
    onClick={() => setRefresh((value) => value + 1)}>Try again</button></p>
    : !data ? <p role="status">Loading notifications…</p>
    : !items.length ? <p>No unread updates.</p> : null;

  return (
    <div className="notification-inbox-anchor" ref={anchor}>
      <button className="notification-inbox-bell" type="button" aria-label={unread > 0 ? `Notifications, ${unreadLabel(unread)}` : 'Notifications'}
        aria-expanded={open} aria-controls={open ? 'notification-inbox-preview' : undefined}
        onClick={(event) => open ? onClose() : onOpen(event.currentTarget)}>
        <NotificationBellIcon ringing={ringing} />
        {unread > 0 && <span className="notification-inbox-badge" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <section className="notification-inbox-panel" id="notification-inbox-preview" aria-labelledby="notification-inbox-preview-title">
          <header className="notification-inbox-head">
            <div><h2 id="notification-inbox-preview-title">Notifications</h2>{count > 0 && <p>{unreadLabel(count)}</p>}</div>
            <button ref={closeButton} className="notification-inbox-close" type="button" aria-label="Close notification preview" onClick={() => onClose()}>
              <X size={19} aria-hidden="true" />
            </button>
          </header>
          <div className="notification-inbox-scroll" tabIndex={preview.length ? 0 : undefined} role="region" aria-label="Recent unread notifications">
            {status}
            {preview.length > 0 && <ul>{preview.map((item) => <Notice key={item.id} item={item} />)}</ul>}
          </div>
          <footer className="notification-inbox-footer">
            {data && count > preview.length && <span>+{count - preview.length} more unread</span>}
            <Link className="notification-inbox-link" to={historyPath} onClick={() => onClose(false)}>View all notifications</Link>
          </footer>
        </section>
      )}
    </div>
  );
}
