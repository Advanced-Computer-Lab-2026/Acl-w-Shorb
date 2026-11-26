import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Copy } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useCallback, useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import NotificationBellIcon from '../components/NotificationBellIcon';
import { Link, useOutletContext } from 'react-router-dom';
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

function AdvisorContact() {
  const request = useDashboardRequest(studentApi.getMyAdvisor);
  const advisor = request.data?.advisor;
  const [copyStatus, setCopyStatus] = useState('');
  const resetCopyStatus = useRef(null);

  useEffect(() => () => clearTimeout(resetCopyStatus.current), []);

  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(advisor.email);
      clearTimeout(resetCopyStatus.current);
      setCopyStatus('Email copied');
      resetCopyStatus.current = setTimeout(() => setCopyStatus(''), 2000);
    } catch {
      clearTimeout(resetCopyStatus.current);
      setCopyStatus('Could not copy email');
    }
  }

  return <footer className="student-day-advisor">
    <h2 className="student-day-advisor-title">My advisor</h2>
    {request.loading ? <p role="status">Loading advisor contact…</p>
      : request.error ? <Retry request={request} message="Couldn’t load your advisor." />
      : advisor ? <>
        <p className="student-day-advisor-name">{advisor.fullName}</p>
        {advisor.email && <div className="student-day-advisor-email">
          <a className="record-action" href={'mailto:' + advisor.email}>{advisor.email}</a>
          <button className="student-day-copy-email" type="button" title={copyStatus || 'Copy advisor email'}
            aria-label="Copy advisor email" onClick={copyEmail}>
            {copyStatus === 'Email copied' ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
          </button>
          <span role="status" className={copyStatus === 'Could not copy email' ? 'student-day-error' : 'sr-only'}>{copyStatus}</span>
        </div>}
      </> : <p>No advisor assigned yet.</p>}
  </footer>;
}

export default function StudentLandingPage() {
  const { user } = useAuth();
  const { unread, openInbox } = useOutletContext();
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
      </div>
      {unread > 0 && <div className="student-day-inbox">
        <NotificationBellIcon />
        <p>{unread} unread notification{unread === 1 ? '' : 's'}</p>
        <button type="button" className="record-action" onClick={(event) => openInbox(event.currentTarget)}>Open inbox</button>
      </div>}
      {advising && <AdvisorContact />}
    </article>
  );
}
