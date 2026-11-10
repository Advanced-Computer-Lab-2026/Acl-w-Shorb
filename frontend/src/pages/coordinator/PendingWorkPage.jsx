import { Link, useSearchParams } from 'react-router-dom';
import { loadPendingWork } from '../../api/staffReportsApi';
import useStaffReport from '../../hooks/useStaffReport';
import PageShell from '../../components/PageShell';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import { SelectField } from '../../components/ui/FormFields';
import { BLOCKING_STEP_LABELS, PENDING_REQUEST_LABELS, WORKFLOW_STATUS_LABELS, labelFor, optionsFrom } from '../../constants/student';

const TYPE_LABELS = { normal: 'Normal students', advising: 'Advising students', none: 'No requests awaiting action' };
const checkedAt = (value) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

export default function PendingWorkPage() {
  const [params, setParams] = useSearchParams();
  const query = Object.fromEntries(params);
  const report = useStaffReport(loadPendingWork, query);
  const data = report.data;
  const meta = data || report.previousData;
  const groupBy = params.get('groupBy') || 'studentType';
  const setFilter = (key, value) => setParams((previous) => {
    const next = new URLSearchParams(previous);
    if (value) next.set(key, value); else next.delete(key);
    if (key !== 'page') next.delete('page');
    return next;
  });
  const groupLabel = (group) => groupBy === 'advisor' ? group.label : labelFor({ ...TYPE_LABELS, ...PENDING_REQUEST_LABELS }, group.key);
  return <PageShell title="Coordinator pending work" description="Review student workflow, blocking steps and requests awaiting action. Statuses are derived automatically."
    backTo="/students" backLabel="Open student management" actions={<Button variant="secondary" disabled={report.loading} onClick={report.reload}>Refresh work</Button>}>
    {meta && <div className="grid items-end gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <SelectField label="Academic term" value={params.get('term') || meta.term.id} onChange={(v) => setFilter('term', v)} options={meta.terms.map((t) => ({ value: t._id, label: t.name }))} />
      <SelectField label="Student type" placeholder="All students" value={params.get('studentType') || ''} onChange={(v) => setFilter('studentType', v)} options={optionsFrom(TYPE_LABELS, ['normal', 'advising'])} />
      <SelectField label="Assigned advisor" placeholder="All advisors" value={params.get('advisor') || ''} onChange={(v) => setFilter('advisor', v)} options={[{ value: 'unassigned', label: 'Unassigned' }, ...meta.advisors.map((a) => ({ value: a.id, label: a.fullName }))]} />
      <SelectField label="Request awaiting action" placeholder="All request types" value={params.get('requestType') || ''} onChange={(v) => setFilter('requestType', v)} options={[...optionsFrom(PENDING_REQUEST_LABELS), { value: 'none', label: TYPE_LABELS.none }]} />
      <SelectField label="Workflow status" placeholder="All statuses" value={params.get('status') || ''} onChange={(v) => setFilter('status', v)} options={optionsFrom(WORKFLOW_STATUS_LABELS)} />
      <SelectField label="Group summary by" value={groupBy} onChange={(v) => setFilter('groupBy', v)} options={[{ value: 'studentType', label: 'Student type' }, { value: 'requestType', label: 'Request type' }, { value: 'advisor', label: 'Advisor' }]} />
      <div><Button variant="secondary" onClick={() => setParams(params.get('term') ? { term: params.get('term') } : {})}>Clear filters</Button></div>
    </div>}
    {report.error ? <div className="space-y-4"><Alert>{report.error}</Alert><Button variant="secondary" onClick={report.reload}>Try again</Button></div> : report.loading ? <p role="status">Loading student workflows...</p> : <>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-gray-600"><p role="status">{data.total} students · {data.awaitingAction} with a blocking step or action pending</p><p>Checked {checkedAt(data.checkedAt)} (Cairo)</p></div>
      <section aria-labelledby="work-groups" className="space-y-3">
        <h2 id="work-groups" className="text-xl font-semibold text-gray-900">Work grouped by {groupBy === 'studentType' ? 'student type' : groupBy === 'requestType' ? 'request type' : 'advisor'}</h2>
        <p className="text-sm text-gray-600">Select a group to narrow the student list. A student may have more than one request type.</p>
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white"><table className="w-full text-left text-sm">
          <caption className="sr-only">Workflow groups</caption><thead className="bg-gray-50 text-gray-700"><tr><th scope="col" className="px-4 py-3">Group</th><th scope="col" className="px-4 py-3 text-right">Students</th><th scope="col" className="px-4 py-3 text-right">Requests awaiting action</th></tr></thead>
          <tbody className="divide-y divide-gray-200">{data.groups.map((group) => <tr key={group.key}>
            <td className="px-4 py-3"><button type="button" className="rounded py-1 font-semibold text-indigo-700 underline focus-visible:outline-indigo-600" onClick={() => setFilter(groupBy === 'advisor' ? 'advisor' : groupBy, group.key)}>{groupLabel(group)}</button></td>
            <td className="px-4 py-3 text-right tabular-nums">{group.students}</td><td className="px-4 py-3 text-right tabular-nums">{group.requests}</td>
          </tr>)}</tbody>
        </table></div>
      </section>
      <section aria-labelledby="student-work" className="space-y-3">
        <h2 id="student-work" className="text-xl font-semibold text-gray-900">Student workflows</h2>
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white"><table className="w-full text-left text-sm">
          <caption className="sr-only">Student workflow status, blocking steps, requests and swaps</caption>
          <thead className="bg-gray-50 text-gray-700"><tr>{['Student', 'Advisor', 'Workflow / blocking step', 'Requests and swaps', 'Last action (Cairo)'].map((label) => <th key={label} scope="col" className="whitespace-nowrap px-4 py-3">{label}</th>)}</tr></thead>
          <tbody className="divide-y divide-gray-200">{data.students.map((student) => <tr key={student.id}>
            <td className="px-4 py-4"><Link to={`/students/${student.id}`} className="font-semibold text-indigo-700 underline focus-visible:outline-indigo-600">{student.fullName}</Link><span className="block whitespace-nowrap text-gray-600">{student.studentId} · {labelFor(TYPE_LABELS, student.studentType)}</span><span className="block">{student.major} · Semester {student.semester}</span></td>
            <td className="px-4 py-4">{student.advisor?.fullName || 'Unassigned'}</td>
            <td className="px-4 py-4"><span className="block font-semibold text-gray-900">{labelFor(WORKFLOW_STATUS_LABELS, student.status) === '—' ? 'No schedule yet' : labelFor(WORKFLOW_STATUS_LABELS, student.status)}</span><span className="block text-gray-600">{student.blockingStep ? labelFor(BLOCKING_STEP_LABELS, student.blockingStep) : 'No blocking step'}</span></td>
            <td className="min-w-56 px-4 py-4"><ul className="space-y-1">{student.requests.map((r) => <li key={`${r.type}:${r.id}`}>{labelFor(PENDING_REQUEST_LABELS, r.type)}: {labelFor(WORKFLOW_STATUS_LABELS, r.status)}</li>)}</ul>
              {!!student.swaps.length && <details className="mt-2"><summary className="cursor-pointer rounded font-medium text-indigo-700 focus-visible:outline-indigo-600">Swap history ({student.swaps.length})</summary><ul className="mt-2 space-y-1">{student.swaps.map((swap) => <li key={swap.id} className="capitalize">{swap.status} · {swap.role}{swap.currentGroup?.label ? ` · ${swap.currentGroup.label}` : ''}</li>)}</ul></details>}
              {!student.requests.length && !student.swaps.length && <span className="text-gray-600">No requests awaiting action</span>}</td>
            <td className="whitespace-nowrap px-4 py-4 text-gray-600">{student.updatedAt ? checkedAt(student.updatedAt) : 'No actions yet'}</td>
          </tr>)}</tbody>
        </table>{!data.students.length && <p className="p-6 text-gray-600">No students match these filters. Clear the filters to see all workflows.</p>}</div>
      </section>
      <nav aria-label="Student workflow pages" className="flex items-center justify-between gap-3">
        <Button variant="secondary" disabled={data.page <= 1} onClick={() => setFilter('page', String(data.page - 1))}>Previous</Button><span className="text-sm text-gray-600">Page {data.page} of {Math.max(1, Math.ceil(data.total / data.pageSize))}</span><Button variant="secondary" disabled={data.page * data.pageSize >= data.total} onClick={() => setFilter('page', String(data.page + 1))}>Next</Button>
      </nav>
    </>}
  </PageShell>;
}
