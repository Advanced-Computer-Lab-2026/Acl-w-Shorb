import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CircleAlert, Ellipsis, Loader2, Search, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { listMyNotifications, markAllNotificationsRead, markNotificationRead, markNotificationUnread, getUnreadNotificationCount } from '../api/notificationApi';
import useAuth from '../context/useAuth';
import { homeFor } from '../constants/roles';
import { useCameFrom } from '../hooks/useBackLink';
import errorMessage from '../utils/errorMessage';
import './RecordView.css';
import './NotificationsPage.css';

const cairo = 'Africa/Cairo';
const dayKey = new Intl.DateTimeFormat('sv-SE', { timeZone: cairo, dateStyle: 'short' });
const dateHeading = new Intl.DateTimeFormat('en-GB', { timeZone: cairo, dateStyle: 'long' });
const clock = new Intl.DateTimeFormat('en-GB', { timeZone: cairo, timeStyle: 'short' });

function groupByDate(notifications) {
  const today = dayKey.format(Date.now());
  const yesterday = new Date(Date.parse(today) - 86_400_000).toISOString().slice(0, 10);
  const groups = new Map();
  // The API returns newest first and applies that same ordering across cursors.
  for (const notification of notifications) {
    const date = new Date(notification.createdAt);
    const key = Number.isFinite(date.getTime()) ? dayKey.format(date) : '';
    if (!groups.has(key)) {
      const title = key === today ? 'Today' : key === yesterday ? 'Yesterday' : key ? dateHeading.format(date) : 'Date unavailable';
      groups.set(key, { key, title, items: [] });
    }
    groups.get(key).items.push(notification);
  }
  return [...groups.values()];
}

function NotificationItem({ notification, onRead, onChangeRead, busy }) {
  const unread = !notification.isRead;
  const link = typeof notification.link === 'string' && /^\/(?![\\/])/.test(notification.link) ? notification.link : '';
  const date = new Date(notification.createdAt);
  const [actionsOpen, setActionsOpen] = useState(false);
  const actionsRef = useRef(null);
  const triggerRef = useRef(null);
  const actionRef = useRef(null);

  useEffect(() => {
    if (!actionsOpen) return;
    actionRef.current.focus();
    const dismissOutside = (event) => {
      if (!actionsRef.current?.contains(event.target)) setActionsOpen(false);
    };
    document.addEventListener('pointerdown', dismissOutside);
    return () => document.removeEventListener('pointerdown', dismissOutside);
  }, [actionsOpen]);

  const cameFrom = useCameFrom('Back to notifications');
  const closeActions = () => {
    setActionsOpen(false);
    triggerRef.current.focus();
  };

  return <article className={`notification-chronology-item${unread ? ' is-unread' : ''}`}>
    <time dateTime={notification.createdAt}>{Number.isFinite(date.getTime()) ? clock.format(date) : '—'}</time>
    <div className="notification-chronology-body">
      <h3>{notification.title}{unread && <span className="sr-only"> (Unread)</span>}</h3>
      {notification.message && <p>{notification.message}</p>}
      {(link || notification.actionRequired) && <div className="notification-chronology-meta">
        {link && <Link className="notification-page-link" to={link} state={cameFrom}
          onClick={() => { if (unread && !busy) void onRead(notification.id); }}>
          {notification.actionLabel || 'View details'} <ArrowRight size={14} aria-hidden="true" />
        </Link>}
        {notification.actionRequired && <span className="notification-chronology-required"><CircleAlert size={13} aria-hidden="true" /> Action required</span>}
      </div>}
    </div>
    {unread && <span className="notification-chronology-dot" aria-hidden="true" />}
    <div className="notification-chronology-actions" ref={actionsRef}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setActionsOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && actionsOpen) {
          event.preventDefault();
          closeActions();
        }
      }}>
      <button type="button" className="notification-page-icon" ref={triggerRef}
        aria-label={`Actions for ${notification.title}`} aria-expanded={actionsOpen} aria-disabled={busy}
        onClick={() => { if (!busy) setActionsOpen(!actionsOpen); }}>
        <Ellipsis size={18} aria-hidden="true" />
      </button>
      {actionsOpen && <div className="notification-chronology-popover">
        <button type="button" ref={actionRef} disabled={busy} onClick={() => {
          closeActions();
          void onChangeRead(notification.id, unread, triggerRef.current);
        }}>
          {unread ? 'Mark as read' : 'Mark as unread'}
        </button>
      </div>}
    </div>
  </article>;
}
export default function NotificationsPage() {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [actionRequiredOnly, setActionRequiredOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [unreadCount, setUnreadCount] = useState(0);
  const [cursor, setCursor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const unreadFilterRef = useRef(null);
  const pendingFocus = useRef(null);

  useEffect(() => {
    if (busy || !pendingFocus.current) return;
    const trigger = pendingFocus.current;
    pendingFocus.current = null;
    if (!trigger.isConnected && document.activeElement === document.body) unreadFilterRef.current?.focus();
  }, [busy]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => listMyNotifications({ unreadOnly, actionRequiredOnly, search }).then((data) => {
      if (!active) return;
      setNotifications(data.notifications); setCursor(data.nextCursor); setUnreadCount(data.unreadCount);
    }).catch((err) => { if (active) setError(errorMessage(err, 'Could not load notifications.')); })
      .finally(() => { if (active) setLoading(false); }), search ? 300 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [unreadOnly, actionRequiredOnly, search, refresh]);

  // Refresh action status and destinations, preserving pagination, read receipts and the user's place.
  const visibleIds = notifications.map((notification) => notification.id).join(',');
  useEffect(() => {
    if (!visibleIds || busy || loading) return;
    let active = true;
    let fetching = false;
    const updateActions = async () => {
      if (fetching || document.visibilityState === 'hidden') return;
      fetching = true;
      try {
        const remaining = new Set(visibleIds.split(','));
        const flags = new Map();
        let cursor;
        do {
          const data = await listMyNotifications({ limit: 100, cursor });
          if (!active) return;
          data.notifications.forEach((notification) => {
            if (remaining.delete(notification.id)) flags.set(notification.id, {
              actionRequired: notification.actionRequired, link: notification.link, actionLabel: notification.actionLabel,
            });
          });
          cursor = data.nextCursor;
        } while (cursor && remaining.size);
        if (active) setNotifications((items) => items.map((item) => flags.has(item.id) ? { ...item, ...flags.get(item.id) } : item)
          .filter((item) => !actionRequiredOnly || item.actionRequired));
      } catch { /* Keep the current inbox when background refresh is temporarily unavailable. */ }
      finally { fetching = false; }
    };
    const timer = setInterval(updateActions, 60000);
    window.addEventListener('focus', updateActions);
    document.addEventListener('visibilitychange', updateActions);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('focus', updateActions);
      document.removeEventListener('visibilitychange', updateActions);
    };
  }, [visibleIds, busy, loading, actionRequiredOnly]);

  const reload = () => { setError(''); setLoading(true); setRefresh((value) => value + 1); };
  const changeFilter = (setter, checked) => {
    setError(''); setNotifications([]); setCursor(null); setLoading(true); setter(checked);
  };
  const changeSearch = (value) => {
    setError(''); setNotifications([]); setCursor(null); setLoading(true); setSearch(value);
  };
  const loadMore = async () => {
    setBusy(true); setError('');
    try {
      const data = await listMyNotifications({ unreadOnly, actionRequiredOnly, search, cursor });
      setNotifications((items) => [...items, ...data.notifications.filter((n) => !items.some((item) => item.id === n.id))]);
      setCursor(data.nextCursor); setUnreadCount(data.unreadCount);
    } catch (err) { setError(errorMessage(err, 'Could not load older notifications.')); }
    finally { setBusy(false); }
  };
  const handleReadState = async (id, read, trigger) => {
    setBusy(true); setError('');
    try {
      const updated = await (read ? markNotificationRead(id) : markNotificationUnread(id));
      if (trigger && document.activeElement === trigger) pendingFocus.current = trigger;
      setNotifications((items) => items.map((item) => item.id === id ? { ...item, ...updated } : item)
        .filter((item) => (!unreadOnly || !item.isRead) && (!actionRequiredOnly || item.actionRequired)));
      setUnreadCount((value) => Math.max(0, value + (read ? -1 : 1)));
      void getUnreadNotificationCount().then(setUnreadCount).catch(() => {});
    } catch (err) { setError(errorMessage(err, 'Could not update the notification.')); }
    finally { setBusy(false); }
  };
  const handleMarkRead = (id) => handleReadState(id, true);
  const handleMarkAllRead = async () => {
    setBusy(true); setError('');
    try { await markAllNotificationsRead(); reload(); }
    catch (err) { setError(errorMessage(err, 'Could not mark notifications as read.')); }
    finally { setBusy(false); }
  };
  const groups = groupByDate(notifications);
  return <article className="record-view notification-page">
    <Link className="notification-page-link notification-page-back" to={homeFor(user)}><ArrowLeft size={16} aria-hidden="true" /> Back to home</Link>
    <header className="notification-page-header">
      <div>
        <h1 className="record-title">Notifications</h1>
      </div>
      <button type="button" className="notification-page-link notification-page-mark-all" onClick={handleMarkAllRead} disabled={busy || loading || unreadCount === 0}>
        Mark all as read
      </button>
    </header>

    <div className="notification-page-toolbar">
      <div className="notification-page-search">
        <Search size={18} aria-hidden="true" />
        <label className="sr-only" htmlFor="notification-search">Search notifications</label>
        <input id="notification-search" type="search" value={search} maxLength={200} disabled={busy}
          onChange={(event) => changeSearch(event.target.value)} placeholder="Search notifications" />
        {search && <button type="button" className="notification-page-icon" onClick={() => changeSearch('')}
          disabled={busy} aria-label="Clear search"><X size={17} aria-hidden="true" /></button>}
      </div>
    </div>

    <div className="notification-page-tabs">
      <div role="group" aria-label="Filter notifications">
        <label><input type="checkbox" ref={unreadFilterRef} checked={unreadOnly} disabled={busy}
          onChange={(event) => changeFilter(setUnreadOnly, event.target.checked)} /> Unread</label>
        <label><input type="checkbox" checked={actionRequiredOnly} disabled={busy}
          onChange={(event) => changeFilter(setActionRequiredOnly, event.target.checked)} /> Action required</label>
      </div>
      {unreadCount > 0 && <p>{unreadCount} unread</p>}
    </div>

    {error && <p role="alert" className="record-error">{error} <button type="button" onClick={reload}
      disabled={busy || loading} className="notification-page-link">Retry</button></p>}
    {loading && <p role="status" className="notification-page-loading"><Loader2 size={16} className="animate-spin" aria-hidden="true" /> Loading notifications…</p>}
    {!loading && !error && !notifications.length && !cursor && <div className="notification-page-empty">
      <h2 className="record-heading">{search.trim() ? 'No matching notifications' : unreadOnly && actionRequiredOnly ? 'No unread notifications requiring action' : actionRequiredOnly ? 'No actions required' : unreadOnly ? 'No unread notifications' : 'No notifications yet'}</h2>
    </div>}
    {groups.length > 0 && <div className="notification-chronology">
      {groups.map(({ key, title, items }) => <section key={key} aria-label={title}>
        <h2 className="record-heading">{title}</h2>
        {items.map((notification) => <NotificationItem key={notification.id} notification={notification}
          onRead={handleMarkRead} onChangeRead={handleReadState} busy={busy || loading} />)}
      </section>)}
    </div>}
    {(groups.length > 0 || cursor) && !loading && <footer className="notification-page-footer">
      {cursor ? <button type="button" onClick={loadMore} disabled={busy} className="notification-page-outline">
        {busy ? 'Working…' : 'Load older notifications'}
      </button> : <span>End of notifications</span>}
    </footer>}
  </article>;
}
