import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Download, Loader2, RotateCw } from 'lucide-react';
import { getAllFinancialRecords, getFinancialRecords } from '../api/financialRecordApi';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import { inputClass, labelClass, linkButtonClass } from '../components/offerings/fieldStyles';
import {
  FINANCIAL_RECORD_STATUS, formatAmount, formatDay, paymentMethodLabel, recordStatus, relevantDate,
  relevantDateKind, settlementLabel,
} from '../constants/financialRecords';
import errorMessage from '../utils/errorMessage';
import { financialRecordsCsv } from '../utils/financialRecordsCsv';

const EMPTY_FILTERS = { search: '', dateFrom: '', dateTo: '', settlementOption: '', status: '' };
const PAGE_SIZE = 50;

function RecordStatus({ status }) {
  const appearance = recordStatus(status);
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
  const method = record.settlementOption === 'pay_now' && paymentMethodLabel(record.paymentMethod);
  return (
    <div>
      <p>{settlementLabel(record.settlementOption)}</p>
      {method && <p className="mt-1 text-xs text-gray-600">{method}</p>}
    </div>
  );
}

function Reference({ record, backState }) {
  return (
    <div className="break-all">
      <Link to={`/financial-records/${record.id}`} state={backState} aria-label={`Open financial record ${record.reference || record.id}`} className="font-medium text-indigo-700 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500">{record.reference || 'Unavailable'}</Link>
      {record.gatewayTransactionId && <p className="mt-1 text-xs text-gray-600">Gateway: {record.gatewayTransactionId}</p>}
    </div>
  );
}

function RecordDate({ record }) {
  const raw = relevantDate(record);
  const label = formatDay(raw);
  return (
    <div>
      {label !== 'Unavailable' ? <time dateTime={new Date(raw).toISOString()} className="whitespace-nowrap tabular-nums">{label}</time> : label}
      <p className="mt-1 text-xs text-gray-600">{relevantDateKind(record)}</p>
    </div>
  );
}

export default function FinancialRecordsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [result, setResult] = useState({ records: [], total: 0, loading: true, error: '' });
  const [attempt, setAttempt] = useState(0);
  const [filters, setFilters] = useState(() => location.state?.filters || EMPTY_FILTERS);
  const [query, setQuery] = useState(() => location.state?.filters || EMPTY_FILTERS);
  const [page, setPage] = useState(() => location.state?.page || 1);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    getFinancialRecords({ ...query, page, pageSize: PAGE_SIZE }, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setResult({ records: data.financialRecords || [], total: data.total ?? 0, loading: false, error: '' });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setResult({ records: [], total: 0, loading: false, error: errorMessage(error, 'Financial records could not be loaded. Please try again.') });
      });
    return () => controller.abort();
  }, [query, page, attempt]);

  const reload = () => {
    setResult((current) => ({ ...current, loading: true, error: '' }));
    setAttempt((value) => value + 1);
  };
  const { records, total, loading, error } = result;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const firstShown = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const lastShown = Math.min(total, page * PAGE_SIZE);
  const hasFilters = Object.values(query).some(Boolean);
  const hasDraftFilters = Object.values(filters).some(Boolean);
  const updateFilter = (name, value) => setFilters((current) => ({ ...current, [name]: value }));
  const goToPage = (next) => {
    setPage(next);
    reload();
  };
  const applyFilters = (event) => {
    event.preventDefault();
    setQuery({ ...filters, search: filters.search.trim() });
    setPage(1);
    reload();
  };
  const clearFilters = () => {
    setFilters(EMPTY_FILTERS);
    setQuery(EMPTY_FILTERS);
    setPage(1);
    reload();
  };
  const openRecord = (record, event) => {
    if (event.target.closest('a, button')) return;
    navigate(`/financial-records/${record.id}`, { state: { filters: query, page } });
  };
  // R127: exports every record matching the applied filters, not just the page on screen.
  const exportRecords = async () => {
    setExporting(true);
    setExportError('');
    try {
      const all = await getAllFinancialRecords(query);
      const url = URL.createObjectURL(new Blob([financialRecordsCsv(all)], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `extra-hours-financial-records-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (err) {
      setExportError(errorMessage(err, 'The export could not be created. Please try again.'));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Financial Records</h1>
          <p className="mt-2 max-w-2xl text-gray-600">Extra-hours payments and deferred charges across all students. Each payment attempt is listed separately.</p>
        </div>
        <div className="flex flex-wrap gap-3 self-start">
          <Button variant="secondary" icon={exporting ? Loader2 : Download} onClick={exportRecords} disabled={loading || exporting || Boolean(error) || total === 0}>{exporting ? 'Exporting...' : 'Export CSV'}</Button>
          <Button variant="secondary" icon={RotateCw} onClick={reload} disabled={loading}>{error ? 'Try again' : 'Refresh records'}</Button>
        </div>
      </header>
      {exportError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{exportError}</p>}

      <section aria-label="Extra-hours financial records" aria-busy={loading} className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
        <form onSubmit={applyFilters} className="space-y-4 border-b border-gray-200 p-5" aria-label="Search and filter financial records">
          <div>
            <label htmlFor="financial-search" className={labelClass}>Search records</label>
            <input id="financial-search" type="search" maxLength={200} className={`${inputClass()} mt-2`} value={filters.search} onChange={(event) => updateFilter('search', event.target.value)} placeholder="Student ID, request ID or reference" aria-describedby="financial-search-help" />
            <p id="financial-search-help" className="mt-2 text-sm text-gray-600">Enter a full student ID (e.g. 58-2210), full request ID, transaction reference or deferred-charge reference.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="min-w-0"><label htmlFor="financial-date-from" className={labelClass}>From date</label><input id="financial-date-from" type="date" className={`${inputClass()} mt-2 min-w-0`} value={filters.dateFrom} max={filters.dateTo || undefined} onChange={(event) => updateFilter('dateFrom', event.target.value)} /></div>
            <div className="min-w-0"><label htmlFor="financial-date-to" className={labelClass}>To date</label><input id="financial-date-to" type="date" className={`${inputClass()} mt-2 min-w-0`} value={filters.dateTo} min={filters.dateFrom || undefined} onChange={(event) => updateFilter('dateTo', event.target.value)} /></div>
            <div><label htmlFor="financial-settlement" className={labelClass}>Settlement option</label><select id="financial-settlement" className={`${inputClass()} mt-2`} value={filters.settlementOption} onChange={(event) => updateFilter('settlementOption', event.target.value)}><option value="">All settlement options</option><option value="pay_now">{settlementLabel('pay_now')}</option><option value="defer_to_installment">{settlementLabel('defer_to_installment')}</option></select></div>
            <div><label htmlFor="financial-status" className={labelClass}>Status</label><select id="financial-status" className={`${inputClass()} mt-2`} value={filters.status} onChange={(event) => updateFilter('status', event.target.value)}><option value="">All statuses</option>{Object.entries(FINANCIAL_RECORD_STATUS).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}</select></div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="max-w-xl text-sm text-gray-600">Dates include the full day in Cairo time, using the paid, confirmed or creation date shown below. Export CSV downloads every record matching your applied filters.</p>
            <div className="flex items-center gap-3"><button type="button" className={linkButtonClass} disabled={loading || (!hasFilters && !hasDraftFilters)} onClick={clearFilters}>Clear filters</button><Button type="submit" disabled={loading}>Apply filters</Button></div>
          </div>
        </form>
        <div className="border-b border-gray-200 px-5 py-4">
          <p role="status" className="flex items-center gap-2 text-sm text-gray-600">
            {loading ? <><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />Loading financial records...</> : error ? 'Records unavailable' : `${total} financial record${total === 1 ? '' : 's'}${hasFilters ? ` ${total === 1 ? 'matches' : 'match'} your filters` : ''}${total > PAGE_SIZE ? ` · showing ${firstShown}–${lastShown}` : ''}`}
          </p>
        </div>
        {error ? (
          <div role="alert" className="px-5 py-10"><h2 className="font-semibold text-gray-900">Unable to load financial records</h2><p className="mt-2 text-gray-600">{error}</p></div>
        ) : !loading && records.length === 0 ? (
          <div className="px-5 py-12"><h2 className="text-lg font-semibold text-gray-900">{hasFilters ? 'No records match your filters' : 'No financial records yet'}</h2><p className="mt-2 text-gray-600">{hasFilters ? 'Check the full ID or reference, widen the date range, or clear the filters.' : 'Extra-hours payment attempts and deferred charges will appear here once recorded.'}</p></div>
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
                  <tr key={record.id} onClick={(event) => openRecord(record, event)} className="cursor-pointer align-top hover:bg-gray-50">
                    <td className="px-4 py-5"><Student student={record.student} /></td>
                    <td className="px-4 py-5"><Request request={record.extraHoursRequest} /></td>
                    <td className="px-4 py-5 text-right font-semibold tabular-nums text-gray-900">{formatAmount(record.amount, record.currency)}</td>
                    <td className="px-4 py-5"><Settlement record={record} /></td>
                    <td className="px-4 py-5"><Reference record={record} backState={{ filters: query, page }} /></td>
                    <td className="px-4 py-5"><RecordDate record={record} /></td>
                    <td className="px-4 py-5"><RecordStatus status={record.status} /></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <ul className="divide-y divide-gray-200 lg:hidden">{records.map((record) => (
              <li key={record.id} onClick={(event) => openRecord(record, event)} className="cursor-pointer space-y-5 p-5 hover:bg-gray-50">
                <div className="flex flex-wrap items-start justify-between gap-3"><Student student={record.student} /><RecordStatus status={record.status} /></div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-5 text-sm text-gray-700">
                  <div><dt className="mb-1 text-gray-600">Amount</dt><dd className="font-semibold tabular-nums text-gray-900">{formatAmount(record.amount, record.currency)}</dd></div>
                  <div><dt className="mb-1 text-gray-600">Settlement</dt><dd><Settlement record={record} /></dd></div>
                  <div className="col-span-2"><dt className="mb-1 text-gray-600">Request</dt><dd><Request request={record.extraHoursRequest} /></dd></div>
                  <div className="min-w-0"><dt className="mb-1 text-gray-600">Reference</dt><dd><Reference record={record} backState={{ filters: query, page }} /></dd></div>
                  <div><dt className="mb-1 text-gray-600">Date</dt><dd><RecordDate record={record} /></dd></div>
                </dl>
              </li>
            ))}</ul>
            {pageCount > 1 && (
              <nav aria-label="Financial records pages" className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 px-5 py-4">
                <p className="text-sm text-gray-600">Page {page} of {pageCount}</p>
                <div className="flex gap-3">
                  <Button variant="secondary" icon={ChevronLeft} onClick={() => goToPage(page - 1)} disabled={loading || page <= 1}>Previous</Button>
                  <Button variant="secondary" icon={ChevronRight} onClick={() => goToPage(page + 1)} disabled={loading || page >= pageCount}>Next</Button>
                </div>
              </nav>
            )}
          </>
        )}
      </section>
    </div>
  );
}
