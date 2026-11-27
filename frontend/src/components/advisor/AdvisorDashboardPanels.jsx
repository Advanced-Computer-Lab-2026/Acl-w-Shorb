// Advisor dashboard sections, drawn with the admin dashboard's panel classes (offering-status, StatusRing,
// case-attention, record-table) so /advisor reads like /admin and /coordinator.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronRight, Clock3, MapPin } from 'lucide-react';
import { listMyNotifications } from '../../api/notificationApi';
import { scheduleApi } from '../../api/scheduleApi';
import { BLOCKING_STEP_LABELS, WORKFLOW_STATUS_LABELS, labelFor } from '../../constants/student';
import { formatDay, formatDeadline } from '../../constants/terms';
import { BLOCKING_STEPS, COORDINATOR_STEPS, PAYMENT_STEPS, WORKFLOW_STATUS } from '../../constants/workflow';
import errorMessage from '../../utils/errorMessage';
import StatusRing from '../dashboard/StatusRing';
import { COUNTERS } from './advisorDashboardData';

const ADVISOR_STEP = BLOCKING_STEPS.BUILD_DRAFT;
const STUDENT_PREVIEW = 8;
const plural = (n, one, many) => (n === 1 ? one : many);

// Ring colours follow the workflow from first step (light) to processed (navy).
const STAGE_ORDER = Object.keys(WORKFLOW_STATUS_LABELS);
const STAGE_COLORS = ['#c3c8e3', '#9aa2cc', '#7781b9', '#56609f', '#3a4485'];
const stageColor = (status, index) => {
  if (status === WORKFLOW_STATUS.PROCESSED) return 'var(--record-navy)';
  if (status === WORKFLOW_STATUS.NOT_STARTED) return '#dfe2ee';
  return STAGE_COLORS[index % STAGE_COLORS.length];
};

export function PanelStatus({ loading, error, onRetry, loadingText }) {
  if (loading) return <p className="record-muted" role="status">{loadingText}</p>;
  if (!error) return null;
  return (
    <>
      <p className="record-error" role="alert">{error}</p>
      <button className="record-action" type="button" onClick={onRetry}>Try again</button>
    </>
  );
}

/** Assigned students by workflow stage (ring), the Req 121 line and the "needs attention" rows. */
export function AssignedStudentStatus({ advisorId, term, students, loading, error, onRetry }) {
  const mine = `/students?advisor=${encodeURIComponent(advisorId)}`;
  const summary = useMemo(() => {
    const by = (test) => students.filter(test).length;
    const byStatus = new Map();
    students.forEach((s) => {
      const status = s.workflowStatus || WORKFLOW_STATUS.NOT_STARTED;
      byStatus.set(status, (byStatus.get(status) || 0) + 1);
    });
    const stages = [...byStatus.entries()].sort(([a], [b]) => STAGE_ORDER.indexOf(a) - STAGE_ORDER.indexOf(b));
    return {
      open: by((s) => s.workflowStatus !== WORKFLOW_STATUS.PROCESSED),
      onYou: by((s) => s.blockingStep === ADVISOR_STEP),
      studentReview: by((s) => s.blockingStep === BLOCKING_STEPS.STUDENT_REVIEW),
      coordinator: by((s) => COORDINATOR_STEPS.includes(s.blockingStep)),
      payment: by((s) => PAYMENT_STEPS.includes(s.blockingStep)),
      ready: by((s) => s.workflowStatus === WORKFLOW_STATUS.READY_TO_PROCESS),
      stages,
    };
  }, [students]);

  const attention = [
    { key: 'draft', to: `${mine}&blockingStep=${ADVISOR_STEP}`, count: summary.onYou, text: `${plural(summary.onYou, 'student needs', 'students need')} you to build or finish a draft` },
    { key: 'review', to: `${mine}&blockingStep=${BLOCKING_STEPS.STUDENT_REVIEW}`, count: summary.studentReview, text: `${plural(summary.studentReview, 'draft is', 'drafts are')} waiting for the student’s review` },
    { key: 'coordinator', to: mine, count: summary.coordinator, text: `${plural(summary.coordinator, 'student is', 'students are')} waiting for a Coordinator decision` },
    { key: 'payment', to: `${mine}&blockingStep=${BLOCKING_STEPS.STUDENT_PAYMENT_CHOICE}`, count: summary.payment, text: `${plural(summary.payment, 'student has', 'students have')} extra hours to pay` },
    { key: 'ready', to: `${mine}&status=${WORKFLOW_STATUS.READY_TO_PROCESS}`, count: summary.ready, text: `${plural(summary.ready, 'schedule is', 'schedules are')} ready to process` },
  ].filter(({ count }) => count > 0);

  const closes = term?.advisingClosesAt;
  return (
    <section className="offering-status" aria-labelledby="advisor-students-title">
      <header className="offering-status-header">
        <h2 className="record-heading" id="advisor-students-title">Your assigned students</h2>
        <Link className="record-action" to={mine}>View all assigned students</Link>
      </header>
      <PanelStatus loading={loading} error={error} onRetry={onRetry} loadingText="Loading your assigned students…" />
      {!loading && !error && students.length === 0 && (
        <div className="advisor-empty">
          <p className="record-muted">No advising students are assigned to you yet. The Coordinator assigns them.</p>
          <Link className="record-action" to="/students">Browse all advising students</Link>
        </div>
      )}
      {!loading && !error && students.length > 0 && (
        <>
          {/* Req 121: assigned schedules still open before the advising deadline. */}
          <p className={`advisor-open-line${summary.open > 0 && term?.advisingOpen ? ' is-urgent' : ''}`}>
            <strong>{summary.open}</strong> of your <strong>{students.length}</strong> assigned schedules
            {summary.open === 1 ? ' is' : ' are'} still open
            {closes ? (term.advisingOpen ? `; advising closes ${formatDeadline(closes)}.` : `; advising closed ${formatDay(closes)}.`) : '.'}
          </p>
          <StatusRing
            unit="students"
            groups={summary.stages.map(([status, count], index) => ({ label: labelFor(WORKFLOW_STATUS_LABELS, status), color: stageColor(status, index), count }))}
          />
          <nav className="advisor-stage-links" aria-label="Open your students by workflow stage">
            {summary.stages.map(([status]) => (
              <Link key={status} to={`${mine}&status=${encodeURIComponent(status)}`}>{labelFor(WORKFLOW_STATUS_LABELS, status)}</Link>
            ))}
          </nav>
          <div className="offering-status-checks">
            <h3>Needs attention</h3>
            {attention.length === 0 ? (
              <p className="offering-check-empty advisor-flush">None of your students is blocked right now.</p>
            ) : (
              <ul>
                {attention.map(({ key, to, count, text }) => (
                  <li key={key}>
                    <Link className="offering-status-row advisor-row-link" to={to}>
                      <span><strong>{count}</strong> {text}</span>
                      <ChevronRight size={16} aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}

/** Request counts per type: what needs the Advisor and what waits on someone else. */
export function PendingWork({ counts, loading, member }) {
  const sum = (test) => COUNTERS.filter(test).reduce((n, c) => n + (counts[c.key] || 0), 0);
  const yours = member ? sum((c) => c.yours) : 0;
  const tracked = sum((c) => !c.yours || !member);
  const summary = loading
    ? 'Counting requests…'
    : `${yours > 0 ? `${yours} ${plural(yours, 'item needs', 'items need')} you` : 'Nothing needs you'}; ${tracked} ${plural(tracked, 'other is', 'others are')} waiting on someone else.`;

  return (
    <section className="offering-status advisor-pending" aria-labelledby="advisor-pending-title">
      <header className="offering-status-header">
        <h2 className="record-heading" id="advisor-pending-title">Pending work</h2>
      </header>
      <p className="record-muted advisor-small" role="status">{summary}</p>
      <ul className="advisor-pending-list">
        {COUNTERS.map(({ key, label, to, yours: mine, busy, viewOnly, idle }) => {
          const count = counts[key];
          const waiting = count > 0;
          const highlight = waiting && mine && member;
          const state = count == null && !loading ? 'Count unavailable' : !waiting ? idle : mine && !member ? viewOnly : busy;
          return (
            <li key={key}>
              <Link className="offering-status-row advisor-row-link" to={to} data-highlight={highlight || undefined}>
                <span>
                  <span className="advisor-pending-label">{label}</span>
                  <span className="advisor-pending-state">{state}</span>
                </span>
                <strong>{loading ? '…' : count ?? '—'}</strong>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Assigned students, those waiting on the Advisor first, then the most recently updated. */
export function StudentPreview({ advisorId, students }) {
  const mine = `/students?advisor=${encodeURIComponent(advisorId)}`;
  const preview = useMemo(() => [...students]
    .sort((a, b) => (b.blockingStep === ADVISOR_STEP) - (a.blockingStep === ADVISOR_STEP)
      || new Date(b.lastUpdate || 0) - new Date(a.lastUpdate || 0))
    .slice(0, STUDENT_PREVIEW), [students]);

  if (students.length === 0) return null;
  return (
    <section className="case-attention" aria-labelledby="advisor-preview-title">
      <header className="offering-status-header">
        <h2 className="record-heading" id="advisor-preview-title">Your students</h2>
        <span className="record-muted advisor-small">{students.length} {plural(students.length, 'student', 'students')}</span>
      </header>
      <div className="record-scroll">
        <table className="record-table advisor-table">
          <caption className="sr-only">Your assigned advising students, those waiting on you first</caption>
          <thead>
            <tr>
              <th scope="col">Student</th>
              <th scope="col">Workflow status</th>
              <th scope="col">Blocking step</th>
              <th scope="col">Last update</th>
            </tr>
          </thead>
          <tbody>
            {preview.map((s) => (
              <tr key={s.id}>
                <td>
                  <Link className="case-student" to={`/students/${s.id}`}>{s.fullName}</Link>
                  <span className="record-muted advisor-id">{s.studentId}</span>
                </td>
                <td>{labelFor(WORKFLOW_STATUS_LABELS, s.workflowStatus)}</td>
                <td className={s.blockingStep === ADVISOR_STEP ? 'advisor-on-you' : undefined}>{labelFor(BLOCKING_STEP_LABELS, s.blockingStep)}</td>
                <td className="record-muted">{s.lastUpdate ? formatDay(s.lastUpdate) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {students.length > STUDENT_PREVIEW && (
        <Link className="record-action" to={mine}>All {students.length} assigned students <ArrowRight size={16} aria-hidden="true" /></Link>
      )}
    </section>
  );
}

export function QuickAccess({ links }) {
  return (
    <section className="offering-status advisor-side" aria-labelledby="advisor-quick-title">
      <header className="offering-status-header">
        <h2 className="record-heading" id="advisor-quick-title">Quick access</h2>
      </header>
      <ul>
        {links.map(({ to, label, hint }) => (
          <li key={to}>
            <Link className="offering-status-row advisor-row-link" to={to}>
              <span>
                <span className="advisor-pending-label">{label}</span>
                <span className="advisor-pending-state">{hint}</span>
              </span>
              <ChevronRight size={16} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function useLoad(load, fallback) {
  const [state, setState] = useState({ loading: true });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    load()
      .then((value) => { if (active) setState({ value }); })
      .catch((error) => { if (active) setState(error?.response?.status === 404 ? { value: null } : { error: errorMessage(error, fallback) }); });
    return () => { active = false; };
  }, [load, fallback, attempt]);
  return { ...state, retry: () => { setState({ loading: true }); setAttempt((n) => n + 1); } };
}

const loadUnread = () => listMyNotifications({ unreadOnly: true, limit: 4 }).then((data) => data.notifications || []);

/** Req 5: the four newest unread notifications; each opens its own page (or the notifications list). */
export function UnreadMessages() {
  const { value: notifications, loading, error, retry } = useLoad(loadUnread, 'Unread messages could not be loaded.');
  return (
    <section className="offering-status advisor-side" aria-labelledby="advisor-unread-title">
      <header className="offering-status-header">
        <h2 className="record-heading" id="advisor-unread-title">Unread messages</h2>
        <Link className="record-action" to="/notifications">View all</Link>
      </header>
      <PanelStatus loading={loading} error={error} onRetry={retry} loadingText="Loading messages…" />
      {notifications && (notifications.length === 0 ? (
        <p className="record-muted advisor-small">No unread messages.</p>
      ) : (
        <ul className="advisor-messages">
          {notifications.map((n) => (
            <li key={n.id}>
              <Link to={n.link?.startsWith('/') ? n.link : '/notifications'}>
                <span className="sr-only">Unread: </span>
                <strong>{n.title}</strong>
                <span>{n.message}</span>
              </Link>
            </li>
          ))}
        </ul>
      ))}
    </section>
  );
}

const loadSlot = () => scheduleApi.getUpcomingSlots().then((data) => data?.slot || null);

export function UpcomingSlot() {
  const { value: slot, loading, error, retry } = useLoad(loadSlot, 'The upcoming slot could not be loaded.');
  return (
    <section className="offering-status advisor-side" aria-labelledby="advisor-slot-title">
      <header className="offering-status-header">
        <h2 className="record-heading" id="advisor-slot-title">Upcoming slot</h2>
      </header>
      <PanelStatus loading={loading} error={error} onRetry={retry} loadingText="Finding your next slot…" />
      {!loading && !error && (!slot ? (
        <p className="record-muted advisor-small">No upcoming slots are scheduled.</p>
      ) : (
        <div className="advisor-slot">
          <p className="advisor-pending-label">{slot.courseCode ? `${slot.courseCode} · ` : ''}{slot.courseName || slot.label || 'Scheduled slot'}</p>
          {slot.type && <p className="advisor-slot-type">{slot.type}{slot.label && slot.label !== slot.type ? ` · ${slot.label}` : ''}</p>}
          <dl>
            <div><Clock3 size={16} aria-hidden="true" /><dt className="sr-only">Time</dt><dd>{slot.day} · {slot.startTime}{slot.endTime ? `–${slot.endTime}` : ''}</dd></div>
            {slot.room && <div><MapPin size={16} aria-hidden="true" /><dt className="sr-only">Location</dt><dd>{slot.room}</dd></div>}
          </dl>
        </div>
      ))}
    </section>
  );
}
