// R97 (and the per-request history): payment attempts and deferred charges, each with its own
// settlement option and status, plus R94 document actions where a document exists.
import { Link } from 'react-router-dom';
import { Download, Eye } from 'lucide-react';
import Badge from '../../ui/Badge';
import {
  EXTRA_HOURS_FINANCIAL_STATUS_LABELS,
  EXTRA_HOURS_PAYMENT_METHOD_LABELS,
  EXTRA_HOURS_SETTLEMENT_OPTION_LABELS,
} from '../../../constants/student';
import { formatDate, formatMoney, recordDate } from '../../../utils/extraHoursSettlement';

const STATUS_COLORS = {
  succeeded: 'green', settled: 'green', outstanding: 'amber', failed: 'red', cancelled: 'gray', refunded: 'violet', voided: 'gray', initiated: 'gray',
};

const iconButton = 'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-indigo-700 hover:bg-indigo-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:text-gray-400';

export default function FinancialRecordsTable({ records, showRequest = false, onView, onDownload, downloading, caption }) {
  return (
    // `relative` makes this scroll box clip the table's sr-only labels too (they are absolutely
    // positioned); otherwise they sit past the viewport and the whole page scrolls sideways.
    <div className="relative overflow-x-auto rounded-2xl border border-gray-200 bg-white">
      <table className="w-full min-w-[68rem] text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-gray-50 text-gray-600">
          <tr>
            <th scope="col" className="px-5 py-3 font-medium">Date</th>
            {showRequest && <th scope="col" className="px-5 py-3 font-medium">Request</th>}
            <th scope="col" className="px-5 py-3 font-medium">Settlement option</th>
            <th scope="col" className="px-5 py-3 font-medium">Method · reference</th>
            <th scope="col" className="px-5 py-3 text-right font-medium">Amount</th>
            <th scope="col" className="px-5 py-3 font-medium">Status</th>
            <th scope="col" className="px-5 py-3 font-medium">Document</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {records.map((record) => {
            const deferred = record.kind === 'deferred_charge';
            return (
              <tr key={record.id} className="align-top">
                <td className="whitespace-nowrap px-5 py-4 text-gray-700">{formatDate(recordDate(record), true)}</td>
                {showRequest && (
                  <td className="px-5 py-4">
                    <Link
                      to={`/student/extra-hours/${record.requestId}`}
                      className="font-medium text-indigo-700 hover:text-indigo-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                    >
                      {record.term?.name || 'Term unavailable'}
                    </Link>
                    <span className="mt-0.5 block text-gray-500">{record.courseCodes?.join(', ') || '—'}</span>
                  </td>
                )}
                <td className="px-5 py-4 text-gray-900">
                  {EXTRA_HOURS_SETTLEMENT_OPTION_LABELS[record.option] || 'Not recorded'}
                  {deferred && record.installment?.label && (
                    <span className="mt-0.5 block text-gray-500">
                      {record.installment.label}{record.installment.dueDate ? ` · due ${formatDate(record.installment.dueDate)}` : ''}
                    </span>
                  )}
                </td>
                <td className="px-5 py-4">
                  <span className="block text-gray-900">
                    {deferred ? 'Deferred charge' : EXTRA_HOURS_PAYMENT_METHOD_LABELS[record.method] || 'Payment'}
                    {record.attempt ? ` · attempt ${record.attempt}` : ''}
                  </span>
                  <span className="mt-0.5 block whitespace-nowrap font-mono text-xs text-gray-500">{record.reference}</span>
                  {record.transactionReference && (
                    <span className="mt-0.5 block whitespace-nowrap font-mono text-xs text-gray-500">{record.transactionReference}</span>
                  )}
                </td>
                <td className="whitespace-nowrap px-5 py-4 text-right font-medium tabular-nums text-gray-900">{formatMoney(record.amount, record.currency)}</td>
                <td className="px-5 py-4">
                  <Badge color={STATUS_COLORS[record.status] || 'gray'}>
                    {EXTRA_HOURS_FINANCIAL_STATUS_LABELS[record.status] || record.status}
                  </Badge>
                </td>
                <td className="px-5 py-4">
                  {record.hasDocument ? (
                    <div className="flex gap-1 whitespace-nowrap">
                      <button type="button" className={iconButton} onClick={() => onView(record.requestId, record.id)}>
                        <Eye aria-hidden="true" className="h-4 w-4" />View
                        <span className="sr-only"> {deferred ? 'confirmation' : 'receipt'} {record.reference}</span>
                      </button>
                      <button
                        type="button"
                        className={iconButton}
                        disabled={downloading === record.id}
                        aria-busy={downloading === record.id}
                        onClick={() => onDownload(record.requestId, record.id)}
                      >
                        <Download aria-hidden="true" className="h-4 w-4" />PDF
                        <span className="sr-only"> for {record.reference}</span>
                      </button>
                    </div>
                  ) : (
                    <span className="text-gray-500">None<span className="sr-only">: unsuccessful attempts have no document</span></span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
