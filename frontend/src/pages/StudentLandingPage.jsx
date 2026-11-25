import { useCallback, useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { listMyNotifications } from '../api/notificationApi';
import { scheduleApi } from '../api/scheduleApi';
import { studentApi } from '../api/studentApi';
import { swapApi } from '../api/swapApi';
import DayTimeline from '../components/student/DayTimeline';
import { SCHEDULE_STATES, STUDENT_TYPES } from '../constants/student';
import useAuth from '../context/useAuth';
import errorMessage from '../utils/errorMessage';
import { studentDay } from '../utils/studentDay';
import './RecordView.css';
import './StudentLandingPage.css';

async function loadSchedule() {
  try {
    return await scheduleApi.getMySchedule();
  } catch (error) {
    if (error.response?.status === 404 && error.response.data?.message === 'No schedule found for this student in the active term.') return null;
    throw error;
  }
}

const loadUpdates = () => listMyNotifications({ unreadOnly: true, limit: 3 });

function useDashboardRequest(load) {
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(() => setAttempt(n => n + 1), []);
  useEffect(() => {
    let active = true;
    load().then(data => {
      if (active) setResult({ data });
    }).catch(error => {
      if (active) setResult({ error });
    });
    return () => { active = false; };
  }, [load, attempt]);
  return { ...result, loading: !result, refresh };
}

function Retry({ request, message }) {
  return <div role="alert" className="student-day-error">
    <p>{errorMessage(request.error, message)}</p>
    <button className="record-action" onClick={request.refresh}>Try again</button>
  </div>;
}

function AttentionLink({ to, children }) {
  return <section>
    <h2 className="record-heading">Needs attention</h2>
    <Link className="student-day-row" to={to}>{children}<ArrowRight size={16} aria-hidden="true" /></Link>
  </section>;
}

function EligibleSwaps() {
  const swaps = useDashboardRequest(swapApi.listEligibleRequests);
  if (swaps.error) return <Retry request={swaps} message="Couldn’t check eligible swaps." />;
  if (!swaps.data?.length) return null;
  return <AttentionLink to="/student/swaps">Review eligible swap requests</AttentionLink>;
}

function LatestUpdates() {
  const updates = useDashboardRequest(loadUpdates);
  const { refresh } = updates;
  useEffect(() => {
    window.addEventListener('notifications:arrived', refresh);
    window.addEventListener('notifications:read', refresh);
    return () => {
      window.removeEventListener('notifications:arrived', refresh);
      window.removeEventListener('notifications:read', refresh);
    };
  }, [refresh]);
  return (
    <section>
      <div className="student-day-section-head">
        <h2 className="record-heading">Notifications</h2>
        <Link className="record-action" to="/student/notifications">View all<span className="sr-only"> notifications</span></Link>
      </div>
      {updates.loading ? <p role="status">Loading updates…</p>
        : updates.error ? <Retry request={updates} message="Couldn’t load updates." />
        : updates.data?.notifications?.length ? <ul>{updates.data.notifications.slice(0, 3).map(note => (
          <li key={note.id}><Link className="student-day-row" to={/^\/(?!\/)/.test(note.link) ? note.link : '/student/notifications'}>
            <span>{note.title}{note.message && <small>{note.message}</small>}</span>
            <ArrowRight size={16} aria-hidden="true" />
          </Link></li>
        ))}</ul> : <p className="record-muted">No unread updates.</p>}
    </section>
  );
}

function AdvisorContact() {
  const request = useDashboardRequest(studentApi.getMyAdvisor);
  const advisor = request.data?.advisor;
  return <footer className="student-day-advisor">
    {request.loading ? <p role="status">Loading advisor contact…</p>
      : request.error ? <Retry request={request} message="Couldn’t load your advisor." />
      : advisor ? <>
        <p className="student-day-advisor-name">{advisor.fullName}</p>
        {advisor.email && <a className="record-action" href={'mailto:' + advisor.email}>{advisor.email}</a>}
      </> : <p>No advisor assigned yet.</p>}
  </footer>;
}

export default function StudentLandingPage() {
  const { user } = useAuth();
  const schedule = useDashboardRequest(loadSchedule);
  const [instant, setInstant] = useState(() => new Date());
  useEffect(() => {
    let timer;
    function tick() {
      clearTimeout(timer);
      setInstant(new Date());
      timer = setTimeout(tick, 60000 - Date.now() % 60000);
    }
    timer = setTimeout(tick, 60000 - Date.now() % 60000);
    window.addEventListener('focus', tick);
    return () => { clearTimeout(timer); window.removeEventListener('focus', tick); };
  }, []);
  const day = studentDay(schedule.data?.events ?? [], instant);
  const advising = user?.studentType === STUDENT_TYPES.ADVISING;
  const review = advising && schedule.data?.state === SCHEDULE_STATES.READY_FOR_REVIEW;
  return (
    <article className="record-view student-dashboard">
      <header className="record-header">
        <h1 className="record-title">{user?.fullName ? `Hello, ${user.fullName}!` : 'Hello!'}</h1>
      </header>
      <section aria-label="Today's timetable">
        <div className="student-day-controls">
          <Link className="record-action" to="/student/schedule">Go to Schedule <ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
        {schedule.loading ? <p className="record-status" role="status">Loading your timetable…</p>
          : schedule.error ? <Retry request={schedule} message="Couldn’t load your timetable." />
          : <DayTimeline key={day.date} day={day} preview={review} />}
      </section>
      <div className="student-day-secondary">
        {review && <AttentionLink to="/student/schedule">Review your advising schedule</AttentionLink>}
        {user?.studentType === STUDENT_TYPES.NORMAL && <EligibleSwaps />}
        <LatestUpdates />
      </div>
      {advising && <AdvisorContact />}
    </article>
  );
}
