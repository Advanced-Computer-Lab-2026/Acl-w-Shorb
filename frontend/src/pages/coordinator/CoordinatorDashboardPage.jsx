// Coordinator home: what is waiting for a decision (the most important part), students who need attention,
// and quick access to the coordinator's main pages. Sections sit on the page, separated by rules (no cards).
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, ChevronRight, Hourglass, PlayCircle, RefreshCw, UserX } from 'lucide-react';
import { workflowDashboardApi } from '../../api/workflowDashboardApi';
import { termApi } from '../../api/termApi';
import useCoordinatorRequestCounts from '../../hooks/useCoordinatorRequestCounts';
import { COORDINATOR_REQUEST_TYPES, requestsPath } from '../../constants/coordinatorRequests';
import { WORKFLOW_STATUS_LABELS } from '../../constants/student';
import { formatDay, formatDeadline } from '../../constants/terms';
import Alert from '../../components/ui/Alert';
import errorMessage from '../../utils/errorMessage';

// Normal students with no workflow yet have not been put in a study group (done from a schedule template, Req 30).
const NO_GROUP = 'no_group';

// Blocking steps that wait on a Coordinator decision.
const COORDINATOR_STEPS = ['slot_change_decision', 'mandatory_removal_decision', 'extra_hours_decision'];

const QUICK_LINKS = [
  { to: '/coordinator/requests', label: 'Requests', hint: 'Approve or reject' },
  { to: '/students', label: 'Students', hint: 'Search and open records' },
  { to: '/coordinator/advisors', label: 'Advisors', hint: 'Advising membership' },
  { to: '/coordinator/templates', label: 'Schedule templates', hint: 'Study-group timetables' },
  { to: '/coordinator/templates/new', label: 'New template', hint: 'Build a group schedule' },
  { to: '/financial-records', label: 'Financial records', hint: 'Payments and charges' },
  { to: '/schedule-activity', label: 'Schedule activity', hint: 'Processing history' },
];

const textLink = 'inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-indigo-600 underline decoration-1 underline-offset-4 hover:decoration-2';
const sectionTitle = 'font-serif text-2xl font-semibold leading-tight text-ink';

// "Closed 14 Oct 2026" or "Open until 14 Oct 2026, 23:59".
const deadlineText = (open, at) => (at ? (open ? `Open until ${formatDeadline(at)}` : `Closed ${formatDay(at)}`) : 'Not set');

function TermFacts({ term }) {
  if (!term) return null;
  const facts = [
    ['Term', term.name],
    ['Advising', deadlineText(term.advisingOpen, term.advisingClosesAt)],
    ['Schedule swaps', deadlineText(term.swapOpen, term.swapClosesAt)],
  ];
  return (
    <dl className="mt-3 flex flex-wrap gap-x-10 gap-y-2">
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt className="text-sm text-muted">{label}</dt>
          <dd className="mt-0.5 text-base font-semibold text-indigo-600">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function PendingWork({ counts, loading }) {
  const known = COORDINATOR_REQUEST_TYPES.map((t) => counts[t.key]).filter((c) => typeof c === 'number');
  const total = known.reduce((sum, c) => sum + c, 0);

  return (
    <section aria-labelledby="pending-work-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="pending-work-heading" className={sectionTitle}>Pending work</h2>
        <Link to="/coordinator/requests" className={textLink.replace('min-h-11 ', '')}>View all requests <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
      </div>
      <p className="mt-0.5 text-muted">
        {loading ? 'Counting requests…' : total > 0
          ? `${total} request${total === 1 ? ' is' : 's are'} waiting for your decision.`
          : 'Nothing is waiting for your decision.'}
      </p>

      {/* A framed five-column grid: every column reads label, number, status in the same place. */}
      <ul className="mt-5 grid grid-cols-1 divide-y divide-rule border border-t-4 border-rule border-t-indigo-600 sm:grid-cols-5 sm:divide-x sm:divide-y-0">
        {COORDINATOR_REQUEST_TYPES.map(({ key, label, icon: Icon }) => {
          const count = counts[key];
          const waiting = count > 0;
          return (
            <li key={key}>
              <Link to={requestsPath(key)} className="flex h-full flex-col p-5 transition-colors hover:bg-white focus:outline-none focus-visible:bg-white">
                <span className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <Icon className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />{label}
                </span>
                <span className="mt-3 block font-serif text-5xl font-semibold leading-none tabular-nums text-indigo-600">{loading ? '…' : count ?? '—'}</span>
                <span className={`mt-3 flex items-center gap-1.5 text-xs font-semibold ${waiting ? 'text-indigo-600' : 'text-muted'}`}>
                  {waiting && <span className="size-1.5 rounded-full bg-indigo-600" aria-hidden="true" />}
                  {waiting ? 'Needs review' : 'Nothing waiting'}
                </span>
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
      <Link to={to} className="flex items-center gap-3 py-3.5 transition-colors hover:bg-white focus:outline-none focus-visible:bg-white">
        <Icon className={`h-5 w-5 shrink-0 ${tone}`} aria-hidden="true" />
        <span className="flex-1 text-sm text-ink"><b className="tabular-nums text-ink">{count}</b> {text}</span>
        <ChevronRight className="h-4 w-4 text-gray-400" aria-hidden="true" />
      </Link>
    </li>
  );
}

function StudentsSection({ students, loading, error, onRetry }) {
  const summary = useMemo(() => {
    const advising = students.filter((s) => s.studentType === 'advising');
    const byStatus = {};
    students.forEach((s) => {
      const stage = s.workflowStatus || (s.studentType === 'advising' ? 'not_started' : NO_GROUP);
      byStatus[stage] = (byStatus[stage] || 0) + 1;
    });
    return {
      noAdvisor: advising.filter((s) => !s.assignedAdvisor).length,
      readyToProcess: students.filter((s) => s.workflowStatus === 'ready_to_process').length,
      waitingOnYou: students.filter((s) => COORDINATOR_STEPS.includes(s.blockingStep)).length,
      byStatus: Object.entries(byStatus).sort((a, b) => b[1] - a[1]),
    };
  }, [students]);

  const nothing = !summary.noAdvisor && !summary.readyToProcess && !summary.waitingOnYou;

  return (
    <section aria-labelledby="students-heading" className="lg:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule pb-3">
        <h2 id="students-heading" className={sectionTitle}>Students needing attention</h2>
        <Link to="/coordinator/pending-work" className={textLink}>Full pending-work queue</Link>
      </div>

      {loading && <div className="mt-3 space-y-2" role="status" aria-label="Loading students">{[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse bg-gray-200/70" />)}</div>}
      {!loading && error && (
        <div className="mt-4 space-y-3">
          <Alert>{error}</Alert>
          <button type="button" onClick={onRetry} className={textLink}><RefreshCw className="h-4 w-4" aria-hidden="true" />Try again</button>
        </div>
      )}

      {!loading && !error && (
        <>
          {nothing ? (
            <p className="flex items-center gap-2 py-4 text-sm text-green-800">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" /> No student is waiting on you right now.
            </p>
          ) : (
            <ul className="divide-y divide-rule border-b border-rule">
              <AttentionRow to="/coordinator/pending-work" icon={Hourglass} count={summary.waitingOnYou} tone="text-indigo-600"
                text={`student${summary.waitingOnYou === 1 ? ' is' : 's are'} blocked until you decide on a request`} />
              <AttentionRow to="/students?status=ready_to_process" icon={PlayCircle} count={summary.readyToProcess} tone="text-amber-700"
                text={`schedule${summary.readyToProcess === 1 ? ' is' : 's are'} ready to process`} />
              <AttentionRow to="/students?studentType=advising&advisor=unassigned" icon={UserX} count={summary.noAdvisor} tone="text-indigo-600"
                text={`advising student${summary.noAdvisor === 1 ? ' has' : 's have'} no advisor`} />
            </ul>
          )}

          <h3 className="mt-8 text-sm font-semibold text-ink">Students by workflow stage</h3>
          <ul className="mt-2 grid gap-x-8 sm:grid-cols-2 xl:grid-cols-3">
            {summary.byStatus.map(([status, count]) => {
              const row = 'flex items-baseline justify-between gap-3 border-b border-rule py-2 text-sm';
              const noGroup = status === NO_GROUP;
              const to = noGroup ? '/coordinator/templates' : `/students?status=${encodeURIComponent(status)}`;
              return (
                <li key={status}>
                  <Link to={to} title={noGroup ? 'Assign them to a study group from a schedule template' : undefined} className={`${row} transition-colors hover:border-indigo-600 hover:text-indigo-700`}>
                    <span className="text-ink">{noGroup ? 'Not assigned to a group' : WORKFLOW_STATUS_LABELS[status] || status}</span>
                    <b className="tabular-nums text-ink">{count}</b>
                  </Link>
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
    <section aria-labelledby="quick-heading">
      {/* Same 44px header row as "Students needing attention" so the two columns line up. */}
      <div className="border-b border-rule pb-3">
        <h2 id="quick-heading" className={`${sectionTitle} flex min-h-11 items-center`}>Quick access</h2>
      </div>
      <ul className="divide-y divide-rule border-b border-rule">
        {QUICK_LINKS.map(({ to, label, hint }) => (
          <li key={to}>
            <Link to={to} className="group flex items-center gap-3 py-3 transition-colors hover:bg-white focus:outline-none focus-visible:bg-white">
              <span className="flex-1">
                <span className="block text-sm font-semibold text-ink group-hover:text-indigo-700">{label}</span>
                <span className="block text-xs text-muted">{hint}</span>
              </span>
              <ChevronRight className="h-4 w-4 text-gray-300 transition-colors group-hover:text-indigo-600" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function CoordinatorDashboardPage() {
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
    termApi.getCurrent().then((t) => { if (active) setTerm(t); }).catch(() => {}); // the term facts are a nice-to-have
    return () => { active = false; };
  }, [refresh]);

  const reload = () => { setStudentsLoading(true); setRefresh((n) => n + 1); };
  const busy = studentsLoading || countsLoading;

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-5">
        <div>
          <h1 className="font-serif text-4xl font-semibold text-ink">Dashboard</h1>
          <TermFacts term={term} />
        </div>
        <button type="button" onClick={reload} disabled={busy} className={`${textLink} disabled:opacity-50`}>
          <RefreshCw className={`h-4 w-4 ${busy ? 'motion-safe:animate-spin' : ''}`} aria-hidden="true" />Refresh
        </button>
      </header>

      <PendingWork counts={counts} loading={countsLoading} />

      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-3">
        <StudentsSection students={students} loading={studentsLoading} error={studentsError} onRetry={reload} />
        <QuickAccess />
      </div>
    </div>
  );
}
