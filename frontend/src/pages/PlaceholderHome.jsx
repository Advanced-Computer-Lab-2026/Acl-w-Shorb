import { useEffect, useState } from 'react';
import { ArrowRight, CalendarClock, Check, Clock3, Loader2, MapPin, UserRound } from 'lucide-react';
import { Link } from 'react-router-dom';
import useAuth from '../context/useAuth';
import { ROLE_LABELS, ROLES } from '../constants/roles';
import { STUDENT_TYPES } from '../constants/student';
import AdvisorCard from '../components/AdvisorCard';
import { listMyNotifications } from '../api/notificationApi';
import { scheduleApi } from '../api/scheduleApi';
import errorMessage from '../utils/errorMessage';

function initialsFor(name = '') {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

function displayStatus(status) {
  if (status === undefined || status === null || status === '') return '—';
  return String(status)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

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
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(slot.occurrence));
}

function NotificationPreview() {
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
    <section aria-labelledby="unread-messages-title" className="min-w-0">
      <div className="mb-3 flex items-center justify-between gap-4">
        <h2 id="unread-messages-title" className="text-lg font-bold text-gray-950">Unread messages</h2>
        <Link to="/notifications" className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-700 hover:text-indigo-900">
          View all <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </Link>
      </div>
      {loading ? (
        <p role="status" className="flex items-center gap-2 py-6 text-sm text-gray-500">
          <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin text-indigo-600" /> Loading messages…
        </p>
      ) : error ? (
        <p role="alert" className="border-y border-red-200 py-5 text-sm text-red-700">{error}</p>
      ) : notifications.length === 0 ? (
        <div className="flex items-center gap-3 border-y border-gray-200 py-6">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
            <Check aria-hidden="true" className="h-4 w-4" />
          </span>
          <div><p className="font-semibold text-gray-950">You’re all caught up</p><p className="mt-0.5 text-sm text-gray-500">There are no unread messages.</p></div>
        </div>
      ) : (
        <div className="divide-y divide-gray-200 border-y border-gray-200">
          {notifications.map((notification) => (
            <Link key={notification.id} to={notification.link?.startsWith('/') ? notification.link : '/notifications'} className="group block py-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500">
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
    </section>
  );
}

function UpcomingSlot({ isStudent }) {
  const [slot, setSlot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let ignore = false;
    const load = isStudent ? scheduleApi.getMySchedule() : scheduleApi.getUpcomingSlots();
    load
      .then((data) => { if (!ignore) setSlot(isStudent ? nextStudentSlot(data.events || []) : data.slot); })
      .catch((err) => {
        if (ignore) return;
        if (err?.response?.status === 404) setSlot(null);
        else setError(errorMessage(err, 'The upcoming slot could not be loaded.'));
      })
      .finally(() => { if (!ignore) setLoading(false); });
    return () => { ignore = true; };
  }, [isStudent]);

  return (
    <section aria-labelledby="upcoming-slot-title" className="border-t border-gray-200 pt-4">
      <div className="mb-3 flex items-center gap-2"><CalendarClock aria-hidden="true" className="h-5 w-5 text-indigo-600" /><h2 id="upcoming-slot-title" className="font-bold text-gray-950">Upcoming slot</h2></div>
      {loading ? (
        <p role="status" className="flex items-center gap-2 text-sm text-gray-500"><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin text-indigo-600" /> Finding your next slot…</p>
      ) : error ? (
        <p role="alert" className="text-sm text-red-700">{error}</p>
      ) : !slot ? (
        <p className="text-sm text-gray-500">No upcoming slots are scheduled.</p>
      ) : (
        <div className="space-y-3">
          <p className="text-base font-bold text-gray-950">{slot.courseCode ? `${slot.courseCode} · ` : ''}{slot.courseName || slot.label || 'Scheduled slot'}</p>
          {slot.type && <p className="text-sm font-medium capitalize text-indigo-700">{slot.type}{slot.label && slot.label !== slot.type ? ` · ${slot.label}` : ''}</p>}
          <dl className="space-y-2 text-sm text-gray-700">
            <div className="flex items-center gap-2"><Clock3 aria-hidden="true" className="h-4 w-4 text-gray-400" /><dt className="sr-only">Time</dt><dd>{formatSlotDay(slot)} · {slot.startTime}{slot.endTime ? `–${slot.endTime}` : ''}</dd></div>
            {slot.room && <div className="flex items-center gap-2"><MapPin aria-hidden="true" className="h-4 w-4 text-gray-400" /><dt className="sr-only">Location</dt><dd>{slot.room}</dd></div>}
          </dl>
        </div>
      )}
    </section>
  );
}

export default function PlaceholderHome() {
  const { user } = useAuth();
  const name = user?.fullName || 'Name unavailable';
  const role = ROLE_LABELS[user?.role] || 'User';
  const isStudent = user?.role === ROLES.STUDENT;
  const isAdministrator = user?.role === ROLES.ADMINISTRATOR;

  const rows = [
    ...(user?.studentId ? [{ label: 'ID', value: user.studentId }] : []),
    ...(isStudent
      ? [
        { label: 'Student type', value: displayStatus(user?.studentType) },
        { label: 'Faculty', value: displayStatus(user?.faculty) },
        { label: 'Major', value: displayStatus(user?.major) },
        { label: 'Current semester', value: user?.currentSemester ?? '—' },
      ]
      : isAdministrator
        ? [{ label: 'Faculty', value: displayStatus(user?.department) }]
        : [
        ...(user?.title ? [{ label: 'Title', value: user.title }] : []),
        ...(user?.department ? [{ label: 'Department', value: user.department }] : []),
        ]),
  ];

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
      <section
        aria-labelledby="profile-panel-title"
        className="overflow-hidden border border-gray-200 bg-white shadow-sm lg:col-span-5"
      >
        <div className="flex items-center gap-4 border-b border-gray-200 px-5 py-5 sm:px-6">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-indigo-900 text-base font-semibold text-white">
            {initialsFor(name) || <UserRound aria-hidden="true" className="h-7 w-7" />}
          </div>
          <div className="min-w-0">
            <h1 id="profile-panel-title" className="break-words text-xl font-bold tracking-tight text-gray-950">
              {name}
            </h1>
            <p className="mt-1 text-sm font-medium text-indigo-700">{role}</p>
          </div>
        </div>
        {rows.length > 0 && (
          <dl className="grid grid-cols-2 gap-x-5 gap-y-4 px-5 py-5 sm:px-6">
            {rows.map(({ label, value }) => (
              <div key={label} className="min-w-0">
                <dt className="text-xs font-semibold text-gray-500">{label}</dt>
                <dd className="mt-1 break-words text-sm font-medium text-gray-900">{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>
      <div className="min-w-0 space-y-6 lg:col-span-7">
        <NotificationPreview />
        <div className="grid grid-cols-1 gap-6 border-t border-gray-200 pt-6 sm:grid-cols-2">
          {isStudent && user?.studentType === STUDENT_TYPES.ADVISING && <AdvisorCard />}
          <UpcomingSlot isStudent={isStudent} />
        </div>
      </div>
    </div>
  );
}
