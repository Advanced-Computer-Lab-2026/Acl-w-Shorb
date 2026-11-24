import { useEffect, useState } from 'react';
import {
  ArrowLeftRight, ArrowRight, Bell, BookOpen, CalendarCheck, CalendarClock,
  CalendarDays, Clock3, GraduationCap, Loader2, MapPin, ReceiptText,
  RefreshCw, ClipboardCheck,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import useAuth from '../context/useAuth';
import { STUDENT_TYPES } from '../constants/student';
import AdvisorCard from '../components/AdvisorCard';
import { listMyNotifications } from '../api/notificationApi';
import { scheduleApi } from '../api/scheduleApi';
import errorMessage from '../utils/errorMessage';

const DAY_CODES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

function nextStudentSlot(events = []) {
  const now = new Date();
  const candidates = events.flatMap((event) => {
    const dayIndex = DAY_CODES.indexOf(event.day);
    if (dayIndex < 0 || !event.startTime) return [];
    const [hours, minutes] = event.startTime.split(':').map(Number);
    if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return [];
    const occurrence = new Date(now);
    occurrence.setSeconds(0, 0);
    occurrence.setDate(now.getDate() + ((dayIndex - now.getDay() + 7) % 7));
    occurrence.setHours(hours, minutes, 0, 0);
    if (occurrence.getTime() <= now.getTime()) occurrence.setDate(occurrence.getDate() + 7);
    return [{ ...event, occurrence }];
  });
  candidates.sort((a, b) => a.occurrence - b.occurrence);
  return candidates[0] || null;
}

function formatSlotDay(slot) {
  if (!slot?.occurrence) return slot?.day || '';
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(new Date(slot.occurrence));
}

function UnreadMessages() {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let ignore = false;
    listMyNotifications({ unreadOnly: true, limit: 4 })
      .then((data) => { if (!ignore) setNotifications(data.notifications || []); })
      .catch((err) => { if (!ignore) setError(errorMessage(err, 'Unread messages could not be loaded.')); })
      .finally(() => { if (!ignore) setLoading(false); });
    return () => { ignore = true; };
  }, []);

  return (
    <section aria-labelledby="unread-messages-title">
      <div className="mb-3 flex items-center justify-between gap-4">
        <h2 id="unread-messages-title" className="text-lg font-bold text-gray-950">Unread messages</h2>
        <Link to="/notifications" className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-700 hover:text-indigo-900">
          View all <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </Link>
      </div>
      <div className="border-t border-gray-200 pt-3">
        {loading ? (
          <p role="status" className="flex items-center gap-2 py-3 text-sm text-gray-500">
            <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin text-indigo-600" /> Loading messages…
          </p>
        ) : error ? (
          <p role="alert" className="text-sm text-red-700">{error}</p>
        ) : notifications.length === 0 ? (
          <div className="flex items-center gap-3 py-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
              <Bell aria-hidden="true" className="h-4 w-4" />
            </span>
            <div>
              <p className="font-semibold text-gray-950">You’re all caught up</p>
              <p className="mt-0.5 text-sm text-gray-500">There are no unread messages.</p>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-gray-200">
            {notifications.map((notification) => (
              <Link
                key={notification.id}
                to={notification.link?.startsWith('/') ? notification.link : '/notifications'}
                className="group block py-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500"
              >
                <div className="flex items-start gap-3">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-indigo-600" aria-label="Unread" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-gray-950 group-hover:text-indigo-700">{notification.title}</p>
                    <p className="mt-0.5 line-clamp-1 text-sm text-gray-600">{notification.message}</p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function UpNext() {
  const [slot, setSlot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let ignore = false;
    scheduleApi.getMySchedule()
      .then((data) => { if (!ignore) setSlot(nextStudentSlot(data.events || [])); })
      .catch((err) => {
        if (ignore) return;
        if (err?.response?.status === 404) setSlot(null);
        else setError(errorMessage(err, 'Your upcoming slot could not be loaded.'));
      })
      .finally(() => { if (!ignore) setLoading(false); });
    return () => { ignore = true; };
  }, []);

  return (
    <section aria-labelledby="up-next-title" className="border-y border-gray-200 py-4">
      <div className="mb-3 flex items-center justify-between gap-4">
        <h2 id="up-next-title" className="text-lg font-bold text-gray-950">Up next</h2>
        <Link to="/student/schedule" className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-700 hover:text-indigo-900">
          View schedule <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </Link>
      </div>
      {loading ? (
        <p role="status" className="flex items-center gap-2 text-sm text-gray-500">
          <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin text-indigo-600" /> Finding your next slot…
        </p>
      ) : error ? (
        <p role="alert" className="text-sm text-red-700">{error}</p>
      ) : !slot ? (
        <p className="text-sm text-gray-500">No upcoming slots are scheduled.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <div className="min-w-0">
            <p className="text-xl font-bold text-gray-950">
              {slot.courseCode ? `${slot.courseCode} · ` : ''}{slot.courseName || slot.label || 'Scheduled slot'}
            </p>
            {slot.type && (
              <p className="mt-1 text-sm font-medium capitalize text-indigo-700">
                {slot.type}{slot.label && slot.label !== slot.type ? ` · ${slot.label}` : ''}
              </p>
            )}
          </div>
          <dl className="grid gap-2 text-sm text-gray-700">
            <div className="flex items-center gap-2">
              <Clock3 aria-hidden="true" className="h-4 w-4 text-gray-400" />
              <dt className="sr-only">Time</dt>
              <dd>{formatSlotDay(slot)} · {slot.startTime}{slot.endTime ? `–${slot.endTime}` : ''}</dd>
            </div>
            {slot.room && (
              <div className="flex items-center gap-2">
                <MapPin aria-hidden="true" className="h-4 w-4 text-gray-400" />
                <dt className="sr-only">Location</dt>
                <dd>{slot.room}</dd>
              </div>
            )}
          </dl>
        </div>
      )}
    </section>
  );
}

export default function StudentLandingPage() {
  const { user } = useAuth();
  const firstName = user?.fullName?.trim().split(/\s+/)[0] || 'Student';
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const advising = user?.studentType === STUDENT_TYPES.ADVISING;

  const actions = advising ? [
    { to: '/student/schedule', label: 'My Schedule', icon: CalendarDays },
    { to: '/student/slot-changes/new', label: 'Slot-change Requests', icon: CalendarClock },
    { to: '/student/graduation-plan', label: 'Graduation Plan', icon: GraduationCap },
    { to: '/student/extra-hours', label: 'Extra Hours', icon: ReceiptText },
    { to: '/student/exit-exams', label: 'Exit Exam Requests', icon: ClipboardCheck },
    { to: '/student/academic-history', label: 'Academic History', icon: BookOpen },
  ] : [
    { to: '/student/schedule', label: 'My Schedule', icon: CalendarDays },
    { to: '/student/schedule/swap', label: 'Schedule Swap', icon: ArrowLeftRight },
    { to: '/student/swaps', label: 'Swap Requests', icon: RefreshCw },
    { to: '/student/calendar', label: 'Calendar Sync', icon: CalendarCheck },
    { to: '/student/academic-history', label: 'Academic History', icon: BookOpen },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight text-gray-950">{greeting}, {firstName}</h1>
        {user?.currentSemester != null && (
          <p className="mt-1 text-sm font-medium text-gray-500">Semester {user.currentSemester}</p>
        )}
      </header>

      <UpNext />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {advising && (
          <div className="lg:col-span-5">
            <AdvisorCard showHeadingDivider />
          </div>
        )}
        <div className={advising ? 'lg:col-span-7' : 'lg:col-span-12'}>
          <UnreadMessages />
        </div>
      </div>

      <section aria-labelledby="important-actions-title" className="border-t border-gray-200 pt-4">
        <h2 id="important-actions-title" className="mb-3 text-lg font-bold text-gray-950">Important actions</h2>
        <div className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-gray-200 bg-gray-200 sm:grid-cols-2 lg:grid-cols-3">
          {actions.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              className="group flex min-h-20 items-center gap-3 bg-white px-5 py-4 text-sm font-semibold text-gray-900 transition-colors hover:bg-indigo-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500"
            >
              <Icon aria-hidden="true" className="h-5 w-5 shrink-0 text-indigo-600" />
              <span className="min-w-0 flex-1">{label}</span>
              <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0 text-gray-400 group-hover:text-indigo-600" />
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
