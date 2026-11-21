// Coordinator home: what is waiting for a decision (the most important part), students who need attention,
// and quick access to the coordinator's main pages.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, CheckCircle2, ChevronRight, History, LayoutTemplate, Plus, ReceiptText, RefreshCw, UserCheck, UserX, UsersRound, Inbox, PlayCircle, Hourglass,
} from 'lucide-react';
import { workflowDashboardApi } from '../../api/workflowDashboardApi';
import { termApi } from '../../api/termApi';
import useAuth from '../../context/useAuth';
import useCoordinatorRequestCounts from '../../hooks/useCoordinatorRequestCounts';
import { COORDINATOR_REQUEST_TYPES, requestsPath } from '../../constants/coordinatorRequests';
import { WORKFLOW_STATUS_LABELS } from '../../constants/student';
import { formatDeadline } from '../../constants/terms';
import Alert from '../../components/ui/Alert';
import Button from '../../components/ui/Button';
import errorMessage from '../../utils/errorMessage';

// Blocking steps that wait on a Coordinator decision.
const COORDINATOR_STEPS = ['slot_change_decision', 'mandatory_removal_decision', 'extra_hours_decision'];

const QUICK_LINKS = [
  { to: '/coordinator/requests', label: 'Requests', hint: 'Approve or reject', icon: Inbox },
  { to: '/students', label: 'Students', hint: 'Search and open records', icon: UsersRound },
  { to: '/coordinator/advisors', label: 'Advisors', hint: 'Advising membership', icon: UserCheck },
  { to: '/coordinator/templates', label: 'Schedule templates', hint: 'Study-group timetables', icon: LayoutTemplate },
  { to: '/coordinator/templates/new', label: 'New template', hint: 'Build a group schedule', icon: Plus },
  { to: '/financial-records', label: 'Financial records', hint: 'Payments and charges', icon: ReceiptText },
  { to: '/schedule-activity', label: 'Schedule activity', hint: 'Processing history', icon: History },
];

function PendingWorkPanel({ counts, loading }) {
  const known = COORDINATOR_REQUEST_TYPES.map((t) => counts[t.key]).filter((c) => typeof c === 'number');
  const total = known.reduce((sum, c) => sum + c, 0);

  return (
    <section aria-labelledby="pending-work-heading" className="rounded-2xl bg-indigo-600 p-5 text-white shadow-sm sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="pending-work-heading" className="text-sm font-semibold uppercase tracking-wide text-indigo-200">Pending work</h2>
          <p className="mt-1 text-2xl font-bold">
            {loading ? 'Counting requests…' : total > 0
              ? `${total} request${total === 1 ? '' : 's'} waiting for your decision`
              : 'Nothing is waiting for your decision'}
          </p>
        </div>
        <Link to="/coordinator/requests" className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-indigo-700 transition-colors hover:bg-indigo-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-indigo-600">
          Open requests <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {COORDINATOR_REQUEST_TYPES.map(({ key, label, icon: Icon }) => {
          const count = counts[key];
          const waiting = count > 0;
          return (
            <li key={key}>
              <Link
                to={requestsPath(key)}
                className="flex h-full flex-col rounded-xl bg-white/10 p-4 text-white transition-colors hover:bg-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <span className="flex items-center justify-between">
                  <Icon className="h-5 w-5 text-indigo-200" aria-hidden="true" />
                  {waiting && <span className="rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">Needs review</span>}
                </span>
                <span className="mt-3 text-3xl font-bold tabular-nums">{loading ? '…' : count ?? '—'}</span>
                <span className="text-sm font-semibold text-indigo-100">{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function AttentionRow({ to, icon: Icon, count, text, tone }) {
  if (!count) return null;
  return (
    <li>
      <Link to={to} className="flex items-center gap-3 rounded-xl px-3 py-3 transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
        <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${tone}`}><Icon className="h-5 w-5" aria-hidden="true" /></span>
        <span className="flex-1 text-sm text-gray-700"><b className="tabular-nums text-gray-900">{count}</b> {text}</span>
        <ChevronRight className="h-4 w-4 text-gray-400" aria-hidden="true" />
      </Link>
    </li>
  );
}

function StudentsCard({ students, loading, error, onRetry }) {
  const summary = useMemo(() => {
    const advising = students.filter((s) => s.studentType === 'advising');
    const byStatus = {};
    students.forEach((s) => { byStatus[s.workflowStatus] = (byStatus[s.workflowStatus] || 0) + 1; });
    return {
      noAdvisor: advising.filter((s) => !s.assignedAdvisor).length,
      readyToProcess: students.filter((s) => s.workflowStatus === 'ready_to_process').length,
      waitingOnYou: students.filter((s) => COORDINATOR_STEPS.includes(s.blockingStep)).length,
      byStatus: Object.entries(byStatus).sort((a, b) => b[1] - a[1]),
    };
  }, [students]);

  const nothing = !summary.noAdvisor && !summary.readyToProcess && !summary.waitingOnYou;

  return (
    <section aria-labelledby="students-heading" className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm lg:col-span-2">
      <div className="flex items-center justify-between gap-3">
        <h2 id="students-heading" className="text-lg font-bold text-gray-900">Students needing attention</h2>
        <Link to="/coordinator/pending-work" className="text-sm font-semibold text-indigo-600 hover:text-indigo-500">Full pending-work queue</Link>
      </div>

      {loading && <div className="mt-4 space-y-2" role="status" aria-label="Loading students">{[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-gray-100" />)}</div>}
      {!loading && error && (
        <div className="mt-4 space-y-3"><Alert>{error}</Alert><Button size="sm" variant="secondary" icon={RefreshCw} onClick={onRetry}>Try again</Button></div>
      )}

      {!loading && !error && (
        <>
          {nothing ? (
            <p className="mt-4 flex items-center gap-2 rounded-xl bg-green-50 px-3 py-3 text-sm text-green-800">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" /> No student is waiting on you right now.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-gray-100">
              <AttentionRow to="/coordinator/pending-work" icon={Hourglass} count={summary.waitingOnYou} tone="bg-red-50 text-red-700"
                text={`student${summary.waitingOnYou === 1 ? ' is' : 's are'} blocked until you decide on a request`} />
              <AttentionRow to="/students?status=ready_to_process" icon={PlayCircle} count={summary.readyToProcess} tone="bg-amber-50 text-amber-700"
                text={`schedule${summary.readyToProcess === 1 ? ' is' : 's are'} ready to process`} />
              <AttentionRow to="/students?studentType=advising&advisor=unassigned" icon={UserX} count={summary.noAdvisor} tone="bg-indigo-50 text-indigo-700"
                text={`advising student${summary.noAdvisor === 1 ? ' has' : 's have'} no advisor`} />
            </ul>
          )}

          <h3 className="mt-5 text-sm font-semibold text-gray-700">Students by workflow stage</h3>
          <ul className="mt-2 flex flex-wrap gap-2">
            {summary.byStatus.map(([status, count]) => {
              const chip = 'inline-flex items-center gap-2 rounded-full border border-gray-200 bg-white px-3 py-1 text-sm text-gray-700';
              const content = <>{WORKFLOW_STATUS_LABELS[status] || 'No workflow yet'}<b className="tabular-nums text-indigo-700">{count}</b></>;
              return (
                <li key={status}>
                  {/* Students without a workflow status can't be filtered on, so that chip is plain text. */}
                  {WORKFLOW_STATUS_LABELS[status]
                    ? <Link to={`/students?status=${encodeURIComponent(status)}`} className={`${chip} transition-colors hover:border-indigo-300 hover:bg-indigo-50`}>{content}</Link>
                    : <span className={chip}>{content}</span>}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

function QuickAccess() {
  return (
    <section aria-labelledby="quick-heading" className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <h2 id="quick-heading" className="text-lg font-bold text-gray-900">Quick access</h2>
      <ul className="mt-3 space-y-1">
        {QUICK_LINKS.map(({ to, label, hint, icon: Icon }) => (
          <li key={to}>
            <Link to={to} className="group flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-indigo-50 text-indigo-700"><Icon className="h-5 w-5" aria-hidden="true" /></span>
              <span className="flex-1">
                <span className="block text-sm font-semibold text-gray-900">{label}</span>
                <span className="block text-xs text-gray-500">{hint}</span>
              </span>
              <ChevronRight className="h-4 w-4 text-gray-300 transition-colors group-hover:text-gray-500" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function CoordinatorDashboardPage() {
  const { user } = useAuth();
  const [refresh, setRefresh] = useState(0);
  const { counts, loading: countsLoading } = useCoordinatorRequestCounts(refresh);
  const [students, setStudents] = useState([]);
  const [studentsLoading, setStudentsLoading] = useState(true);
  const [studentsError, setStudentsError] = useState(null);
  const [term, setTerm] = useState(null);

  useEffect(() => {
    let active = true;
    workflowDashboardApi.get()
      .then((data) => { if (active) { setStudents(data?.data || []); setStudentsError(null); } })
      .catch((err) => { if (active) setStudentsError(errorMessage(err, 'Could not load students.')); })
      .finally(() => { if (active) setStudentsLoading(false); });
    termApi.getCurrent().then((t) => { if (active) setTerm(t); }).catch(() => {}); // the term line is a nice-to-have
    return () => { active = false; };
  }, [refresh]);

  const reload = () => { setStudentsLoading(true); setRefresh((n) => n + 1); };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Dashboard</h1>
          <p className="mt-1 text-gray-500">
            Welcome back, {user?.fullName}.
            {term && <> {term.name} · advising {term.advisingOpen ? 'closes' : 'closed'} {formatDeadline(term.advisingClosesAt)} · swaps {term.swapOpen ? 'close' : 'closed'} {formatDeadline(term.swapClosesAt)}</>}
          </p>
        </div>
        <Button variant="secondary" size="sm" icon={RefreshCw} onClick={reload} disabled={studentsLoading || countsLoading}>Refresh</Button>
      </div>

      <PendingWorkPanel counts={counts} loading={countsLoading} />

      <div className="grid gap-6 lg:grid-cols-3">
        <StudentsCard students={students} loading={studentsLoading} error={studentsError} onRetry={reload} />
        <QuickAccess />
      </div>
    </div>
  );
}
