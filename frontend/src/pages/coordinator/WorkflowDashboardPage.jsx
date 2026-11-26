// Req 122: pending-work dashboard (Coordinator). Every student's system-derived workflow status, blocking step and
// requests awaiting action, grouped by student type, request type and Advisor. Same look as the student directory.
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { workflowDashboardApi } from '../../api/workflowDashboardApi';
import { FilterBar, FilterSelect, Pager, StatusFilter, StatusText } from '../../components/requests/RequestList';
import { secondaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import { BLOCKING_STEP_LABELS, PENDING_REQUEST_LABELS, WORKFLOW_STATUS_LABELS, labelFor } from '../../constants/student';
import errorMessage from '../../utils/errorMessage';

const GROUP_LABELS = {
  studentType: { normal: 'Normal students', advising: 'Advising students' },
  requestType: PENDING_REQUEST_LABELS,
};
const TYPES = [{ value: 'all', label: 'All students' }, { value: 'advising', label: 'Advising students' }, { value: 'normal', label: 'Normal students' }];
const REQUEST_OPTIONS = Object.entries(PENDING_REQUEST_LABELS).map(([value, label]) => ({ value, label }));

const AWAITING_LABELS = {
  student: 'Awaiting student',
  coordinator: 'Awaiting Coordinator',
  advisor_or_coordinator: 'Awaiting Advisor or Coordinator',
  swap_partner: 'Awaiting swap partner',
};

const formatDate = (value) => value
  ? new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  : 'No activity recorded';

const th = 'px-3 py-3 text-left text-sm font-semibold text-indigo-600 first:pl-1 last:pr-1';
const td = 'px-3 py-4 align-top first:pl-1 last:pr-1';

// One grouping as a ruled list of figures: label left, number right.
const GroupSummary = ({ title, groups, labels }) => (
  <section aria-labelledby={`${title}-heading`} className="min-w-0 p-5">
    <div className="flex items-baseline justify-between gap-3">
      <h2 id={`${title}-heading`} className="text-sm font-semibold text-ink">{title}</h2>
      <span className="text-sm text-muted">{new Set(Object.values(groups).flat().map((student) => student.id)).size} students</span>
    </div>
    {Object.keys(groups).length === 0 ? (
      <p className="mt-3 text-sm text-muted">Nothing is waiting in this group.</p>
    ) : (
      <ul className="mt-3">
        {Object.entries(groups).map(([key, students]) => (
          <li key={key} className="flex items-baseline justify-between gap-3 border-b border-rule py-2 text-sm last:border-0">
            <span className="min-w-0 text-ink">{labels[key] || key}</span>
            <b className="font-serif text-2xl font-semibold tabular-nums text-indigo-600">{students.length}</b>
          </li>
        ))}
      </ul>
    )}
  </section>
);

function DashboardRow({ student }) {
  const requests = student.requests || [];
  const slotChangesUrl = `/slot-change-requests?${new URLSearchParams({ student: student.id, search: student.studentId, status: 'pending' })}`;
  return (
    <tr className="relative border-b border-rule transition-colors hover:bg-white focus-within:bg-white">
      <td className={`${td} min-w-[11rem]`}>
        {/* The name link stretches over the row, so the row opens the student's record. */}
        <Link to={`/students/${student.id}`} className="font-semibold text-ink after:absolute after:inset-0 after:content-[''] hover:underline hover:decoration-1 hover:underline-offset-4 focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-indigo-600">
          {student.fullName}
        </Link>
        <span className="relative z-10 mt-0.5 block w-fit select-text text-sm tabular-nums text-muted">{student.studentId}</span>
        {student.email && <span className="relative z-10 block max-w-[14rem] select-text truncate text-sm text-muted" title={student.email}>{student.email}</span>}
      </td>
      <td className={`${td} whitespace-nowrap text-ink`}>
        <span className="capitalize">{student.studentType} student</span>
        <span className="mt-0.5 block text-sm text-muted">{student.major} · Semester {student.currentSemester ?? '—'}</span>
      </td>
      <td className={`${td} min-w-[9rem] text-ink`}>
        {student.assignedAdvisor?.fullName || <span className="text-muted">Unassigned</span>}
        {student.assignedAdvisor?.email && <span className="block max-w-[14rem] truncate text-sm text-muted">{student.assignedAdvisor.email}</span>}
      </td>
      <td className={`${td} min-w-[13rem]`}>
        {student.workflowStatus
          ? <StatusText status={student.workflowStatus} label={labelFor(WORKFLOW_STATUS_LABELS, student.workflowStatus)} />
          : <span className="text-muted">No schedule yet</span>}
        <span className="mt-0.5 block text-sm text-muted">
          <span className="font-semibold text-ink">Blocking step:</span> {labelFor(BLOCKING_STEP_LABELS, student.blockingStep)}
        </span>
        {/* Req 81: what still stops the advising schedule from being processed. */}
        {student.processingReadiness && (student.processingReadiness.ready
          ? <span className="mt-1 block text-sm font-semibold text-ink">Ready to process</span>
          : (
            <div className="mt-1 text-sm text-muted">
              <p className="font-semibold text-ink">Processing blockers</p>
              <ul className="mt-0.5 list-disc space-y-0.5 pl-4">
                {student.processingReadiness.problems.map((problem) => <li key={problem}>{problem}</li>)}
              </ul>
            </div>
          ))}
      </td>
      <td className={`${td} min-w-[14rem]`}>
        {!student.requestsAwaitingAction?.length && <p className="text-muted">No request awaiting action</p>}
        {requests.length > 0 && (
          <ul className="space-y-1.5">
            {requests.map((request) => (
              <li key={`${request.type}-${request.id}`} className="text-sm">
                {request.type === 'slot_change'
                  ? <Link to={slotChangesUrl} className={`${textLinkClass} relative z-10 !min-h-0`}>Slot change<span className="sr-only"> for {student.fullName}</span></Link>
                  : <span className="font-semibold text-ink">{labelFor(PENDING_REQUEST_LABELS, request.type)}</span>}
                <span className="ml-2 text-muted">{labelFor({}, request.status)}</span>
                {request.awaitingRole && <span className="block text-muted">{AWAITING_LABELS[request.awaitingRole]}</span>}
              </li>
            ))}
          </ul>
        )}
      </td>
      <td className={`${td} whitespace-nowrap tabular-nums text-ink`}>{formatDate(student.lastUpdate)}</td>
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
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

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

  const advisorOptions = advisors.map((item) => ({ value: String(item._id), label: item.fullName }));
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageRows = rows.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const hasFilters = Boolean(search.trim() || studentType || requestType || advisor);
  const clearFilters = () => { setSearch(''); setStudentType(''); setRequestType(''); setAdvisor(''); setPage(1); };
  // Changing any filter returns to the first page.
  const change = (setter) => (value) => { setter(value); setPage(1); };
  const groupedAdvisors = dashboard?.grouped?.byAdvisor || {};

  return (
    <div className="space-y-6">
      <header className="space-y-4">
        <Link to="/coordinator" className={textLinkClass}><ArrowLeft aria-hidden="true" className="h-4 w-4" />Back to dashboard</Link>
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="font-serif text-4xl font-semibold text-ink">Pending work</h1>
            <p className="mt-2 max-w-2xl text-muted">See every student&apos;s system-derived workflow status, what is blocking progress, and who needs to act next.</p>
          </div>
          <button type="button" onClick={load} disabled={loading} className={secondaryButtonClass}>
            <RefreshCw aria-hidden="true" className={`h-4 w-4 ${loading ? 'motion-safe:animate-spin' : ''}`} />{loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </header>

      {error && dashboard && <p role="alert" className="border-y border-rule py-3 font-semibold text-maroon">{error}</p>}

      {!dashboard && error ? (
        <div role="alert" className="flex flex-wrap items-center gap-x-4 border-y border-rule py-4">
          <p className="font-semibold text-maroon">{error}</p>
          <button type="button" onClick={load} className={textLinkClass}>Try again</button>
        </div>
      ) : !dashboard ? (
        <div role="status" aria-label="Loading pending work" className="space-y-px border-t-2 border-indigo-600">
          {[0, 1, 2].map((row) => <div key={row} className="h-16 border-b border-rule bg-white/60 motion-safe:animate-pulse" />)}
          <span className="sr-only">Loading pending work...</span>
        </div>
      ) : (
        <>
          {/* Grouped counts: a framed row of three ruled lists of figures (same frame as the dashboard's pending-work grid). */}
          <div className="grid grid-cols-1 divide-y divide-rule border border-t-4 border-rule border-t-indigo-600 md:grid-cols-3 md:divide-x md:divide-y-0">
            <GroupSummary title="By student type" groups={dashboard.grouped?.byStudentType || {}} labels={GROUP_LABELS.studentType} />
            <GroupSummary title="By request type" groups={dashboard.grouped?.byRequestType || {}} labels={GROUP_LABELS.requestType} />
            <GroupSummary title="By advisor" groups={groupedAdvisors} labels={Object.fromEntries(advisors.map((item) => [String(item._id), item.fullName]))} />
          </div>

          <FilterBar
            statusBelow
            status={<StatusFilter label="Student type" options={TYPES} value={studentType || 'all'} onChange={(value) => change(setStudentType)(value === 'all' ? '' : value)} />}
            search={{ label: 'Search pending work', value: search, onChange: change(setSearch), maxLength: 200, placeholder: 'Search by student ID, name or email' }}
            advisor={{ value: advisor, onChange: change(setAdvisor), options: advisorOptions }}
            fields={<FilterSelect label="Request type" placeholder="All request types" value={requestType} options={REQUEST_OPTIONS} onChange={change(setRequestType)} />}
            canClear={hasFilters}
            onClear={clearFilters}
          />

          <div>
            <p role="status" className="mb-2 text-sm text-muted">{rows.length} of {dashboard.count || 0} students shown</p>
            <div className={`relative overflow-x-auto transition-opacity ${loading ? 'opacity-60' : ''}`}>
              <table aria-busy={loading} className="w-full min-w-[56rem] border-t-2 border-indigo-600 text-[15px]">
                <caption className="sr-only">Students and their current workflow blockers. Open a student&apos;s name to see their record.</caption>
                <thead>
                  <tr className="border-b border-[#75818a]">
                    <th scope="col" className={th}>Student</th>
                    <th scope="col" className={th}>Programme</th>
                    <th scope="col" className={th}>Advisor</th>
                    <th scope="col" className={th}>Workflow</th>
                    <th scope="col" className={th}>Requests</th>
                    <th scope="col" className={th}>Last update</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.length ? pageRows.map((student) => <DashboardRow key={student.id} student={student} />) : (
                    <tr className="border-b border-rule"><td colSpan={6} className={`${td} text-muted`}>
                      <p className="font-semibold text-ink">No pending-work records match</p>
                      <p>Try clearing one of the filters or searching for a different student.</p>
                    </td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
          <Pager page={currentPage} totalPages={totalPages} onPage={setPage} pageSize={pageSize} onPageSize={(value) => { setPageSize(Number(value)); setPage(1); }} />
        </>
      )}
    </div>
  );
}
