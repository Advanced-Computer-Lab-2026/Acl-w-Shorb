import { Link, useSearchParams } from 'react-router-dom';
import useAuth from '../../context/useAuth';
import { canWorkInAdvising } from '../../utils/advising';
import useExtraHours from '../../hooks/useExtraHours';
import PageShell from '../../components/PageShell';
import Button from '../../components/ui/Button';
import { SelectField, TextField } from '../../components/ui/FormFields';
import { DECISIONS, SETTLEMENT_OPTIONS, SETTLEMENT_STATUSES, optionsFor, statusLabel, money, dateTime } from '../../constants/extraHours';
import { AllSettlementRecords } from '../../components/extra-hours/StudentSettlement';

export default function ExtraHoursListPage() {
  const { user } = useAuth();
  const coordinator = user.role === 'coordinator';
  const advisor = user.role === 'advisor';
  const [params, setParams] = useSearchParams();
  const report = useExtraHours('list', Object.fromEntries(params));
  const setFilter = (key, value) => setParams((previous) => {
    const next = new URLSearchParams(previous);
    if (value) next.set(key, value); else next.delete(key);
    if (key !== 'page') next.delete('page');
    return next;
  });
  return <PageShell title="Extra-hours requests" backTo={advisor || coordinator ? '/students' : '/student'} backLabel={advisor || coordinator ? 'Open student management' : 'Back to dashboard'}
    description={coordinator ? 'Review requests, eligibility and costs before making a decision.' : advisor ? 'Track requests you submitted and withdraw them before approval.' : 'Track your requests and open an approved request to pay or confirm an installment.'}
    actions={advisor && canWorkInAdvising(user) && <Link to="/extra-hours/new" className="rounded-xl bg-indigo-600 px-4 py-3 font-semibold text-white hover:bg-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">Request extra hours</Link>}>
    <div className="grid items-end gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {coordinator && <TextField label="Student ID" name="studentId" autoComplete="off" placeholder="e.g. 64-12345" value={params.get('search') || ''} onChange={(value) => setFilter('search', value)} />}
      {coordinator && <SelectField label="Requesting Advisor" name="advisor" placeholder="All Advisors" value={params.get('advisor') || ''} onChange={(value) => setFilter('advisor', value)} options={report.data?.advisors.map((a) => ({ value: a._id, label: `${a.fullName} · ${a.email}` })) || (params.get('advisor') ? [{ value: params.get('advisor'), label: 'Selected Advisor' }] : [])} />}
      <SelectField label="Coordinator decision" name="decision" placeholder="All decisions" options={optionsFor(DECISIONS)} value={params.get('decision') || ''} onChange={(value) => setFilter('decision', value)} />
      <SelectField label="Settlement option" name="settlementOption" placeholder="All options" options={optionsFor(SETTLEMENT_OPTIONS)} value={params.get('settlementOption') || ''} onChange={(value) => setFilter('settlementOption', value)} />
      <SelectField label="Settlement status" name="settlementStatus" placeholder="All statuses" options={optionsFor(SETTLEMENT_STATUSES)} value={params.get('settlementStatus') || ''} onChange={(value) => setFilter('settlementStatus', value)} />
      <div><Button variant="secondary" onClick={() => setParams({})}>Clear filters</Button></div>
    </div>
    {report.loading && <p role="status" className="text-gray-600">Loading extra-hours requests…</p>}
    {report.error && <div role="alert" className="space-y-3"><p className="text-red-700">{report.error}</p><Button variant="secondary" onClick={report.reload}>Try again</Button></div>}
    {report.data && <>
      <p role="status" className="text-sm text-gray-600">{report.data.total} request{report.data.total === 1 ? '' : 's'} found</p>
      {!report.data.requests.length ? <p className="py-6 text-gray-600">No requests match these filters. Clear the filters to check again.</p> : <div className="overflow-x-auto rounded-xl border border-gray-200"><table className="w-full text-left text-sm">
        <caption className="sr-only">Extra-hours requests and settlement statuses</caption>
        <thead className="bg-gray-50 text-gray-700"><tr>{['Student', 'Advisor', 'Hours / cost', 'Decision', 'Settlement', 'Submitted (Cairo)', 'Details'].map((label) => <th key={label} scope="col" className="whitespace-nowrap px-4 py-3">{label}</th>)}</tr></thead>
        <tbody className="divide-y divide-gray-200">{report.data.requests.map((request) => <tr key={request._id}>
          <th scope="row" className="px-4 py-3 font-medium"><span className="block">{request.studentSnapshot?.fullName || 'Student'}</span><span className="block whitespace-nowrap font-normal text-gray-600">{request.studentSnapshot?.studentId || 'ID not recorded'}</span></th>
          <td className="px-4 py-3">{request.requestedBy?.fullName || 'Not recorded'}</td>
          <td className="whitespace-nowrap px-4 py-3 tabular-nums">{request.requestedHours} hours<br />{money(request.totalCost)}</td>
          <td className="px-4 py-3">{statusLabel(request.decision.status)}</td><td className="px-4 py-3">{statusLabel(request.settlement.status)}</td>
          <td className="whitespace-nowrap px-4 py-3">{dateTime(request.createdAt)}</td><td className="px-4 py-3"><Link to={`/extra-hours/${request._id}`} className="rounded font-semibold text-indigo-700 underline underline-offset-2 focus-visible:outline-indigo-600">{!advisor && !coordinator && request.decision.status === 'approved'
              && ['awaiting_payment_choice', 'failed', 'cancelled'].includes(request.settlement.status)
              ? 'View settlement' : 'View request'}</Link></td>
        </tr>)}</tbody>
      </table></div>}
      {report.data.total > report.data.pageSize && <nav aria-label="Request pages" className="flex flex-wrap items-center gap-4"><Button variant="secondary" disabled={report.data.page <= 1} onClick={() => setFilter('page', String(report.data.page - 1))}>Previous</Button><span className="text-sm">Page {report.data.page} of {Math.ceil(report.data.total / report.data.pageSize)}</span><Button variant="secondary" disabled={report.data.page * report.data.pageSize >= report.data.total} onClick={() => setFilter('page', String(report.data.page + 1))}>Next</Button></nav>}
    </>}
    {/* R97: the student's payment attempts and deferred charges across all requests. */}
    {user.role === 'student' && <div className="border-t border-gray-200 pt-6"><AllSettlementRecords /></div>}
  </PageShell>;
}
