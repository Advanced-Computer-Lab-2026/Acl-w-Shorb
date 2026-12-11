import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useCameFrom } from '../hooks/useBackLink';
import { getFinancialRecord, reverseFinancialRecord } from '../api/financialRecordApi';
import Button from '../components/ui/OxfordButton';
import { controlClass } from '../components/ui/oxford';
import {
  Fact, Facts, HistoryDetails, RecordRow, RecordSheet, ReviewHeader, ReviewLoading, ReviewUnavailable,
} from '../components/requests/RequestReview';
import {
  formatAmount, formatDateTime, historyLabel, paymentMethodLabel, recordStatus, reversalLabel, settlementLabel,
} from '../constants/financialRecords';
import errorMessage from '../utils/errorMessage';

// A fact that is left out when it has no value.
function Detail({ label, children }) {
  if (children == null || children === '') return null;
  return <Fact label={label}>{children}</Fact>;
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

  return (
    <RecordRow label={action}>
      <p className="max-w-prose text-ink">
        {refund
          ? `${amount} will be credited to the student’s wallet.`
          : `${amount} will be removed from the outstanding installment charges; the wallet balance stays the same.`}
        {' '}The extra hours and any unprocessed schedule additions are revoked.
      </p>
      {expanded ? (
        <form onSubmit={submit} className="max-w-3xl space-y-3">
          <label htmlFor="reversal-reason" className="sr-only">{alreadyCancelled ? 'Reversal reason' : 'Cancellation reason'}</label>
          <textarea
            id="reversal-reason"
            rows={3}
            maxLength={2000}
            required
            disabled={busy}
            value={reason}
            placeholder={alreadyCancelled ? 'Reversal reason' : 'Cancellation reason'}
            onChange={(event) => setReason(event.target.value)}
            className={`${controlClass()} resize-y py-2.5 leading-6`}
          />
          {error && <p role="alert" className="font-semibold text-maroon">{error}</p>}
          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="secondary" onClick={() => { setExpanded(false); setError(''); }} disabled={busy}>Back</Button>
            <Button type="submit" variant="danger" loading={busy} loadingText="Saving…" disabled={!reason.trim()}>
              {refund ? 'Confirm wallet refund' : 'Confirm charge cancellation'}
            </Button>
          </div>
        </form>
      ) : <p><Button variant="secondary" onClick={() => setExpanded(true)}>{entryAction}</Button></p>}
    </RecordRow>
  );
}

export default function FinancialRecordDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const cameFrom = useCameFrom('Back to the financial record');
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
  const backTo = '/financial-records';

  if (loading) return <><ReviewHeader backTo={backTo} backState={backState} backLabel="Back to financial records" /><ReviewLoading label="Loading the record…" /></>;
  if (!record) {
    return notFound
      ? <ReviewUnavailable backTo={backTo} title="Record not found" message="This record may have been removed. Go back to the list and open another one." />
      : <ReviewUnavailable backTo={backTo} title="Couldn't load the record" message={error} onRetry={retry} />;
  }

  const status = recordStatus(record.status);
  const student = record.student;
  const request = record.extraHoursRequest;
  const isPayment = record.kind === 'payment';
  const history = (record.history || []).map((entry, index) => ({ key: entry._id || index, title: historyLabel(entry), at: formatDateTime(entry.at), note: entry.note }));

  return (
    <div className="min-w-0 space-y-6">
      {/* Back to the same filters and page the list was showing. */}
      <ReviewHeader
        backTo={backTo}
        backLabel="Back to financial records"
        backState={backState}
        title={formatAmount(record.amount, record.currency)}
        meta={[record.reference || 'No reference', isPayment ? 'Extra-hours payment attempt' : 'Deferred extra-hours charge', 'Cairo time']}
        status={{ value: record.status, label: status.label }}
      />
      <RecordSheet>
        <RecordRow label="Student">
          <Facts>
            <Detail label="Student">{student?._id ? <Link to={`/students/${student._id}`} state={cameFrom} className="font-semibold text-indigo-600 underline decoration-1 underline-offset-4 hover:decoration-2">{student.fullName || student.studentId}</Link> : student?.fullName || 'Unavailable'}</Detail>
            <Detail label="Student ID"><span className="tabular-nums">{student?.studentId || 'Unavailable'}</span></Detail>
            <Detail label="Term">{record.term?.name || 'Unavailable'}</Detail>
          </Facts>
        </RecordRow>
        <RecordRow label="Request">
          <Facts>
            <Detail label="Courses">{request?.courses?.length ? request.courses.map((course) => `${course.courseCode}${course.courseName ? ` ${course.courseName}` : ''} (${course.creditHours} h)`).join(', ') : 'Unavailable'}</Detail>
            <Detail label="Hours">{request?.requestedHours ?? 'Unavailable'}</Detail>
            <Detail label="Request ID"><span className="break-all text-muted">{request?._id || request || 'Unavailable'}</span></Detail>
            {request?.cancellation?.cancelledAt && <Detail label="Cancelled">{formatDateTime(request.cancellation.cancelledAt)}</Detail>}
          </Facts>
        </RecordRow>
        <RecordRow label="Settlement">
          <Facts>
            <Detail label="Option">{settlementLabel(record.settlementOption)}</Detail>
            <Detail label="Created">{formatDateTime(record.createdAt)}</Detail>
            {isPayment ? <>
              <Detail label="Method">{[paymentMethodLabel(record.payment?.method), record.payment?.attempt != null && `attempt ${record.payment.attempt}`].filter(Boolean).join(' · ') || 'Unavailable'}</Detail>
              {record.payment?.paidAt && <Detail label="Paid">{formatDateTime(record.payment.paidAt)}</Detail>}
              {record.payment?.gatewayTransactionId && <Detail label="Gateway reference"><span className="break-all">{record.payment.gatewayTransactionId}{record.payment.gatewayProvider ? <span className="text-muted"> · {record.payment.gatewayProvider}</span> : null}</span></Detail>}
              {record.payment?.failureReason && <Detail label="Failure reason"><span className="text-maroon">{record.payment.failureReason}</span></Detail>}
            </> : <>
              {record.deferral?.confirmedAt && <Detail label="Confirmed">{formatDateTime(record.deferral.confirmedAt)}</Detail>}
              {record.deferral?.installmentLabel && <Detail label="Installment">{record.deferral.installmentLabel}</Detail>}
              {record.deferral?.installmentDueDate && <Detail label="Due">{formatDateTime(record.deferral.installmentDueDate)}</Detail>}
            </>}
            {record.document?.number && <Detail label="Document">{record.document.number}{record.document.issuedAt ? <span className="text-muted"> · {formatDateTime(record.document.issuedAt)}</span> : null}</Detail>}
          </Facts>
        </RecordRow>
        {record.reversal?.kind && (
          <RecordRow label="Reversal">
            <Facts>
              <Detail label="Reversal">{reversalLabel(record.reversal.kind)}</Detail>
              {record.reversal.reversedAt && <Detail label="When">{formatDateTime(record.reversal.reversedAt)}{record.reversal.reversedBy?.fullName ? <span className="text-muted"> · {record.reversal.reversedBy.fullName}</span> : null}</Detail>}
              {record.reversal.reason && <Detail label="Reason">{record.reversal.reason}</Detail>}
            </Facts>
          </RecordRow>
        )}
        {record.reversalAction && (
          <ReversalForm key={record.id} record={record} onReversed={(updated) => setResult({ record: updated, loading: false, error: '', notFound: false })} />
        )}
      </RecordSheet>
      {history.length > 0 && <HistoryDetails events={history} />}
    </div>
  );
}
