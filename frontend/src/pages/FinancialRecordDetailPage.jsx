import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Loader2, RotateCw } from 'lucide-react';
import { getFinancialRecord, reverseFinancialRecord } from '../api/financialRecordApi';
import BackLink from '../components/ui/BackLink';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Alert from '../components/ui/Alert';
import {
  formatAmount, formatDateTime, historyLabel, paymentMethodLabel, recordStatus, reversalLabel, settlementLabel,
} from '../constants/financialRecords';
import errorMessage from '../utils/errorMessage';

function Detail({ label, children }) {
  if (children == null || children === '') return null;
  return <div className="min-w-0 border-b border-gray-100 py-3 sm:grid sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-5">
    <dt className="text-sm text-gray-600">{label}</dt>
    <dd className="mt-1 break-words text-sm font-medium text-gray-900 sm:mt-0">{children}</dd>
  </div>;
}

function ReversalForm({ record, onReversed }) {
  const [expanded, setExpanded] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const refund = record.reversalAction === 'refund_to_wallet';
  const alreadyCancelled = Boolean(record.extraHoursRequest?.cancellation?.cancelledAt);
  const action = refund ? 'Refund to wallet' : 'Cancel deferred charge';
  const entryAction = alreadyCancelled ? action : refund ? 'Cancel request and refund' : 'Cancel request and void charge';
  const amount = formatAmount(record.amount, record.currency);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      onReversed(await reverseFinancialRecord(record.id, reason.trim()));
    } catch (requestError) {
      setError(errorMessage(requestError, 'The reversal could not be completed. Refresh the record and try again.'));
    } finally {
      setBusy(false);
    }
  }

  return <section aria-labelledby="reversal-heading" className="max-w-2xl space-y-4 border-t border-gray-200 pt-6">
    <h2 id="reversal-heading" className="text-lg font-semibold text-gray-900">{action}</h2>
    <p className="text-gray-700">
      {refund
        ? `${amount} will be credited to the student’s wallet.`
        : `${amount} will be removed from the outstanding installment charges. The wallet balance stays the same.`}
      {' '}The extra hours and any unprocessed schedule additions will be revoked.
    </p>
    {expanded ? (
      <form onSubmit={submit} className="space-y-4">
        <label htmlFor="reversal-reason" className="block text-sm font-semibold text-gray-700">
          {alreadyCancelled ? 'Reversal reason' : 'Cancellation reason'}
        </label>
        <textarea
          id="reversal-reason"
          rows={3}
          maxLength={2000}
          required
          disabled={busy}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          className="w-full rounded-xl border border-gray-300 p-3 text-gray-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600"
        />
        {error && <Alert>{error}</Alert>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" variant="danger" loading={busy} loadingText="Saving reversal…" disabled={!reason.trim()}>
            {refund ? 'Confirm wallet refund' : 'Confirm charge cancellation'}
          </Button>
          <Button variant="secondary" onClick={() => { setExpanded(false); setError(''); }} disabled={busy}>Back</Button>
        </div>
      </form>
    ) : <Button variant="secondary" onClick={() => setExpanded(true)}>{entryAction}</Button>}
  </section>;
}

export default function FinancialRecordDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ record: null, loading: true, error: '', notFound: false });
  // Return to the same filters and page the list was showing.
  const backState = location.state?.filters ? { filters: location.state.filters, page: location.state.page } : undefined;

  useEffect(() => {
    const controller = new AbortController();
    getFinancialRecord(id, { signal: controller.signal })
      .then((record) => {
        if (!controller.signal.aborted) setResult({ record, loading: false, error: '', notFound: false });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setResult({
          record: null,
          loading: false,
          error: errorMessage(error, 'Financial record could not be loaded. Please try again.'),
          notFound: error?.response?.status === 404,
        });
      });
    return () => controller.abort();
  }, [id, attempt]);

  const { record, loading, error, notFound } = result;
  const retry = () => {
    setResult({ record: null, loading: true, error: '', notFound: false });
    setAttempt((value) => value + 1);
  };
  const back = <BackLink to="/financial-records" state={backState}>Back to financial records</BackLink>;

  if (loading) return <div className="space-y-6">{back}<p role="status" className="flex items-center gap-2 py-16 text-gray-600"><Loader2 aria-hidden="true" className="h-5 w-5 animate-spin motion-reduce:animate-none" />Loading financial record...</p></div>;
  if (!record) return <div className="space-y-6">{back}<div className="max-w-2xl space-y-4"><h1 className="text-3xl font-bold text-gray-900">{notFound ? 'Financial record not found' : 'Financial record unavailable'}</h1><Alert>{notFound ? 'This record may have been removed. Return to the list to choose another.' : error}</Alert>{!notFound && <Button variant="secondary" icon={RotateCw} onClick={retry}>Try again</Button>}</div></div>;

  const status = recordStatus(record.status);
  const student = record.student;
  const request = record.extraHoursRequest;
  const isPayment = record.kind === 'payment';

  return <div className="space-y-7">
    {back}
    <header className="space-y-3 border-b border-gray-200 pb-6">
      <div className="flex flex-wrap items-center gap-3"><h1 className="text-3xl font-bold text-gray-900">Financial record</h1><span role="status"><Badge color={status.color}>{status.label}</Badge></span></div>
      <p className="break-all text-lg font-semibold text-gray-800">{record.reference || 'Reference unavailable'}</p>
      <p className="text-2xl font-bold tabular-nums text-gray-900">{formatAmount(record.amount, record.currency)}</p>
      <p className="text-sm text-gray-600">{isPayment ? 'Extra-hours payment attempt' : 'Deferred extra-hours charge'} · Dates shown in Cairo time</p>
    </header>

    <div className="grid gap-x-12 gap-y-8 lg:grid-cols-2">
      <section aria-labelledby="record-student-heading">
        <h2 id="record-student-heading" className="text-lg font-semibold text-gray-900">Student and request</h2>
        <dl className="mt-3 border-t border-gray-200">
          <Detail label="Student">{student?._id ? <Link to={`/students/${student._id}`} className="text-indigo-700 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500">{student.fullName || student.studentId || 'View student'}</Link> : student?.fullName || 'Student unavailable'}</Detail>
          <Detail label="Student ID">{student?.studentId || 'Unavailable'}</Detail>
          <Detail label="Request ID"><span className="break-all">{request?._id || request || 'Unavailable'}</span></Detail>
          <Detail label="Academic term">{record.term?.name || 'Unavailable'}</Detail>
          <Detail label="Requested hours">{request?.requestedHours ?? 'Unavailable'}</Detail>
          {request?.cancellation?.cancelledAt && <Detail label="Request cancelled">{formatDateTime(request.cancellation.cancelledAt)}</Detail>}
        </dl>
        {request?.courses?.length > 0 && <div className="mt-5"><h3 className="text-sm font-semibold text-gray-900">Requested courses</h3><ul className="mt-2 divide-y divide-gray-100 border-y border-gray-100">{request.courses.map((course, index) => <li key={course._id || index} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3 text-sm"><span className="font-medium text-gray-900">{course.courseCode}{course.courseName ? ` · ${course.courseName}` : ''}</span><span className="text-gray-600">{course.creditHours} credit hours</span></li>)}</ul></div>}
      </section>

      <section aria-labelledby="record-settlement-heading">
        <h2 id="record-settlement-heading" className="text-lg font-semibold text-gray-900">Settlement</h2>
        <dl className="mt-3 border-t border-gray-200">
          <Detail label="Option">{settlementLabel(record.settlementOption)}</Detail>
          <Detail label="Status">{status.label}</Detail>
          <Detail label="Created">{formatDateTime(record.createdAt)}</Detail>
          {isPayment ? <>
            <Detail label="Payment method">{paymentMethodLabel(record.payment?.method) || 'Unavailable'}</Detail>
            <Detail label="Attempt">{record.payment?.attempt ?? 'Unavailable'}</Detail>
            {record.payment?.gatewayProvider && <Detail label="Gateway provider">{record.payment.gatewayProvider}</Detail>}
            {record.payment?.gatewayTransactionId && <Detail label="Transaction reference"><span className="break-all">{record.payment.gatewayTransactionId}</span></Detail>}
            {record.payment?.paidAt && <Detail label="Paid">{formatDateTime(record.payment.paidAt)}</Detail>}
            {record.payment?.failureReason && <Detail label="Failure reason">{record.payment.failureReason}</Detail>}
          </> : <>
            {record.deferral?.confirmedAt && <Detail label="Confirmed">{formatDateTime(record.deferral.confirmedAt)}</Detail>}
            {record.deferral?.installmentLabel && <Detail label="Installment">{record.deferral.installmentLabel}</Detail>}
            {record.deferral?.installmentDueDate && <Detail label="Due date">{formatDateTime(record.deferral.installmentDueDate)}</Detail>}
          </>}
          {record.document?.number && <Detail label="Document number">{record.document.number}</Detail>}
          {record.document?.issuedAt && <Detail label="Document issued">{formatDateTime(record.document.issuedAt)}</Detail>}
          {record.reversal?.kind && <Detail label="Reversal">{reversalLabel(record.reversal.kind)}</Detail>}
          {record.reversal?.reversedAt && <Detail label="Reversed">{formatDateTime(record.reversal.reversedAt)}</Detail>}
          {record.reversal?.reversedBy?.fullName && <Detail label="Reversed by">{record.reversal.reversedBy.fullName}</Detail>}
          {record.reversal?.reason && <Detail label="Reversal reason">{record.reversal.reason}</Detail>}
        </dl>
      </section>
    </div>

    {record.reversalAction && <ReversalForm
      key={record.id}
      record={record}
      onReversed={(updated) => setResult({ record: updated, loading: false, error: '', notFound: false })}
    />}

    {record.history?.length > 0 && <section aria-labelledby="record-history-heading" className="max-w-3xl"><h2 id="record-history-heading" className="text-lg font-semibold text-gray-900">Status history</h2><ol className="mt-3 divide-y divide-gray-100 border-t border-gray-200">{record.history.map((entry, index) => <li key={entry._id || index} className="flex flex-wrap justify-between gap-x-5 gap-y-1 py-3 text-sm"><span className="font-medium text-gray-900">{historyLabel(entry)}{entry.note ? <span className="mt-1 block font-normal text-gray-600">{entry.note}</span> : null}</span><time className="tabular-nums text-gray-600" dateTime={entry.at || undefined}>{formatDateTime(entry.at)}</time></li>)}</ol></section>}
  </div>;
}
