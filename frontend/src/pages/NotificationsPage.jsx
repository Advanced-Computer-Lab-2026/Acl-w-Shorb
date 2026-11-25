import { useEffect, useState, useSyncExternalStore } from 'react';
import { Bell, CheckCheck, Loader2, Mail, MailOpen, RefreshCw, Search, Volume2, VolumeX, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { listMyNotifications, markAllNotificationsRead, markNotificationRead, markNotificationUnread, getUnreadNotificationCount } from '../api/notificationApi';
import PageShell from '../components/PageShell';
import useAuth from '../context/useAuth';
import { homeFor } from '../constants/roles';
import errorMessage from '../utils/errorMessage';
import { isNotificationSoundEnabled, setNotificationSoundEnabled, subscribeNotificationSound, prepareNotificationAudio, playNotificationSound } from '../utils/notificationSound';
import { areNotificationPopupsEnabled, setNotificationPopupsEnabled, subscribeNotificationPopups } from '../utils/notificationPopups';

function dayGroup(value) {
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return 'Earlier';
}

function NotificationItem({ notification, onRead, onUnread, busy }) {
  const unread = !notification.isRead;
  const link = typeof notification.link === 'string' && notification.link.startsWith('/') && !notification.link.startsWith('//') ? notification.link : '';
  const tone = notification.tone === 'warning' ? 'text-amber-800' : notification.tone === 'error' ? 'text-red-700' : 'text-gray-900';
  return <article className={`border-b border-gray-200 px-5 py-4 ${notification.actionRequired ? 'bg-yellow-50' : unread ? 'bg-indigo-50/60' : 'bg-white'}`}>
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0 space-y-2">
        <div className="flex items-center gap-2">
          <h3 className={`font-semibold ${tone}`}>{notification.title}</h3>
          {unread && <span className="text-xs font-semibold text-indigo-700">Unread</span>}
          {notification.actionRequired && <span className="text-xs font-semibold text-yellow-800">Action required</span>}
        </div>
        <p className="whitespace-pre-wrap break-words text-sm text-gray-600">{notification.message}</p>
        <time className="block text-xs text-gray-500" dateTime={notification.createdAt}>
          {new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(notification.createdAt))}
        </time>
        {link && <Link className="inline-block text-sm font-semibold text-indigo-700 hover:underline focus-visible:outline focus-visible:outline-2" to={link}
          onClick={() => { if (unread && !busy) void onRead(notification.id); }}>{notification.actionLabel || 'View details'}</Link>}
      </div>
      <button type="button" onClick={() => unread ? onRead(notification.id) : onUnread(notification.id)} disabled={busy}
        aria-label={`Mark as ${unread ? 'read' : 'unread'}: ${notification.title}`}
        className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-indigo-200 bg-white px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50 focus-visible:outline focus-visible:outline-2 disabled:opacity-60">
        {unread ? <MailOpen className="h-4 w-4" /> : <Mail className="h-4 w-4" />}<span className="whitespace-nowrap">Mark {unread ? 'read' : 'unread'}</span>
      </button>
    </div>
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

  return <PageShell title="Notifications" description="Updates and requests relevant to you." backTo={homeFor(user)} backLabel="Back to home"
    actions={<>
      <button type="button" onClick={() => setNotificationPopupsEnabled(user._id, !popupsEnabled)} aria-pressed={popupsEnabled}
        aria-label="Notification popups" title="Turn notification popups on or off for this account in this browser"
        className="inline-flex items-center gap-2 rounded-xl border border-gray-200 px-4 py-2 text-sm font-medium focus-visible:outline focus-visible:outline-2">
        <Bell className="h-4 w-4" />Popups {popupsEnabled ? 'on' : 'off'}
      </button>
      <button type="button" onClick={toggleSound} aria-pressed={soundEnabled} aria-label="Notification sound" title="Turn notification sound on or off for this account in this browser"
        className="inline-flex items-center gap-2 rounded-xl border border-gray-200 px-4 py-2 text-sm font-medium focus-visible:outline focus-visible:outline-2">
        {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}Sound {soundEnabled ? 'on' : 'off'}
      </button>
      <button type="button" onClick={reload} disabled={busy || loading} className="inline-flex items-center gap-2 rounded-xl border border-gray-200 px-4 py-2 text-sm font-medium disabled:opacity-60"><RefreshCw className="h-4 w-4" />Refresh</button>
      <button type="button" onClick={handleMarkAllRead} disabled={busy || loading || unreadCount === 0} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"><CheckCheck className="h-4 w-4" />Mark all read</button>
    </>}>
    {soundError && <p role="status" className="text-sm text-amber-800">{soundError}</p>}
    <div className="relative max-w-xl">
      <label htmlFor="notification-search" className="sr-only">Search notifications</label>
      <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-gray-500" />
      <input id="notification-search" type="search" value={search} maxLength={200} disabled={busy}
        onChange={(event) => changeSearch(event.target.value)} placeholder="Search notifications"
        className="w-full rounded-xl border border-gray-300 bg-white py-2.5 pl-10 pr-12 text-sm text-gray-900 placeholder:text-gray-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60 [&::-webkit-search-cancel-button]:appearance-none" />
      {search && <button type="button" onClick={() => changeSearch('')} disabled={busy} aria-label="Clear search"
        className="absolute right-1 top-1 rounded-lg p-2 text-gray-500 hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 disabled:opacity-60"><X aria-hidden="true" className="h-5 w-5" /></button>}
    </div>
    <div className="flex items-end justify-between border-b border-rule">
      {/* Underline tabs, the same as the coordinator Requests page. */}
      <div className="flex gap-8" role="group" aria-label="Filter notifications">
        {[['all', 'All'], ['unread', 'Unread'], ['action', 'Action required']].map(([value, label]) => <button key={value} type="button" aria-pressed={activeFilter === value} disabled={busy}
          onClick={() => filter(value)} className={`-mb-px border-b-2 px-1 pb-3 pt-2 text-base font-semibold transition-colors disabled:opacity-60 ${activeFilter === value ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-muted hover:border-muted hover:text-ink'}`}>{label}</button>)}
      </div>
      <p className="pb-3 text-sm text-muted">{unreadCount} unread</p>
    </div>
    {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error} <button type="button" onClick={reload} disabled={busy || loading} className="font-semibold underline">Retry</button></div>}
    {loading && <p role="status" className="flex items-center gap-2 py-6 text-sm text-gray-600"><Loader2 className="h-4 w-4 animate-spin" />Loading notifications…</p>}
    {!loading && !error && notifications.length === 0 && <div className="py-12 text-center">
      <Bell className="mx-auto h-8 w-8 text-gray-400" />
      <p className="mt-3 font-semibold text-gray-900">{search.trim() ? 'No matching notifications' : actionRequiredOnly ? 'No actions required' : unreadOnly ? 'You’re all caught up' : 'No notifications yet'}</p>
      <p className="mt-2 text-sm text-gray-600">{search.trim() ? 'Try another search or choose a different tab.' : actionRequiredOnly ? 'Requests that need your attention will appear here.' : unreadOnly ? 'Read updates are available in All.' : 'Schedule updates and request decisions will appear here.'}</p>
    </div>}
    {['Today', 'Yesterday', 'Earlier'].map((group) => {
      const items = notifications.filter((n) => dayGroup(n.createdAt) === group);
      return items.length > 0 && <section key={group} aria-label={group}>
        <h2 className="py-3 text-sm font-semibold text-gray-600">{group}</h2>
        {items.map((notification) => <NotificationItem key={notification.id} notification={notification} onRead={handleMarkRead} onUnread={handleMarkUnread} busy={busy || loading} />)}
      </section>;
    })}
    {cursor && <button type="button" onClick={loadMore} disabled={busy || loading} className="rounded-xl border border-gray-300 px-4 py-2 text-sm font-semibold disabled:opacity-60">{busy ? 'Working…' : 'Load older notifications'}</button>}
  </PageShell>;
}
