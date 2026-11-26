import { useEffect, useState, useSyncExternalStore } from 'react';
import { Bell, CheckCheck, Mail, MailOpen, RefreshCw, Search, Volume2, VolumeX, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { listMyNotifications, markAllNotificationsRead, markNotificationRead, markNotificationUnread, getUnreadNotificationCount } from '../api/notificationApi';
import PageShell from '../components/PageShell';
import useAuth from '../context/useAuth';
import { homeFor } from '../constants/roles';
import { controlClass, primaryButtonClass, secondaryButtonClass, textLinkClass } from '../components/ui/oxford';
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
  const tone = notification.tone === 'warning' ? 'text-amber-800' : notification.tone === 'error' ? 'text-maroon' : 'text-ink';
  // Unread = a navy bar on the left edge plus the word "Unread"; action required = maroon text (never colour alone).
  return <article className={`relative border-b border-rule py-4 pl-5 pr-1 ${unread ? 'bg-white' : ''}`}>
    {unread && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-indigo-600" />}
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className={`${unread ? 'font-semibold' : 'font-medium'} ${tone}`}>{notification.title}</h3>
          {unread && <span className="text-sm font-semibold text-indigo-600">Unread</span>}
          {notification.actionRequired && <span className="text-sm font-semibold text-maroon">Action required</span>}
        </div>
        <p className="whitespace-pre-wrap break-words text-[15px] text-ink">{notification.message}</p>
        <time className="block text-sm tabular-nums text-muted" dateTime={notification.createdAt}>
          {new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(notification.createdAt))}
        </time>
        {link && <Link className={textLinkClass} to={link}
          onClick={() => { if (unread && !busy) void onRead(notification.id); }}>{notification.actionLabel || 'View details'}</Link>}
      </div>
      <button type="button" onClick={() => unread ? onRead(notification.id) : onUnread(notification.id)} disabled={busy}
        aria-label={`Mark as ${unread ? 'read' : 'unread'}: ${notification.title}`}
        className={`${secondaryButtonClass} shrink-0 self-start`}>
        {unread ? <MailOpen className="h-4 w-4" aria-hidden="true" /> : <Mail className="h-4 w-4" aria-hidden="true" />}<span className="whitespace-nowrap">Mark {unread ? 'read' : 'unread'}</span>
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
        className={secondaryButtonClass}>
        <Bell className="h-4 w-4" aria-hidden="true" />Popups {popupsEnabled ? 'on' : 'off'}
      </button>
      <button type="button" onClick={toggleSound} aria-pressed={soundEnabled} aria-label="Notification sound" title="Turn notification sound on or off for this account in this browser"
        className={secondaryButtonClass}>
        {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}Sound {soundEnabled ? 'on' : 'off'}
      </button>
      <button type="button" onClick={reload} disabled={busy || loading} className={secondaryButtonClass}><RefreshCw className="h-4 w-4" />Refresh</button>
      <button type="button" onClick={handleMarkAllRead} disabled={busy || loading || unreadCount === 0} className={primaryButtonClass}><CheckCheck className="h-4 w-4" />Mark all read</button>
    </>}>
    {soundError && <p role="status" className="font-semibold text-amber-800">{soundError}</p>}
    <div className="relative max-w-xl">
      <label htmlFor="notification-search" className="sr-only">Search notifications</label>
      <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-3.5 h-5 w-5 text-muted" />
      <input id="notification-search" type="search" value={search} maxLength={200} disabled={busy}
        onChange={(event) => changeSearch(event.target.value)} placeholder="Search notifications"
        className={`${controlClass()} pl-10 pr-12 [&::-webkit-search-cancel-button]:appearance-none`} />
      {search && <button type="button" onClick={() => changeSearch('')} disabled={busy} aria-label="Clear search"
        className="absolute right-1 top-1 rounded-sm p-2 text-muted hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:opacity-60"><X aria-hidden="true" className="h-5 w-5" /></button>}
    </div>
    <div className="flex items-end justify-between border-b border-rule">
      {/* Underline tabs, the same as the coordinator Requests page. */}
      <div className="flex gap-8" role="group" aria-label="Filter notifications">
        {[['all', 'All'], ['unread', 'Unread'], ['action', 'Action required']].map(([value, label]) => <button key={value} type="button" aria-pressed={activeFilter === value} disabled={busy}
          onClick={() => filter(value)} className={`-mb-px border-b-2 px-1 pb-3 pt-2 text-base font-semibold transition-colors disabled:opacity-60 ${activeFilter === value ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-muted hover:border-muted hover:text-ink'}`}>{label}</button>)}
      </div>
      <p className="pb-3 text-sm text-muted">{unreadCount} unread</p>
    </div>
    {error && <div role="alert" className="flex flex-wrap items-center gap-x-4 border-y border-rule py-4"><p className="font-semibold text-maroon">{error}</p><button type="button" onClick={reload} disabled={busy || loading} className={textLinkClass}>Try again</button></div>}
    {loading && <p role="status" className="border-y border-rule py-6 text-muted motion-safe:animate-pulse">Loading notifications…</p>}
    {!loading && !error && notifications.length === 0 && <div className="border-y border-rule py-10">
      <p className="font-semibold text-ink">{search.trim() ? 'No matching notifications' : actionRequiredOnly ? 'No actions required' : unreadOnly ? 'You’re all caught up' : 'No notifications yet'}</p>
      <p className="mt-1 text-muted">{search.trim() ? 'Try another search or choose a different tab.' : actionRequiredOnly ? 'Requests that need your attention will appear here.' : unreadOnly ? 'Read updates are available in All.' : 'Schedule updates and request decisions will appear here.'}</p>
    </div>}
    {['Today', 'Yesterday', 'Earlier'].map((group) => {
      const items = notifications.filter((n) => dayGroup(n.createdAt) === group);
      return items.length > 0 && <section key={group} aria-label={group}>
        <h2 className="border-b border-[#75818a] py-3 text-[13px] font-semibold uppercase tracking-[0.08em] text-muted">{group}</h2>
        {items.map((notification) => <NotificationItem key={notification.id} notification={notification} onRead={handleMarkRead} onUnread={handleMarkUnread} busy={busy || loading} />)}
      </section>;
    })}
    {cursor && <button type="button" onClick={loadMore} disabled={busy || loading} className={secondaryButtonClass}>{busy ? 'Working…' : 'Load older notifications'}</button>}
  </PageShell>;
}
