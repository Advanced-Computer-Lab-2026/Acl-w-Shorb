import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Loader2, RotateCw } from 'lucide-react';
import { getFinancialRecord } from '../api/financialRecordApi';
import BackLink from '../components/ui/BackLink';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Alert from '../components/ui/Alert';
import errorMessage from '../utils/errorMessage';

const STATUS = {
  initiated: { label: 'Initiated', color: 'indigo' },
  succeeded: { label: 'Paid', color: 'green' },
  failed: { label: 'Failed', color: 'red' },
  cancelled: { label: 'Cancelled', color: 'gray' },
  refunded: { label: 'Refunded', color: 'gray' },
  outstanding: { label: 'Outstanding', color: 'amber' },
  settled: { label: 'Settled', color: 'green' },
  voided: { label: 'Voided', color: 'gray' },
};
const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo',
});

function dateLabel(value) {
  if (!value) return 'Unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unavailable' : dateFormatter.format(date);
}

function amountLabel(amount, currency = 'EGP') {
  if (amount == null || !Number.isFinite(Number(amount))) return 'Unavailable';
  return new Intl.NumberFormat('en-EG', { style: 'currency', currency }).format(amount);
}

function Detail({ label, children }) {
  if (children == null || children === '') return null;
  return <div className="min-w-0 border-b border-gray-100 py-3 sm:grid sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-5">
    <dt className="text-sm text-gray-600">{label}</dt>
    <dd className="mt-1 break-words text-sm font-medium text-gray-900 sm:mt-0">{children}</dd>
  </div>;
}

export default function FinancialRecordDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ record: null, loading: true, error: '', notFound: false });
  const backState = location.state?.filters ? { filters: location.state.filters } : undefined;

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

  const status = STATUS[record.status] || { label: record.status || 'Unavailable', color: 'gray' };
  const student = record.student;
  const request = record.extraHoursRequest;
  const isPayment = record.kind === 'payment';

  return <div className="space-y-7">
    {back}
    <header className="space-y-3 border-b border-gray-200 pb-6">
      <div className="flex flex-wrap items-center gap-3"><h1 className="text-3xl font-bold text-gray-900">Financial record</h1><Badge color={status.color}>{status.label}</Badge></div>
      <p className="break-all text-lg font-semibold text-gray-800">{record.reference || 'Reference unavailable'}</p>
      <p className="text-2xl font-bold tabular-nums text-gray-900">{amountLabel(record.amount, record.currency)}</p>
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
        </dl>
        {request?.courses?.length > 0 && <div className="mt-5"><h3 className="text-sm font-semibold text-gray-900">Requested courses</h3><ul className="mt-2 divide-y divide-gray-100 border-y border-gray-100">{request.courses.map((course, index) => <li key={course._id || index} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3 text-sm"><span className="font-medium text-gray-900">{course.courseCode}{course.courseName ? ` · ${course.courseName}` : ''}</span><span className="text-gray-600">{course.creditHours} credit hours</span></li>)}</ul></div>}
      </section>

      <section aria-labelledby="record-settlement-heading">
        <h2 id="record-settlement-heading" className="text-lg font-semibold text-gray-900">Settlement</h2>
        <dl className="mt-3 border-t border-gray-200">
          <Detail label="Option">{isPayment ? 'Pay now' : 'Next installment'}</Detail>
          <Detail label="Status">{status.label}</Detail>
          <Detail label="Created">{dateLabel(record.createdAt)}</Detail>
          {isPayment ? <>
            <Detail label="Payment method">{record.payment?.method === 'wallet' ? 'Wallet' : record.payment?.method === 'gateway' ? 'Payment gateway' : 'Unavailable'}</Detail>
            <Detail label="Attempt">{record.payment?.attempt ?? 'Unavailable'}</Detail>
            {record.payment?.gatewayProvider && <Detail label="Gateway provider">{record.payment.gatewayProvider}</Detail>}
            {record.payment?.gatewayTransactionId && <Detail label="Transaction reference"><span className="break-all">{record.payment.gatewayTransactionId}</span></Detail>}
            {record.payment?.paidAt && <Detail label="Paid">{dateLabel(record.payment.paidAt)}</Detail>}
            {record.payment?.failureReason && <Detail label="Failure reason">{record.payment.failureReason}</Detail>}
          </> : <>
            {record.deferral?.confirmedAt && <Detail label="Confirmed">{dateLabel(record.deferral.confirmedAt)}</Detail>}
            {record.deferral?.installmentLabel && <Detail label="Installment">{record.deferral.installmentLabel}</Detail>}
            {record.deferral?.installmentDueDate && <Detail label="Due date">{dateLabel(record.deferral.installmentDueDate)}</Detail>}
          </>}
          {record.document?.number && <Detail label="Document number">{record.document.number}</Detail>}
          {record.document?.issuedAt && <Detail label="Document issued">{dateLabel(record.document.issuedAt)}</Detail>}
          {record.reversal?.kind && <Detail label="Reversal">{record.reversal.kind}</Detail>}
          {record.reversal?.reversedAt && <Detail label="Reversed">{dateLabel(record.reversal.reversedAt)}</Detail>}
          {record.reversal?.reason && <Detail label="Reversal reason">{record.reversal.reason}</Detail>}
        </dl>
      </section>
    </div>

    {record.history?.length > 0 && <section aria-labelledby="record-history-heading" className="max-w-3xl"><h2 id="record-history-heading" className="text-lg font-semibold text-gray-900">Status history</h2><ol className="mt-3 divide-y divide-gray-100 border-t border-gray-200">{record.history.map((entry, index) => <li key={entry._id || index} className="flex flex-wrap justify-between gap-x-5 gap-y-1 py-3 text-sm"><span className="font-medium text-gray-900">{entry.from ? `${entry.from} → ${entry.to}` : entry.to}</span><time className="tabular-nums text-gray-600" dateTime={entry.at || undefined}>{dateLabel(entry.at)}</time></li>)}</ol></section>}
  </div>;
}
