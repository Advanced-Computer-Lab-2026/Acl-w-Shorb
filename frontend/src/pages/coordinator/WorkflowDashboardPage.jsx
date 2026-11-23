import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ClipboardList, Filter, Loader2, RefreshCw, UsersRound } from 'lucide-react';
import { Link } from 'react-router-dom';
import { workflowDashboardApi } from '../../api/workflowDashboardApi';
import StatusBadge from '../../components/student/StatusBadge';
import Button from '../../components/ui/Button';
import EmptyState from '../../components/ui/EmptyState';
import { BLOCKING_STEP_LABELS, PENDING_REQUEST_LABELS, labelFor } from '../../constants/student';
import errorMessage from '../../utils/errorMessage';

const GROUP_LABELS = {
  studentType: { normal: 'Normal students', advising: 'Advising students' },
  requestType: PENDING_REQUEST_LABELS,
};

const AWAITING_LABELS = {
  student: 'Awaiting student',
  coordinator: 'Awaiting Coordinator',
  advisor_or_coordinator: 'Awaiting Advisor or Coordinator',
  swap_partner: 'Awaiting swap partner',
};

const formatDate = (value) => value
  ? new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  : 'No activity recorded';

const GroupSummary = ({ title, groups, labels }) => (
  <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm" aria-labelledby={`${title}-heading`}>
    <div className="flex items-center justify-between gap-3">
      <h2 id={`${title}-heading`} className="text-sm font-bold uppercase tracking-wide text-gray-700">{title}</h2>
      <span className="text-xs text-gray-500">{new Set(Object.values(groups).flat().map((student) => student.id)).size} students</span>
    </div>
    <div className="mt-4 space-y-3">
      {Object.entries(groups).length === 0 ? (
        <p className="text-sm text-gray-500">Nothing is waiting in this group.</p>
      ) : Object.entries(groups).map(([key, students]) => (
        <div key={key} className="flex items-center justify-between gap-3 border-b border-gray-100 pb-3 last:border-0 last:pb-0">
          <span className="text-sm text-gray-700">{labels[key] || key}</span>
          <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-sm font-bold tabular-nums text-indigo-700">{students.length}</span>
        </div>
      ))}
    </div>
  </section>
);

function DashboardRow({ student }) {
  const requests = student.requests || [];
  const slotChangesUrl = `/slot-change-requests?${new URLSearchParams({ student: student.id, search: student.studentId, status: 'pending' })}`;
  return (
    <tr className="align-top transition-colors hover:bg-indigo-50/50">
      <td className="min-w-[15rem] px-4 py-4">
        <Link to={`/students/${student.id}`} className="rounded text-sm font-semibold text-indigo-900 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600">
          {student.fullName}
        </Link>
        <p className="font-mono text-xs text-gray-600">{student.studentId}</p>
        <p className="truncate text-xs text-gray-500" title={student.email}>{student.email}</p>
      </td>
      <td className="whitespace-nowrap px-4 py-4">
        <p className="text-sm capitalize text-gray-900">{student.studentType} student</p>
        <p className="text-xs text-gray-500">{student.major} · Semester {student.currentSemester ?? '—'}</p>
      </td>
      <td className="min-w-[10rem] px-4 py-4">
        <p className="text-sm font-medium text-gray-900">{student.assignedAdvisor?.fullName || 'Unassigned'}</p>
        {student.assignedAdvisor?.email && <p className="truncate text-xs text-gray-500">{student.assignedAdvisor.email}</p>}
      </td>
      <td className="min-w-[14rem] px-4 py-4">
        <StatusBadge status={student.workflowStatus} />
        <p className="mt-2 text-xs text-gray-600">
          <span className="font-semibold text-gray-800">Blocking step:</span>{' '}
          {labelFor(BLOCKING_STEP_LABELS, student.blockingStep)}
        </p>
        {student.processingReadiness && (student.processingReadiness.ready
          ? <p className="mt-2 text-xs font-semibold text-emerald-800">Ready to process</p>
          : <div className="mt-2 text-xs text-gray-700">
              <p className="font-semibold">Processing blockers</p>
              <ul className="mt-1 list-disc space-y-1 pl-4">
                {student.processingReadiness.problems.map((problem) => <li key={problem}>{problem}</li>)}
              </ul>
            </div>)}
      </td>
      <td className="min-w-[18rem] px-4 py-4">
        {!student.requestsAwaitingAction?.length && <p className="mb-2 text-sm text-gray-500">No request awaiting action</p>}
        {requests.length ? (
          <div className="space-y-2">
            {requests.map((request) => (
              <div key={`${request.type}-${request.id}`} className="text-xs leading-5 text-gray-700">
                {request.type === 'slot_change'
                  ? <Link to={slotChangesUrl} className="rounded font-semibold text-indigo-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500">Slot change<span className="sr-only"> for {student.fullName}</span></Link>
                  : <span className="font-semibold">{labelFor(PENDING_REQUEST_LABELS, request.type)}</span>}
                <span className="ml-2">{labelFor({}, request.status)}</span>
                {request.awaitingRole && <div>{AWAITING_LABELS[request.awaitingRole]}</div>}
              </div>
            ))}
          </div>
        ) : null}
      </td>
      <td className="whitespace-nowrap px-4 py-4 text-xs text-gray-500">{formatDate(student.lastUpdate)}</td>
    </tr>
  );
}

export default function WorkflowDashboardPage() {
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [studentType, setStudentType] = useState('');
  const [requestType, setRequestType] = useState('');
  const [advisor, setAdvisor] = useState('');
  const [search, setSearch] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    async function fetchDashboard() {
      setLoading(true);
      setError(null);
      try {
        const result = await workflowDashboardApi.get();
        if (active) setDashboard(result);
      } catch (requestError) {
        if (active) setError(errorMessage(requestError, 'Could not load the pending-work dashboard.'));
      } finally {
        if (active) setLoading(false);
      }
    }
    fetchDashboard();
    return () => { active = false; };
  }, [revision]);

  const load = () => setRevision((value) => value + 1);

  const rows = useMemo(() => {
    const all = dashboard?.data || [];
    const query = search.trim().toLowerCase();
    return all.filter((student) => {
      const matchesSearch = !query || [student.fullName, student.studentId, student.email].some((value) => String(value || '').toLowerCase().includes(query));
      const matchesType = !studentType || student.studentType === studentType;
      const matchesRequest = !requestType || (student.requestTypes || []).includes(requestType);
      const matchesAdvisor = !advisor || String(student.assignedAdvisor?._id || '') === advisor;
      return matchesSearch && matchesType && matchesRequest && matchesAdvisor;
    });
  }, [advisor, dashboard, requestType, search, studentType]);

  const advisors = useMemo(() => {
    const unique = new Map();
    (dashboard?.data || []).forEach((student) => {
      if (student.assignedAdvisor?._id) unique.set(String(student.assignedAdvisor._id), student.assignedAdvisor);
    });
    return [...unique.values()].sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [dashboard]);

  if (loading && !dashboard) {
    return <div role="status" className="flex min-h-64 items-center justify-center gap-2 text-sm text-gray-600"><Loader2 className="h-5 w-5 animate-spin text-indigo-600" /> Loading pending work...</div>;
  }

  if (error && !dashboard) {
    return (
      <div role="alert" className="flex flex-col gap-4 rounded-2xl border border-red-200 bg-red-50 p-5 text-red-800 sm:flex-row sm:items-center">
        <div className="flex flex-1 items-start gap-3"><AlertCircle className="mt-0.5 h-5 w-5 shrink-0" /><p className="text-sm">{error}</p></div>
        <Button variant="secondary" icon={RefreshCw} onClick={load}>Try again</Button>
      </div>
    );
  }

  const groupedAdvisors = (dashboard?.grouped?.byAdvisor || {});
  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-gray-900">Pending work</h1>
          <p className="mt-2 max-w-2xl text-gray-600">See every student&apos;s system-derived workflow status, what is blocking progress, and who needs to act next.</p>
        </div>
        <Button variant="secondary" icon={RefreshCw} onClick={load} disabled={loading}>{loading ? 'Refreshing...' : 'Refresh'}</Button>
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}

      <div className="grid gap-4 md:grid-cols-3">
        <GroupSummary title="By student type" groups={dashboard?.grouped?.byStudentType || {}} labels={GROUP_LABELS.studentType} />
        <GroupSummary title="By request type" groups={dashboard?.grouped?.byRequestType || {}} labels={GROUP_LABELS.requestType} />
        <GroupSummary title="By advisor" groups={groupedAdvisors} labels={Object.fromEntries(advisors.map((item) => [String(item._id), item.fullName]))} />
      </div>

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm" aria-label="Pending-work students">
        <div className="space-y-4 border-b border-gray-100 p-4 sm:p-5">
          <div className="flex items-center gap-2"><ClipboardList className="h-5 w-5 text-indigo-700" /><h2 className="text-lg font-bold text-gray-900">Workflow queue</h2><span className="text-sm text-gray-500">({rows.length})</span></div>
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_repeat(3,minmax(10rem,14rem))]">
            <label className="sr-only" htmlFor="workflow-search">Search pending work</label>
            <input id="workflow-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by student ID, name or email" className="rounded-xl border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200" />
            <label className="relative"><span className="sr-only">Student type</span><select value={studentType} onChange={(event) => setStudentType(event.target.value)} className="w-full appearance-none rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm"><option value="">All student types</option><option value="normal">Normal students</option><option value="advising">Advising students</option></select></label>
            <label className="relative"><span className="sr-only">Request type</span><select value={requestType} onChange={(event) => setRequestType(event.target.value)} className="w-full appearance-none rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm"><option value="">All request types</option>{Object.entries(PENDING_REQUEST_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <label className="relative"><span className="sr-only">Advisor</span><select value={advisor} onChange={(event) => setAdvisor(event.target.value)} className="w-full appearance-none rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm"><option value="">All advisors</option>{advisors.map((item) => <option key={item._id} value={item._id}>{item.fullName}</option>)}</select></label>
          </div>
          <p className="flex items-center gap-2 text-sm text-gray-500"><Filter className="h-4 w-4" /> {rows.length} of {dashboard?.count || 0} students shown</p>
        </div>
        <div className="overflow-x-auto">
          {rows.length ? (
            <table className="min-w-[1100px] divide-y divide-gray-200">
              <caption className="sr-only">Students and their current workflow blockers</caption>
              <thead className="bg-indigo-900 text-left text-xs font-semibold uppercase tracking-wider text-white"><tr><th className="px-4 py-3">Student</th><th className="px-4 py-3">Programme</th><th className="px-4 py-3">Advisor</th><th className="px-4 py-3">Workflow</th><th className="px-4 py-3">Requests</th><th className="px-4 py-3">Last update</th></tr></thead>
              <tbody className="divide-y divide-gray-100">{rows.map((student) => <DashboardRow key={student.id} student={student} />)}</tbody>
            </table>
          ) : <div className="p-6"><EmptyState icon={UsersRound} title="No pending-work records match" description="Try clearing one of the filters or searching for a different student." /></div>}
        </div>
      </section>
    </div>
  );
}
