// Home page for Advisors (/advisor) and the fallback for unknown Coordinator paths. Advisors get the full
// dashboard (components/advisor/AdvisorDashboard); everyone else gets their profile facts, unread messages
// (Req 5) and their upcoming slot.
import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Clock3, MapPin, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import useAuth from '../context/useAuth';
import { ROLE_LABELS, ROLES, homeFor } from '../constants/roles';
import { STUDENT_TYPES } from '../constants/student';
import AdvisorCard from '../components/AdvisorCard';
import AdvisorDashboard from '../components/advisor/AdvisorDashboard';
import Alert from '../components/ui/Alert';
import { textLinkClass } from '../components/ui/oxford';
import { listMyNotifications } from '../api/notificationApi';
import { scheduleApi } from '../api/scheduleApi';
import errorMessage from '../utils/errorMessage';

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

const sectionTitle = 'font-serif text-2xl font-semibold leading-tight text-ink';
const inlineLink = textLinkClass.replace('min-h-11 ', '');

function greeting(now = new Date()) {
  const hour = now.getHours();
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

function SectionLoading({ children }) {
  return (
    <div role="status" className="space-y-2 py-2">
      <span className="sr-only">{children}</span>
      {[0, 1].map((i) => <div key={i} className="h-9 animate-pulse bg-gray-200/70" aria-hidden="true" />)}
    </div>
  );
}

function SectionError({ message, onRetry }) {
  return (
    <div className="space-y-2 py-2">
      <Alert>{message}</Alert>
      <button type="button" onClick={onRetry} className={textLinkClass}><RefreshCw className="h-4 w-4" aria-hidden="true" />Try again</button>
    </div>
  );
}

// Req 5: the four newest unread notifications; each opens its own page (or the notifications list).
function NotificationPreview() {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let ignore = false;
    listMyNotifications({ unreadOnly: true, limit: 4 })
      .then((data) => { if (!ignore) { setNotifications(data.notifications || []); setError(''); } })
      .catch((err) => { if (!ignore) setError(errorMessage(err, 'Unread messages could not be loaded.')); })
      .finally(() => { if (!ignore) setLoading(false); });
    return () => { ignore = true; };
  }, [attempt]);

  const retry = () => { setLoading(true); setAttempt((n) => n + 1); };

  return (
    <section aria-labelledby="unread-messages-title" className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule pb-3">
        <h2 id="unread-messages-title" className={`${sectionTitle} flex min-h-11 items-center`}>Unread messages</h2>
        <Link to="/notifications" className={inlineLink}>View all <ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>
      </div>
      {loading ? (
        <SectionLoading>Loading messages…</SectionLoading>
      ) : error ? (
        <SectionError message={error} onRetry={retry} />
      ) : notifications.length === 0 ? (
        <p className="flex items-start gap-2 border-b border-rule py-4 text-sm">
          <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-green-800" />
          <span><span className="font-semibold text-ink">You’re all caught up.</span> <span className="text-muted">There are no unread messages.</span></span>
        </p>
      ) : (
        <ul className="divide-y divide-rule border-b border-rule">
          {notifications.map((notification) => (
            <li key={notification.id}>
              <Link to={notification.link?.startsWith('/') ? notification.link : '/notifications'} className="group flex items-start gap-3 py-3 transition-colors hover:bg-white focus:outline-none focus-visible:bg-white">
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-indigo-600" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="sr-only">Unread: </span>
                  <span className="block truncate text-sm font-semibold text-ink group-hover:text-indigo-700">{notification.title}</span>
                  <span className="mt-0.5 line-clamp-2 block text-sm text-muted">{notification.message}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function UpcomingSlot({ isStudent }) {
  const [slot, setSlot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let ignore = false;
    const load = isStudent ? scheduleApi.getMySchedule() : scheduleApi.getUpcomingSlots();
    load
      .then((data) => { if (!ignore) { setSlot(isStudent ? nextStudentSlot(data.events || []) : data.slot); setError(''); } })
      .catch((err) => {
        if (ignore) return;
        if (err?.response?.status === 404) setSlot(null);
        else setError(errorMessage(err, 'The upcoming slot could not be loaded.'));
      })
      .finally(() => { if (!ignore) setLoading(false); });
    return () => { ignore = true; };
  }, [isStudent, attempt]);

  const retry = () => { setLoading(true); setAttempt((n) => n + 1); };

  return (
    <section aria-labelledby="upcoming-slot-title" className="min-w-0">
      <div className="border-b border-rule pb-3">
        <h2 id="upcoming-slot-title" className={`${sectionTitle} flex min-h-11 items-center`}>Upcoming slot</h2>
      </div>
      {loading ? (
        <SectionLoading>Finding your next slot…</SectionLoading>
      ) : error ? (
        <SectionError message={error} onRetry={retry} />
      ) : !slot ? (
        <p className="border-b border-rule py-4 text-sm text-muted">No upcoming slots are scheduled.</p>
      ) : (
        <div className="space-y-2 border-b border-rule py-4">
          <p className="text-base font-semibold text-ink">{slot.courseCode ? `${slot.courseCode} · ` : ''}{slot.courseName || slot.label || 'Scheduled slot'}</p>
          {slot.type && <p className="text-sm font-semibold capitalize text-indigo-600">{slot.type}{slot.label && slot.label !== slot.type ? ` · ${slot.label}` : ''}</p>}
          <dl className="space-y-1.5 text-sm text-ink">
            <div className="flex items-center gap-2"><Clock3 aria-hidden="true" className="h-4 w-4 text-muted" /><dt className="sr-only">Time</dt><dd className="tabular-nums">{formatSlotDay(slot)} · {slot.startTime}{slot.endTime ? `–${slot.endTime}` : ''}</dd></div>
            {slot.room && <div className="flex items-center gap-2"><MapPin aria-hidden="true" className="h-4 w-4 text-muted" /><dt className="sr-only">Location</dt><dd>{slot.room}</dd></div>}
          </dl>
        </div>
      )}
    </section>
  );
}

// Profile facts as a quiet label/value row (ID, type, faculty, title, department …).
function ProfileFacts({ rows, inline = false }) {
  if (rows.length === 0) return null;
  return (
    <dl className={inline ? 'contents' : 'flex flex-wrap gap-x-10 gap-y-2'}>
      {rows.map(({ label, value }) => (
        <div key={label} className="min-w-0">
          <dt className="text-sm text-muted">{label}</dt>
          <dd className="mt-0.5 break-words text-base font-semibold text-indigo-600">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function PlaceholderHome() {
  const { user } = useAuth();
  const name = user?.fullName || 'Name unavailable';
  const role = ROLE_LABELS[user?.role] || 'User';
  const isStudent = user?.role === ROLES.STUDENT;
  const isAdvisor = user?.role === ROLES.ADVISOR;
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

  const aside = (
    <>
      <NotificationPreview />
      {isStudent && user?.studentType === STUDENT_TYPES.ADVISING && <AdvisorCard />}
      <UpcomingSlot isStudent={isStudent} />
    </>
  );

  if (isAdvisor && user?.id) {
    // The greeting keeps the name and role; title and department sit with the term facts.
    const header = (
      <div>
        <h1 className="font-serif text-4xl font-semibold text-ink">Dashboard</h1>
        <p className="mt-1 text-base text-muted">{greeting()}, <span className="font-semibold text-ink">{name}</span> · {role}</p>
      </div>
    );
    return <AdvisorDashboard user={user} header={header} facts={<ProfileFacts rows={rows} inline />} aside={aside} />;
  }

  // Any other role (e.g. a Coordinator on an unknown /coordinator/... path): profile, messages, next slot.
  const home = homeFor(user);
  return (
    <div className="space-y-8">
      <header className="space-y-3 border-b border-rule pb-5">
        {home !== '/login' && (
          <Link to={home} className={inlineLink}><ArrowLeft className="h-4 w-4" aria-hidden="true" />Back to dashboard</Link>
        )}
        <div>
          <h1 className="break-words font-serif text-4xl font-semibold text-ink">{name}</h1>
          <p className="mt-1 text-base text-muted">{role}</p>
        </div>
        <ProfileFacts rows={rows} />
      </header>
      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-2">{aside}</div>
    </div>
  );
}
