import { useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import useAuth from '../../context/useAuth';
import useExtraHours from '../../hooks/useExtraHours';
import { extraHoursApi } from '../../api/extraHoursApi';
import errorMessage from '../../utils/errorMessage';
import { SETTLEMENT_OPTIONS, dateTime, statusLabel } from '../../constants/extraHours';
import PageShell from '../../components/PageShell';
import Button from '../../components/ui/Button';
import ExtraHoursSummary from '../../components/extra-hours/ExtraHoursSummary';

export default function ExtraHoursDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const location = useLocation();
  const report = useExtraHours('detail', id);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(location.state?.submitted ? 'Request submitted for Coordinator review.' : '');
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const request = report.data;
  const pending = request?.decision.status === 'pending' && request?.settlement.status === 'not_applicable';
  const mutate = async (action) => {
    setBusy(action); setError(''); setSuccess('');
    try {
      if (action === 'withdraw') await extraHoursApi.withdraw(id);
      else await extraHoursApi.decide(id, { status: action, note });
      setSuccess(action === 'withdraw' ? 'Request withdrawn.' : action === 'approved' ? 'Request approved. Hours remain inactive until settlement.' : 'Request rejected.');
      setNote(''); setConfirmWithdraw(false); report.reload();
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(''); }
  };
  return <PageShell title="Extra-hours request" backTo="/extra-hours" backLabel="Back to requests">
    {success && <p role="status" className="text-green-800">{success}</p>}
    {report.loading && <p role="status">Loading request details…</p>}
    {report.error && <div role="alert" className="space-y-3"><p className="text-red-700">{report.error}</p><Button variant="secondary" onClick={report.reload}>Try again</Button></div>}
    {request && <>
      <dl className="grid gap-x-8 gap-y-5 border-b border-gray-200 pb-6 text-sm sm:grid-cols-2 lg:grid-cols-3">
        {[
          ['Student', `${request.studentSnapshot?.fullName || 'Not recorded'} · ${request.studentSnapshot?.studentId || 'ID not recorded'}`],
          ['Requesting Advisor', `${request.requestedBy?.fullName || 'Not recorded'} (${request.requestedBy?.email || 'Email not recorded'})`],
          ['Submitted (Cairo)', dateTime(request.createdAt)], ['Coordinator decision', statusLabel(request.decision.status)],
          ['Settlement option', SETTLEMENT_OPTIONS[request.settlement.option] || 'Not chosen'], ['Settlement status', statusLabel(request.settlement.status)],
        ].map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-gray-600">{label}</dt><dd className="mt-1 break-words font-semibold text-gray-900">{value}</dd></div>)}
      </dl>
      {request.decision.note && <section aria-labelledby="coordinator-response" className="space-y-2"><h2 id="coordinator-response" className="text-xl font-semibold text-gray-900">Coordinator response</h2><p className="whitespace-pre-wrap break-words text-gray-700">{request.decision.note}</p></section>}
      <ExtraHoursSummary request={request} />
      {pending && user.role === 'coordinator' && <form onSubmit={(event) => { event.preventDefault(); mutate('approved'); }} className="max-w-2xl space-y-4 border-t border-gray-200 pt-6">
        <h2 className="text-xl font-semibold text-gray-900">Review decision</h2>
        <p className="text-sm text-gray-600">Approval rechecks current eligibility and cost. The student must settle the approved request before its hours become usable.</p>
        <label htmlFor="decision-note" className="block text-sm font-semibold text-gray-700">Response note</label>
        <textarea id="decision-note" name="responseNote" autoComplete="off" value={note} onChange={(event) => setNote(event.target.value)} required maxLength={2000} rows={4} disabled={Boolean(busy)} className="w-full rounded-xl border border-gray-300 p-3 text-gray-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600" />
        <div className="flex flex-wrap gap-3"><Button type="submit" disabled={!note.trim() || Boolean(busy)} loading={busy === 'approved'} loadingText="Approving…">Approve request</Button><Button variant="secondary" disabled={!note.trim() || Boolean(busy)} loading={busy === 'rejected'} loadingText="Rejecting…" onClick={() => mutate('rejected')}>Reject request</Button></div>
      </form>}
      {pending && user.role === 'advisor' && String(request.requestedBy?.user) === String(user._id) && <section className="space-y-3 border-t border-gray-200 pt-6"><h2 className="text-xl font-semibold">Withdraw request</h2><p className="text-sm text-gray-600">You can withdraw this request while it is awaiting Coordinator approval.</p>
        {confirmWithdraw ? <div role="group" aria-label="Confirm withdrawal" className="space-y-3"><p className="text-sm text-gray-700">Withdraw this request? It will leave the Coordinator’s review queue. You can submit a new request afterward.</p><div className="flex flex-wrap gap-3"><Button variant="secondary" disabled={Boolean(busy)} onClick={() => setConfirmWithdraw(false)}>Keep request</Button><Button disabled={Boolean(busy)} loading={busy === 'withdraw'} loadingText="Withdrawing…" onClick={() => mutate('withdraw')}>Confirm withdrawal</Button></div></div>
          : <Button variant="secondary" onClick={() => setConfirmWithdraw(true)}>Withdraw pending request</Button>}
      </section>}
      {error && <div role="alert" className="space-y-3"><p className="text-red-700">{error}</p><Button variant="secondary" onClick={report.reload}>Refresh request</Button></div>}
      <section aria-labelledby="request-history" className="space-y-4 border-t border-gray-200 pt-6">
        <h2 id="request-history" className="text-xl font-semibold text-gray-900">Status and decision history</h2>
        <p className="text-sm text-gray-600">Current settlement: {statusLabel(request.settlement.status)}. Dates and times are shown in Cairo time.</p>
        {!request.history.length ? <p className="text-sm text-gray-600">No history entries have been recorded for this request.</p> : <ol className="divide-y divide-gray-200">{request.history.map((entry, index) => <li key={`${entry.at}-${index}`} className="space-y-1 py-4">
          <p className="font-semibold text-gray-900">{entry.from ? `${statusLabel(entry.from)} → ` : ''}{statusLabel(entry.to)}</p>
          <p className="break-words text-sm text-gray-600">{entry.by?.fullName || 'System'}{entry.by?.email ? ` · ${entry.by.email}` : ''} · {dateTime(entry.at)}</p>
          {entry.note && <p className="whitespace-pre-wrap break-words text-sm text-gray-700">{entry.note}</p>}
        </li>)}</ol>}
      </section>
    </>}
  </PageShell>;
}
