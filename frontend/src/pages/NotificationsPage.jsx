import { useEffect, useMemo, useState } from 'react';
import { Bell, CheckCheck, Loader2, MailOpen } from 'lucide-react';
import { Link } from 'react-router-dom';
import { listMyNotifications, markAllNotificationsRead, markNotificationRead } from '../api/notificationApi';
import PageShell from '../components/PageShell';
import useAuth from '../context/useAuth';
import { homeFor } from '../constants/roles';
import errorMessage from '../utils/errorMessage';

function formatDate(value) {
  if (!value) return 'Unknown time';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

function NotificationItem({ notification, onRead, busyId }) {
  const unread = !notification.isRead;
  const relatedPage = typeof notification.link === 'string' && notification.link.startsWith('/') && !notification.link.startsWith('//') ? notification.link : '';
  return <article className={`rounded-2xl border p-5 transition-colors ${unread ? 'border-indigo-200 bg-indigo-50/60' : 'border-gray-200 bg-white'}`}><div className="flex items-start justify-between gap-4"><div className="space-y-2"><div className="flex items-center gap-2"><h3 className="font-semibold text-gray-900">{notification.title}</h3>{unread && <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[11px] font-semibold text-white">New</span>}</div><p className="whitespace-pre-wrap text-sm text-gray-600">{notification.message}</p><p className="text-xs text-gray-400">{formatDate(notification.createdAt)}</p></div>{unread && <button type="button" onClick={() => onRead(notification.id)} disabled={busyId === notification.id} className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-white px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-60">{busyId === notification.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <MailOpen className="h-4 w-4" />}Mark read</button>}</div>{relatedPage && <div className="mt-4 text-sm"><Link className="font-semibold text-indigo-700 hover:text-indigo-500" to={relatedPage}>Open related page</Link></div>}</article>;
}

export default function NotificationsPage() {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const unreadCount = useMemo(() => notifications.filter((item) => !item.isRead).length, [notifications]);

  useEffect(() => {
    let ignore = false;
    listMyNotifications({ unreadOnly, limit: 100 }).then((data) => { if (!ignore) setNotifications(data.notifications || []); }).catch((err) => { if (!ignore) setError(errorMessage(err, 'Could not load notifications.')); }).finally(() => { if (!ignore) setLoading(false); });
    return () => { ignore = true; };
  }, [unreadOnly]);

  const handleUnreadToggle = () => { setLoading(true); setError(''); setUnreadOnly((value) => !value); };
  const handleMarkRead = async (id) => { setBusyId(id); setError(''); try { const updated = await markNotificationRead(id); setNotifications((current) => unreadOnly ? current.filter((item) => item.id !== id) : current.map((item) => item.id === id ? { ...item, ...updated } : item)); } catch (err) { setError(errorMessage(err, 'Could not update the notification.')); } finally { setBusyId(''); } };
  const handleMarkAllRead = async () => { setBulkBusy(true); setError(''); try { await markAllNotificationsRead(); setNotifications((current) => unreadOnly ? [] : current.map((item) => ({ ...item, isRead: true, readAt: item.readAt || new Date().toISOString() }))); } catch (err) { setError(errorMessage(err, 'Could not mark notifications as read.')); } finally { setBulkBusy(false); } };

  return <PageShell title="Notifications" description="Review in-app alerts and mark them as read." backTo={homeFor(user)} backLabel="Back to home" actions={<><button type="button" onClick={handleUnreadToggle} disabled={loading || bulkBusy} className={`rounded-xl border px-4 py-2 text-sm font-medium ${unreadOnly ? 'border-indigo-200 bg-indigo-50 text-indigo-700' : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'}`}>{unreadOnly ? 'Showing unread only' : 'Show unread only'}</button><button type="button" onClick={handleMarkAllRead} disabled={bulkBusy || unreadCount === 0} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">{bulkBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCheck className="h-4 w-4" />}Mark all read</button></>}><div className="flex items-center justify-between rounded-2xl border border-gray-200 bg-white px-5 py-4"><div className="flex items-center gap-3 text-sm text-gray-600"><Bell className="h-4 w-4 text-indigo-600" /><span>{notifications.length} notification{notifications.length === 1 ? '' : 's'}</span></div><div className="text-sm font-medium text-gray-700">Unread: {unreadCount}</div></div>{loading ? <div className="flex justify-center py-24 text-indigo-600"><Loader2 className="h-8 w-8 animate-spin" /></div> : error ? <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-700">{error}</div> : notifications.length === 0 ? <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center"><Bell className="mx-auto h-10 w-10 text-gray-300" /><p className="mt-4 text-lg font-semibold text-gray-900">No notifications</p><p className="mt-2 text-sm text-gray-500">There is nothing to show right now.</p></div> : <div className="space-y-4">{notifications.map((notification) => <NotificationItem key={notification.id} notification={notification} onRead={handleMarkRead} busyId={busyId} />)}</div>}</PageShell>;
}
