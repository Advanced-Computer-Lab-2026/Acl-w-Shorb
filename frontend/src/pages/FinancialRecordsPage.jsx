import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, RotateCw } from 'lucide-react';
import { getFinancialRecords } from '../api/financialRecordApi';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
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
  day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo',
});

function amountLabel(record) {
  if (record.amount == null || !Number.isFinite(Number(record.amount))) return 'Unavailable';
  return new Intl.NumberFormat('en-EG', {
    style: 'currency', currency: record.currency || 'EGP',
  }).format(record.amount);
}

function RecordStatus({ status }) {
  const appearance = STATUS[status] || { label: status || 'Unavailable', color: 'gray' };
  return <Badge color={appearance.color}>{appearance.label}</Badge>;
}

function Student({ student }) {
  const name = student?.fullName || 'Student unavailable';
  return (
    <div className="min-w-0">
      {student?._id ? (
        <Link to={`/students/${student._id}`} className="break-words font-semibold text-indigo-700 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500">{name}</Link>
      ) : <p className="break-words font-semibold text-gray-900">{name}</p>}
      {student?.studentId && <p className="mt-1 text-sm text-gray-600">{student.studentId}</p>}
    </div>
  );
}

function Request({ request }) {
  const id = typeof request === 'string' ? request : request?._id;
  const courses = request?.courses?.map((course) => course.courseCode).filter(Boolean);
  return (
    <div>
      <p className="break-words font-medium text-gray-900">{courses?.length ? courses.join(', ') : 'Extra-hours request'}</p>
      <p className="mt-1 break-all text-xs text-gray-600">{id ? `Request ${id}` : 'Request unavailable'}</p>
    </div>
  );
}

function Settlement({ record }) {
  const deferred = record.settlementOption === 'defer_to_installment';
  return (
    <div>
      <p>{deferred ? 'Next installment' : 'Pay now'}</p>
      {!deferred && record.paymentMethod && <p className="mt-1 text-xs text-gray-600">{record.paymentMethod === 'wallet' ? 'Wallet' : 'Payment gateway'}</p>}
    </div>
  );
}

function Reference({ record }) {
  return (
    <div className="break-all">
      <p className="font-medium text-gray-900">{record.reference || 'Unavailable'}</p>
      {record.gatewayTransactionId && <p className="mt-1 text-xs text-gray-600">Gateway: {record.gatewayTransactionId}</p>}
    </div>
  );
}

function RecordDate({ record }) {
  const raw = record.paidAt || record.confirmedAt || record.createdAt;
  const date = raw ? new Date(raw) : null;
  const valid = date && !Number.isNaN(date.getTime());
  return (
    <div>
      {valid ? <time dateTime={date.toISOString()} className="whitespace-nowrap tabular-nums">{dateFormatter.format(date)}</time> : 'Unavailable'}
      <p className="mt-1 text-xs text-gray-600">{record.paidAt ? 'Paid' : record.confirmedAt ? 'Confirmed' : 'Created'}</p>
    </div>
  );
}

export default function FinancialRecordsPage() {
  const [result, setResult] = useState({ records: [], loading: true, error: '' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getFinancialRecords({ signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setResult({ records: data.financialRecords || [], loading: false, error: '' });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setResult({ records: [], loading: false, error: errorMessage(error, 'Financial records could not be loaded. Please try again.') });
      });
    return () => controller.abort();
  }, [attempt]);

  const reload = () => {
    setResult({ records: [], loading: true, error: '' });
    setAttempt((value) => value + 1);
  };
  const { records, loading, error } = result;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Financial Records</h1>
          <p className="mt-2 max-w-2xl text-gray-600">Extra-hours payments and deferred charges across all students. Each payment attempt is listed separately.</p>
        </div>
        <div className="shrink-0 self-start"><Button variant="secondary" icon={RotateCw} onClick={reload} disabled={loading}>{error ? 'Try again' : 'Refresh records'}</Button></div>
      </header>

      <section aria-label="Extra-hours financial records" aria-busy={loading} className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
        <div className="border-b border-gray-200 px-5 py-4">
          <p role="status" className="flex items-center gap-2 text-sm text-gray-600">
            {loading ? <><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />Loading financial records...</> : error ? 'Records unavailable' : `${records.length} financial record${records.length === 1 ? '' : 's'}`}
          </p>
        </div>
        {error ? (
          <div role="alert" className="px-5 py-10"><h2 className="font-semibold text-gray-900">Unable to load financial records</h2><p className="mt-2 text-gray-600">{error}</p></div>
        ) : !loading && records.length === 0 ? (
          <div className="px-5 py-12"><h2 className="text-lg font-semibold text-gray-900">No financial records yet</h2><p className="mt-2 text-gray-600">Extra-hours payment attempts and deferred charges will appear here once recorded.</p></div>
        ) : !loading && (
          <>
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full min-w-[64rem] table-fixed text-left text-sm text-gray-700">
                <caption className="sr-only">Extra-hours financial records for all students. Dates are shown in Cairo time.</caption>
                <thead className="bg-gray-50 text-gray-600"><tr>
                  <th scope="col" className="w-1/6 px-4 py-3 font-semibold">Student</th>
                  <th scope="col" className="w-1/6 px-4 py-3 font-semibold">Request</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Amount</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Settlement</th>
                  <th scope="col" className="w-1/6 px-4 py-3 font-semibold">Reference</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Date</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                </tr></thead>
                <tbody className="divide-y divide-gray-100">{records.map((record) => (
                  <tr key={record.id} className="align-top hover:bg-gray-50">
                    <td className="px-4 py-5"><Student student={record.student} /></td>
                    <td className="px-4 py-5"><Request request={record.extraHoursRequest} /></td>
                    <td className="px-4 py-5 text-right font-semibold tabular-nums text-gray-900">{amountLabel(record)}</td>
                    <td className="px-4 py-5"><Settlement record={record} /></td>
                    <td className="px-4 py-5"><Reference record={record} /></td>
                    <td className="px-4 py-5"><RecordDate record={record} /></td>
                    <td className="px-4 py-5"><RecordStatus status={record.status} /></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <ul className="divide-y divide-gray-200 lg:hidden">{records.map((record) => (
              <li key={record.id} className="space-y-5 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3"><Student student={record.student} /><RecordStatus status={record.status} /></div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-5 text-sm text-gray-700">
                  <div><dt className="mb-1 text-gray-600">Amount</dt><dd className="font-semibold tabular-nums text-gray-900">{amountLabel(record)}</dd></div>
                  <div><dt className="mb-1 text-gray-600">Settlement</dt><dd><Settlement record={record} /></dd></div>
                  <div className="col-span-2"><dt className="mb-1 text-gray-600">Request</dt><dd><Request request={record.extraHoursRequest} /></dd></div>
                  <div className="min-w-0"><dt className="mb-1 text-gray-600">Reference</dt><dd><Reference record={record} /></dd></div>
                  <div><dt className="mb-1 text-gray-600">Date</dt><dd><RecordDate record={record} /></dd></div>
                </dl>
              </li>
            ))}</ul>
          </>
        )}
      </section>
    </div>
  );
}
