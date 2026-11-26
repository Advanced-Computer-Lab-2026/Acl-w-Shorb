import { useEffect, useState, useSyncExternalStore } from 'react';
import { ArrowLeft, ArrowRight, Bell, Check, CheckCheck, CircleAlert, Loader2, Mail, RefreshCw, Search, Settings, Volume2, VolumeX, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { listMyNotifications, markAllNotificationsRead, markNotificationRead, markNotificationUnread, getUnreadNotificationCount } from '../api/notificationApi';
import useAuth from '../context/useAuth';
import { homeFor } from '../constants/roles';
import errorMessage from '../utils/errorMessage';
import { isNotificationSoundEnabled, setNotificationSoundEnabled, subscribeNotificationSound, prepareNotificationAudio, playNotificationSound } from '../utils/notificationSound';
import { areNotificationPopupsEnabled, setNotificationPopupsEnabled, subscribeNotificationPopups } from '../utils/notificationPopups';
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

function NotificationItem({ notification, onRead, onUnread, busy }) {
  const unread = !notification.isRead;
  const link = typeof notification.link === 'string' && /^\/(?![\\/])/.test(notification.link) ? notification.link : '';
  const date = new Date(notification.createdAt);
  const MarkIcon = unread ? Check : Mail;
  return <article className={`notification-chronology-item${unread ? ' is-unread' : ''}`}>
    <time dateTime={notification.createdAt}>{Number.isFinite(date.getTime()) ? clock.format(date) : '—'}</time>
    <span className="notification-chronology-dot" aria-hidden="true" />
    <div className="notification-chronology-body">
      <h3>{notification.title}{unread && <span className="sr-only"> (Unread)</span>}</h3>
      {notification.message && <p>{notification.message}</p>}
      {(link || notification.actionRequired) && <div className="notification-chronology-meta">
        {link && <Link className="notification-page-link" to={link}
          onClick={() => { if (unread && !busy) void onRead(notification.id); }}>
          {notification.actionLabel || 'View details'} <ArrowRight size={14} aria-hidden="true" />
        </Link>}
        {notification.actionRequired && <span className="notification-chronology-required"><CircleAlert size={13} aria-hidden="true" /> Action required</span>}
      </div>}
    </div>
    <button type="button" onClick={() => unread ? onRead(notification.id) : onUnread(notification.id)} disabled={busy}
      aria-label={`Mark as ${unread ? 'read' : 'unread'}: ${notification.title}`}
      title={unread ? 'Mark as read' : 'Mark as unread'} className="notification-page-icon">
      <MarkIcon size={18} aria-hidden="true" />
    </button>
  </article>;
}
export default function NotificationsPage() {
  const { user } = useAuth();
  const soundEnabled = useSyncExternalStore(subscribeNotificationSound, () => isNotificationSoundEnabled(user?._id), () => false);
  const popupsEnabled = useSyncExternalStore(subscribeNotificationPopups, () => areNotificationPopupsEnabled(user?._id), () => false);
  const [soundError, setSoundError] = useState('');
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeFilter, setActiveFilter] = useState('all');
  const [search, setSearch] = useState('');
  const unreadOnly = activeFilter === 'unread';
  const actionRequiredOnly = activeFilter === 'action';
  const [unreadCount, setUnreadCount] = useState(0);
  const [cursor, setCursor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);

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
  const filter = (value) => {
    if (value === activeFilter) return;
    setError(''); setNotifications([]); setCursor(null); setLoading(true); setActiveFilter(value);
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
  const handleReadState = async (id, read) => {
    setBusy(true); setError('');
    try {
      const updated = await (read ? markNotificationRead(id) : markNotificationUnread(id));
      setNotifications((items) => items.map((item) => item.id === id ? { ...item, ...updated } : item)
        .filter((item) => (!unreadOnly || !item.isRead) && (!actionRequiredOnly || item.actionRequired)));
      setUnreadCount((value) => Math.max(0, value + (read ? -1 : 1)));
      void getUnreadNotificationCount().then(setUnreadCount).catch(() => {});
    } catch (err) { setError(errorMessage(err, 'Could not update the notification.')); }
    finally { setBusy(false); }
  };
  const handleMarkRead = (id) => handleReadState(id, true);
  const handleMarkUnread = (id) => handleReadState(id, false);
  const handleMarkAllRead = async () => {
    setBusy(true); setError('');
    try { await markAllNotificationsRead(); reload(); }
    catch (err) { setError(errorMessage(err, 'Could not mark notifications as read.')); }
    finally { setBusy(false); }
  };
  const toggleSound = async () => {
    setSoundError('');
    setNotificationSoundEnabled(user._id, !soundEnabled);
    if (!soundEnabled) {
      const ready = await prepareNotificationAudio();
      if (ready && isNotificationSoundEnabled(user._id)) playNotificationSound(user._id);
      else if (isNotificationSoundEnabled(user._id)) setSoundError('Sound could not play. Check your browser or tab audio settings, then try again.');
    }
  };

  const groups = groupByDate(notifications);
  return <article className="record-view notification-page">
    <Link className="notification-page-link notification-page-back" to={homeFor(user)}><ArrowLeft size={16} aria-hidden="true" /> Back to home</Link>
    <header className="notification-page-header">
      <div>
        <h1 className="record-title">Notifications</h1>
        <p className="record-muted">Updates and requests relevant to you.</p>
      </div>
      <button type="button" className="notification-page-primary" onClick={handleMarkAllRead} disabled={busy || loading || unreadCount === 0}>
        <CheckCheck size={16} aria-hidden="true" /> Mark all read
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
      <div className="notification-page-controls">
        <details className="notification-page-prefs" onKeyDown={(event) => {
          if (event.key === 'Escape' && event.currentTarget.open) {
            event.preventDefault();
            event.currentTarget.open = false;
            event.currentTarget.querySelector('summary').focus();
          }
        }}>
          <summary className="notification-page-outline"><Settings size={16} aria-hidden="true" /> Preferences</summary>
          <div>
            <h2>Notification preferences</h2>
            <button type="button" onClick={() => setNotificationPopupsEnabled(user._id, !popupsEnabled)}
              aria-pressed={popupsEnabled} aria-label="Notification popups">
              <Bell size={16} aria-hidden="true" /> Popups <strong>{popupsEnabled ? 'On' : 'Off'}</strong>
            </button>
            <button type="button" onClick={toggleSound} aria-pressed={soundEnabled} aria-label="Notification sound">
              {soundEnabled ? <Volume2 size={16} aria-hidden="true" /> : <VolumeX size={16} aria-hidden="true" />}
              Sound <strong>{soundEnabled ? 'On' : 'Off'}</strong>
            </button>
          </div>
        </details>
        <button type="button" className="notification-page-icon" onClick={reload} disabled={busy || loading}
          aria-label="Refresh notifications" title="Refresh notifications"><RefreshCw size={18} aria-hidden="true" /></button>
      </div>
    </div>
    {soundError && <p role="status" className="record-error">{soundError}</p>}

    <div className="notification-page-tabs">
      <div role="group" aria-label="Filter notifications">
        {[['all', 'All'], ['unread', 'Unread'], ['action', 'Action required']].map(([value, label]) => (
          <button key={value} type="button" aria-pressed={activeFilter === value} disabled={busy}
            onClick={() => filter(value)}>{label}</button>
        ))}
      </div>
      {unreadCount > 0 && <p>{unreadCount} unread</p>}
    </div>

    {error && <p role="alert" className="record-error">{error} <button type="button" onClick={reload}
      disabled={busy || loading} className="notification-page-link">Retry</button></p>}
    {loading && <p role="status" className="notification-page-loading"><Loader2 size={16} className="animate-spin" aria-hidden="true" /> Loading notifications…</p>}
    {!loading && !error && !notifications.length && <div className="notification-page-empty">
      <h2 className="record-heading">{search.trim() ? 'No matching notifications' : actionRequiredOnly ? 'No actions required' : unreadOnly ? 'No unread notifications' : 'No notifications yet'}</h2>
    </div>}
    {groups.length > 0 && <div className="notification-chronology">
      {groups.map(({ key, title, items }) => <section key={key} aria-label={title}>
        <h2 className="record-heading">{title}</h2>
        {items.map((notification) => <NotificationItem key={notification.id} notification={notification}
          onRead={handleMarkRead} onUnread={handleMarkUnread} busy={busy || loading} />)}
      </section>)}
    </div>}
    {groups.length > 0 && !loading && <footer className="notification-page-footer">
      <p>Showing {notifications.length} notification{notifications.length === 1 ? '' : 's'}</p>
      {cursor ? <button type="button" onClick={loadMore} disabled={busy} className="notification-page-outline">
        {busy ? 'Working…' : 'Load older notifications'}
      </button> : <span>End of notifications</span>}
    </footer>}
  </article>;
}
