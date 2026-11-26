// Coordinator home: what is waiting for a decision (the most important part), students who need attention,
// and quick access to the coordinator's main pages. Sections sit on the page, separated by rules (no cards).
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Hourglass, PlayCircle, RefreshCw, UserX } from 'lucide-react';
import { workflowDashboardApi } from '../../api/workflowDashboardApi';
import { termApi } from '../../api/termApi';
import useCoordinatorRequestCounts from '../../hooks/useCoordinatorRequestCounts';
import { COORDINATOR_REQUEST_TYPES, requestsPath } from '../../constants/coordinatorRequests';
import { STUDENT_TYPES, WORKFLOW_STATUS_LABELS } from '../../constants/student';
import { COORDINATOR_STEPS, WORKFLOW_STATUS } from '../../constants/workflow';
import { textLinkClass } from '../../components/ui/oxford';
import { AttentionRow, PendingGrid, QuickAccess, StageList, StudentsPanel, TermFacts } from '../../components/dashboard/DashboardParts';
import errorMessage from '../../utils/errorMessage';

// Normal students with no workflow yet have not been put in a study group (done from a schedule template, Req 30).
const NO_GROUP = 'no_group';

const QUICK_LINKS = [
  { to: '/coordinator/requests', label: 'Requests', hint: 'Approve or reject' },
  { to: '/students', label: 'Students', hint: 'Search and open records' },
  { to: '/coordinator/advisors', label: 'Advisors', hint: 'Advising membership' },
  { to: '/coordinator/templates', label: 'Schedule templates', hint: 'Study-group timetables' },
  { to: '/coordinator/templates/new', label: 'New template', hint: 'Build a group schedule' },
  { to: '/financial-records', label: 'Financial records', hint: 'Payments and charges' },
  { to: '/schedule-activity', label: 'Schedule activity', hint: 'Processing history' },
];

function PendingWork({ counts, loading }) {
  const known = COORDINATOR_REQUEST_TYPES.map((t) => counts[t.key]).filter((c) => typeof c === 'number');
  const total = known.reduce((sum, c) => sum + c, 0);
  const items = COORDINATOR_REQUEST_TYPES.map(({ key, label, icon }) => ({
    key, label, icon, to: requestsPath(key), count: counts[key],
    statusText: counts[key] > 0 ? 'Needs review' : 'Nothing waiting', highlight: counts[key] > 0,
  }));
  return (
    <PendingGrid
      items={items}
      loading={loading}
      action={<Link to="/coordinator/requests" className={textLinkClass.replace('min-h-11 ', '')}>View all requests <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>}
      summary={loading ? 'Counting requests…' : total > 0
        ? `${total} request${total === 1 ? ' is' : 's are'} waiting for your decision.`
        : 'Nothing is waiting for your decision.'}
    />
  );
}

function StudentsSection({ students, loading, error, onRetry }) {
  const summary = useMemo(() => {
    const advising = students.filter((s) => s.studentType === STUDENT_TYPES.ADVISING);
    const byStatus = {};
    students.forEach((s) => {
      const stage = s.workflowStatus || (s.studentType === STUDENT_TYPES.ADVISING ? WORKFLOW_STATUS.NOT_STARTED : NO_GROUP);
      byStatus[stage] = (byStatus[stage] || 0) + 1;
    });
    return {
      noAdvisor: advising.filter((s) => !s.assignedAdvisor).length,
      readyToProcess: students.filter((s) => s.workflowStatus === WORKFLOW_STATUS.READY_TO_PROCESS).length,
      waitingOnYou: students.filter((s) => COORDINATOR_STEPS.includes(s.blockingStep)).length,
      byStatus: Object.entries(byStatus).sort((a, b) => b[1] - a[1]),
    };
  }, [students]);

  const nothing = !summary.noAdvisor && !summary.readyToProcess && !summary.waitingOnYou;

  return (
    <StudentsPanel
      link={<Link to="/coordinator/pending-work" className={textLinkClass}>Full pending-work queue</Link>}
      loading={loading} error={error} onRetry={onRetry}
    >
      {nothing ? (
        <p className="flex items-center gap-2 py-4 text-sm text-green-800">
          <CheckCircle2 className="h-5 w-5" aria-hidden="true" /> No student is waiting on you right now.
        </p>
      ) : (
        <ul className="divide-y divide-rule border-b border-rule">
          <AttentionRow to="/coordinator/pending-work" icon={Hourglass} count={summary.waitingOnYou} tone="text-indigo-600"
            text={`student${summary.waitingOnYou === 1 ? ' is' : 's are'} blocked until you decide on a request`} />
          <AttentionRow to={`/students?status=${WORKFLOW_STATUS.READY_TO_PROCESS}`} icon={PlayCircle} count={summary.readyToProcess} tone="text-amber-700"
            text={`schedule${summary.readyToProcess === 1 ? ' is' : 's are'} ready to process`} />
          <AttentionRow to="/students?studentType=advising&advisor=unassigned" icon={UserX} count={summary.noAdvisor} tone="text-indigo-600"
            text={`advising student${summary.noAdvisor === 1 ? ' has' : 's have'} no advisor`} />
        </ul>
      )}

      <h3 className="mt-8 text-sm font-semibold text-ink">Students by workflow stage</h3>
      <StageList items={summary.byStatus.map(([status, count]) => {
        const noGroup = status === NO_GROUP;
        return {
          key: status, count,
          to: noGroup ? '/coordinator/templates' : `/students?status=${encodeURIComponent(status)}`,
          label: noGroup ? 'Not assigned to a group' : WORKFLOW_STATUS_LABELS[status] || status,
          title: noGroup ? 'Assign them to a study group from a schedule template' : undefined,
        };
      })} />
    </StudentsPanel>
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
        <button type="button" onClick={reload} disabled={busy} className={`${textLinkClass} disabled:opacity-50`}>
          <RefreshCw className={`h-4 w-4 ${busy ? 'motion-safe:animate-spin' : ''}`} aria-hidden="true" />Refresh
        </button>
      </header>

      <PendingWork counts={counts} loading={countsLoading} />

      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-3">
        <StudentsSection students={students} loading={studentsLoading} error={studentsError} onRetry={reload} />
        <QuickAccess links={QUICK_LINKS} />
      </div>
    </div>
  );
}
