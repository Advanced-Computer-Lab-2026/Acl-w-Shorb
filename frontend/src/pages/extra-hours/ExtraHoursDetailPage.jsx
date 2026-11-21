import { useRef, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import useAuth from '../../context/useAuth';
import useExtraHours from '../../hooks/useExtraHours';
import { extraHoursApi } from '../../api/extraHoursApi';
import errorMessage from '../../utils/errorMessage';
import { SETTLEMENT_OPTIONS, dateTime, statusLabel } from '../../constants/extraHours';
import PageShell from '../../components/PageShell';
import Button from '../../components/ui/Button';
import ExtraHoursSummary from '../../components/extra-hours/ExtraHoursSummary';

import { DecisionBadge, RequestCostSummary, RequestDetailLayout } from '../../components/extra-hours/RequestDetailLayout';

import StudentSettlement, { SettlementHistory } from '../../components/extra-hours/StudentSettlement';

function RequestCost({ request, actions }) {
  const { decision, settlement, requestedBy } = request;
  const costStatus = { pending: 'Pending approval', approved: 'Approved total' }[decision.status] || 'Requested total';
  const settlementOption = SETTLEMENT_OPTIONS[settlement.option];
  return <RequestCostSummary totalCost={request.totalCost} currency={request.currency} requestedHours={request.requestedHours} costStatus={costStatus} settlementStatus={settlement.status} actions={actions}
    details={(requestedBy?.email || settlementOption) && <details className="mt-3 text-sm">
      <summary className="w-fit cursor-pointer rounded py-1 font-semibold text-indigo-700 focus-visible:ring-2 focus-visible:ring-indigo-600">More request details</summary>
      <dl className="mt-2 space-y-2">
        {requestedBy?.email && <div><dt className="text-gray-600">Advisor email</dt><dd className="break-all">{requestedBy.email}</dd></div>}
        {settlementOption && <div><dt className="text-gray-600">Settlement option</dt><dd>{settlementOption}</dd></div>}
      </dl>
    </details>}>
      <div><dt className="text-gray-600">Requesting Advisor</dt><dd className="break-words font-semibold">{requestedBy?.fullName || 'Not recorded'}</dd></div>
      <div><dt className="text-gray-600">Submitted (Cairo)</dt><dd className="font-semibold">{dateTime(request.createdAt)}</dd></div>
  </RequestCostSummary>;
}

function HistoryEvent({ entry }) {
  const automatic = !entry.by || (entry.from === 'not_applicable' && entry.to === 'awaiting_payment_choice');
  return <li className="relative space-y-1 border-l border-gray-300 pb-5 pl-5 before:absolute before:-left-1 before:top-2 before:h-2 before:w-2 before:rounded-full before:bg-gray-500 last:pb-1">  
    <p className="font-semibold text-gray-900">{statusLabel(entry.to)}</p>
    <p className="break-words text-sm text-gray-600">
      {automatic && 'System · '}{entry.by?.fullName ? entry.by.fullName + ' · ' : ''}{dateTime(entry.at)} (Cairo)
    </p>
    {entry.note && <p className="max-w-prose whitespace-pre-wrap break-words text-sm text-gray-700">{entry.note}</p>}
  </li>;
}

function RequestHistory({ request }) {
  const [expanded, setExpanded] = useState(false);
  const events = (request.history ?? []).map((entry, index) => ({ entry, index }))
    .sort((a, b) => (Date.parse(b.entry.at) || 0) - (Date.parse(a.entry.at) || 0) || b.index - a.index);
  const latest = events[0];
  const decision = request.decision;
  const preview = latest?.entry ?? (decision.note ? { to: decision.status, by: decision.decidedBy, at: decision.decidedAt, note: decision.note } : null);
  return <section aria-labelledby="request-history" className="space-y-3 border-t border-gray-200 pt-4">
    <h2 id="request-history" className="text-xl font-semibold text-gray-900">Decision history</h2>
    <ol id="request-history-events" className="ml-1">
      {expanded && events.length > 0
        ? events.map(({ entry, index }) => <HistoryEvent key={index} entry={entry} />)
        : preview && <HistoryEvent entry={preview} />}
    </ol>
    {!events.length && !preview && <p className="text-sm text-gray-600">No history entries have been recorded.</p>}
    {events.length > 1 && <button type="button" aria-expanded={expanded} aria-controls="request-history-events" onClick={() => setExpanded(!expanded)} className="rounded py-1 text-sm font-semibold text-indigo-700 underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-indigo-600">
      {expanded ? 'Hide full history' : 'Show full history'}
    </button>}
  </section>;
}

export default function ExtraHoursDetailPage() {
  const { id } = useParams();
  return <RequestDetail key={id} id={id} />;
}

function RequestDetail({ id }) {
  const { user } = useAuth();
  const location = useLocation();
  const report = useExtraHours('detail', id);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(location.state?.submitted ? 'Request submitted for Coordinator review.' : '');
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const noteField = useRef(null);
  const withdrawTrigger = useRef(null);
  const request = report.data;
  const studentCanSettle = user.role === 'student' && request?.decision.status === 'approved';
  const pending = request?.decision.status === 'pending' && request.settlement.status === 'not_applicable'
    && !request.activatedAt && !request.cancellation?.cancelledAt;
  const canReview = pending && user.role === 'coordinator' && !request.revokedAt;
  const canWithdraw = pending && user.role === 'advisor' && String(request.requestedBy?.user) === String(user._id);

  const mutate = async (action) => {
    setBusy(action);
    setError('');
    setSuccess('');
    try {
      if (action === 'withdraw') await extraHoursApi.withdraw(id);
      else await extraHoursApi.decide(id, { status: action, note });
      setSuccess({
        withdraw: 'Request withdrawn.',
        approved: 'Request approved. Hours remain inactive until settlement.',
        rejected: 'Request rejected.',
      }[action]);
      setNote('');
      setConfirmWithdraw(false);
      report.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  const canManagePayment = !request?.cancellation?.cancelledAt && !request?.revokedAt
    && (request?.settlement.status === 'awaiting_payment_choice'
      || (request?.settlement.option === 'pay_now' && ['failed', 'cancelled'].includes(request.settlement.status)));
  const settlementActions = studentCanSettle && canManagePayment && <>
    <Button size="sm" fullWidth variant={paymentOpen ? 'secondary' : 'primary'}
      aria-expanded={paymentOpen} aria-controls="extra-hours-payment" onClick={() => setPaymentOpen(!paymentOpen)}>
      {paymentOpen ? 'Hide payment' : 'Pay'}
    </Button>
    <div id="extra-hours-payment" hidden={!paymentOpen} className="space-y-3">
      {paymentOpen && <StudentSettlement request={{ ...request, id }} onSettlementChange={(settlement) => {
        setSuccess(settlement.status === 'paid' ? 'Payment completed. Reference: ' + settlement.reference
          : settlement.status === 'deferred_to_next_installment' ? 'Added to your next installment.'
          : ['failed', 'cancelled'].includes(settlement.status) ? '' : 'Payment choice saved.');
        report.reload();
      }} />}
    </div>
  </>;

  const actionError = error && <div role="alert" className="space-y-2">
    <p className="text-sm text-red-700">{error}</p>
    <Button variant="secondary" size="sm" onClick={() => { setError(''); report.reload(); }}>Refresh request</Button>
  </div>;

  return <PageShell compact title="Extra-hours request" backTo="/extra-hours" backLabel="Back to requests"
    description={request && <>
      <span className="block break-all text-sm">Request ID {id}</span>
      <span className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="min-w-0 break-words text-lg font-semibold text-gray-900">{request.studentSnapshot?.fullName || 'Student'} <span className="text-sm font-normal text-gray-600">· {request.studentSnapshot?.studentId || 'ID not recorded'}</span></span>
        <DecisionBadge status={request.decision.status} />
      </span>
    </>}
    actions={canReview
      ? <Button onClick={() => noteField.current?.focus()} disabled={Boolean(busy)}>Review request</Button>
      : canWithdraw && <Button ref={withdrawTrigger} variant="secondary" aria-expanded={confirmWithdraw} aria-controls="withdraw-confirmation" disabled={confirmWithdraw} onClick={() => setConfirmWithdraw(true)}>Withdraw request</Button>}>
    {success && <p role="status" className="text-green-800">{success}</p>}
    {report.loading && <p role="status">Loading request details…</p>}
    {report.error && <div role="alert" className="space-y-3"><p className="text-red-700">{report.error}</p><Button variant="secondary" onClick={report.reload}>Try again</Button></div>}
    {request && <div className="space-y-4">
      {canWithdraw && <section id="withdraw-confirmation" hidden={!confirmWithdraw} aria-labelledby="withdraw-heading" className="space-y-3 border-t border-gray-200 pt-4">
        {confirmWithdraw && <>
          <h2 id="withdraw-heading" className="font-semibold text-gray-900">Withdraw this request?</h2>
          <p className="text-sm text-gray-700">It will leave the Coordinator’s review queue. You can submit a new request afterward.</p>
          <div className="flex flex-wrap gap-3">
            <Button ref={(button) => button?.focus()} variant="secondary" disabled={Boolean(busy)} onClick={() => {
              setConfirmWithdraw(false);
              setError('');
              requestAnimationFrame(() => withdrawTrigger.current?.focus());
            }}>Keep request</Button>
            <Button variant="danger" loading={busy === 'withdraw'} loadingText="Withdrawing…" onClick={() => mutate('withdraw')}>Confirm withdrawal</Button>
          </div>
          {actionError}
        </>}
      </section>}
      <RequestDetailLayout summary={<RequestCost request={request} actions={settlementActions} />}>
          <ExtraHoursSummary request={request} compact />
          {canReview && <form onSubmit={(event) => { event.preventDefault(); if (note.trim() && !busy) mutate('approved'); }} className="space-y-3 border-t border-gray-200 pt-4">
            <h2 className="text-xl font-semibold text-gray-900">Review decision</h2>
            <p className="max-w-prose text-sm text-gray-600">Approval rechecks eligibility and pricing. The student must settle the request before the approved hours become usable.</p>
            <label htmlFor="decision-note" className="block text-sm font-semibold text-gray-700">Response note (required)</label>
            <textarea ref={noteField} id="decision-note" name="responseNote" autoComplete="off" value={note} onChange={(event) => setNote(event.target.value)} required maxLength={2000} rows={4} disabled={Boolean(busy)} className="w-full scroll-mt-20 rounded-xl border border-gray-300 p-3 text-gray-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600" />
            <div className="flex flex-wrap gap-3">
              <Button type="submit" disabled={!note.trim() || Boolean(busy)} loading={busy === 'approved'} loadingText="Approving…">Approve request</Button>
              <Button variant="secondary" disabled={!note.trim() || Boolean(busy)} loading={busy === 'rejected'} loadingText="Rejecting…" onClick={() => mutate('rejected')}>Reject request</Button>
            </div>
            {actionError}
          </form>}
          <RequestHistory request={request} />
          {studentCanSettle && <SettlementHistory request={{ ...request, id }} />}
      </RequestDetailLayout>
    </div>}
  </PageShell>;
}
