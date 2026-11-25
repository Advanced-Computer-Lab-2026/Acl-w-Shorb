import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import NotificationBellIcon from '../NotificationBellIcon';
import { listMyNotifications, markNotificationRead } from '../../api/notificationApi';
import './NotificationInbox.css';

const previewLimit = 5;
const relativeTime = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto', style: 'short' });
const unreadLabel = (count) => `${count} unread notification${count === 1 ? '' : 's'}`;

function formatTime(value) {
  if (!value) return '';
  const elapsed = Math.max(0, Date.now() - Date.parse(value));
  if (!Number.isFinite(elapsed)) return '';
  if (elapsed < 60_000) return 'Just now';
  if (elapsed < 3_600_000) return relativeTime.format(-Math.floor(elapsed / 60_000), 'minute');
  if (elapsed < 86_400_000) return relativeTime.format(-Math.floor(elapsed / 3_600_000), 'hour');
  return relativeTime.format(-Math.floor(elapsed / 86_400_000), 'day');
}

function Notice({ item, onSelect, selectedTitle }) {
  const time = formatTime(item.createdAt);
  const link = typeof item.link === 'string' && /^\/(?![\\/])/.test(item.link) ? item.link : null;
  return (
    <li className="notification-inbox-notice">
      <span className="notification-inbox-dot" aria-hidden="true" />
      <div>
        <div className="notification-inbox-notice-head">
          {onSelect ? (
            <button className="notification-inbox-title" type="button" onClick={() => onSelect(item.id)}>{item.title}</button>
          ) : <h3 className="notification-inbox-title" tabIndex={selectedTitle ? -1 : undefined} ref={selectedTitle}>{item.title}</h3>}
          {time && <time dateTime={item.createdAt}>{time}</time>}
        </div>
        {item.message && <p className="notification-inbox-message">{item.message}</p>}
        {!onSelect && link && <Link className="notification-inbox-link" to={link}
          onClick={() => { void markNotificationRead(item.id).catch(() => {}); }}>
          {item.actionLabel || 'View details'}
        </Link>}
      </div>
    </li>
  );
}

export default function NotificationInbox({ unread, ringing, routeKey, open, onOpen, onClose, historyPath }) {
  const [dialogKey, setDialogKey] = useState(null);
  if (dialogKey !== null && dialogKey !== routeKey) setDialogKey(null);
  const dialogOpen = dialogKey === routeKey;
  const [selectedId, setSelectedId] = useState(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const anchor = useRef(null);
  const closeButton = useRef(null);
  const dialog = useRef(null);
  const selectedTitle = useRef(null);

  useEffect(() => {
    if (!open) return;
    let sequence = 0;
    const fetchUnread = () => {
      const request = ++sequence;
      listMyNotifications({ unreadOnly: true, limit: dialogOpen ? 25 : previewLimit })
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
  }, [open, dialogOpen, unread, refresh]);

  useLayoutEffect(() => {
    if (!open) return;
    if (dialogOpen) {
      dialog.current.showModal();
      selectedTitle.current?.focus();
    } else closeButton.current?.focus();
  }, [open, dialogOpen]);

  useEffect(() => {
    if (!open || dialogOpen) return;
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
  }, [open, dialogOpen, onClose]);

  function showInbox(id = null) {
    setSelectedId(id);
    setDialogKey(routeKey);
  }

  async function loadMore() {
    const previous = data;
    setLoadingMore(true);
    setError('');
    try {
      const result = await listMyNotifications({ unreadOnly: true, limit: 25, cursor: previous.nextCursor });
      const seen = new Set(previous.notifications.map(({ id }) => id));
      setData((current) => current === previous
        ? { ...result, notifications: [...previous.notifications, ...result.notifications.filter(({ id }) => !seen.has(id))] }
        : current);
    } catch {
      setError('Could not load more notifications.');
    } finally {
      setLoadingMore(false);
    }
  }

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
        aria-expanded={open && !dialogOpen} aria-controls={open && !dialogOpen ? 'notification-inbox-preview' : undefined}
        onClick={(event) => open ? onClose() : onOpen(event.currentTarget)}>
        <NotificationBellIcon ringing={ringing} />
        {unread > 0 && <span className="notification-inbox-badge" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && !dialogOpen && (
        <section className="notification-inbox-panel" id="notification-inbox-preview" aria-labelledby="notification-inbox-preview-title">
          <header className="notification-inbox-head">
            <div><h2 id="notification-inbox-preview-title">Notifications</h2>{count > 0 && <p>{unreadLabel(count)}</p>}</div>
            <button ref={closeButton} className="notification-inbox-close" type="button" aria-label="Close notification preview" onClick={() => onClose()}>
              <X size={19} aria-hidden="true" />
            </button>
          </header>
          <div className="notification-inbox-scroll" tabIndex={preview.length ? 0 : undefined} role="region" aria-label="Recent unread notifications">
            {status}
            {preview.length > 0 && <ul>{preview.map((item) => <Notice key={item.id} item={item} onSelect={showInbox} />)}</ul>}
          </div>
          <footer className="notification-inbox-footer">
            <span>{data && (count > preview.length ? `+${count - preview.length} more unread`
              : preview.length ? `Showing latest ${preview.length}` : '')}</span>
            <Link className="notification-inbox-link" to={historyPath} onClick={() => onClose(false)}>View all notifications</Link>
          </footer>
        </section>
      )}
      {open && dialogOpen && (
        <dialog className="notification-inbox-dialog" ref={dialog} aria-labelledby="notification-inbox-dialog-title"
          onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
          onClose={() => { setDialogKey(null); onClose(); }}>
          <div className="notification-inbox-dialog-content">
            <header className="notification-inbox-head">
              <div><h2 id="notification-inbox-dialog-title">Notifications</h2>{count > 0 && <p>{unreadLabel(count)}</p>}</div>
              <button className="notification-inbox-close" type="button" aria-label="Close inbox" onClick={() => dialog.current.close()}>
                <X size={22} aria-hidden="true" />
              </button>
            </header>
            <div className="notification-inbox-scroll" tabIndex={items.length ? 0 : undefined} role="region" aria-label="Unread notifications">
              {status}
              {items.length > 0 && <ul>{items.map((item) => <Notice key={item.id} item={item}
                selectedTitle={item.id === selectedId ? selectedTitle : undefined} />)}</ul>}
              {data?.nextCursor && <button type="button" className="notification-inbox-link" disabled={loadingMore} onClick={loadMore}>
                {loadingMore ? 'Loading…' : 'Load more unread'}
              </button>}
            </div>
            <footer className="notification-inbox-footer">
              <Link className="notification-inbox-link" to={historyPath}>Notification history and settings</Link>
            </footer>
          </div>
        </dialog>
      )}
    </div>
  );
}
