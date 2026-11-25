// R98-R101, R127: extra-hours payments and deferred charges across all students, for the Administrator and the
// Coordinator. Same list layout as the other lists: the shared filter bar (filters apply as they change, the search
// once typing stops), one table where the whole row opens the record, the shared pager.
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Download } from 'lucide-react';
import { getAllFinancialRecords, getFinancialRecords } from '../api/financialRecordApi';
import DateField from '../components/ui/DateField';
import { textLinkClass } from '../components/ui/oxford';
import {
  FilterBar, FilterSelect, Pager, ResultLine, StatusText,
} from '../components/requests/RequestList';
import {
  FINANCIAL_RECORD_STATUS, formatAmount, formatDay, paymentMethodLabel, recordStatus, relevantDate,
  relevantDateKind, settlementLabel,
} from '../constants/financialRecords';
import { chipDate } from '../utils/requestStatus';
import errorMessage from '../utils/errorMessage';
import { financialRecordsCsv } from '../utils/financialRecordsCsv';

const EMPTY_FILTERS = { search: '', dateFrom: '', dateTo: '', settlementOption: '', status: '' };
const PAGE_SIZE = 50;
const SEARCH_DELAY = 300;
const th = 'px-3 py-3 text-left text-sm font-semibold text-indigo-600 first:pl-1 last:pr-1';
const td = 'px-3 py-4 align-top first:pl-1 last:pr-1';

export default function FinancialRecordsPage() {
  const location = useLocation();
  const [result, setResult] = useState({ key: null, records: [], total: 0, error: '' });
  const [attempt, setAttempt] = useState(0);
  const [filters, setFilters] = useState(() => location.state?.filters || EMPTY_FILTERS);
  const [searchText, setSearchText] = useState(() => (location.state?.filters || EMPTY_FILTERS).search);
  const [page, setPage] = useState(() => location.state?.page || 1);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  // The search reaches the filters (and the API) once typing stops; it is an exact match on the server.
  useEffect(() => {
    if (searchText.trim() === filters.search) return undefined;
    const timer = setTimeout(() => { setFilters((current) => ({ ...current, search: searchText.trim() })); setPage(1); }, SEARCH_DELAY);
    return () => clearTimeout(timer);
  }, [searchText, filters.search]);

  const dateError = filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo ? '"From" must be on or before "To".' : '';
  const key = JSON.stringify({ filters, page, attempt });
  useEffect(() => {
    if (dateError) return undefined;
    const controller = new AbortController();
    getFinancialRecords({ ...filters, page, pageSize: PAGE_SIZE }, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setResult({ key, records: data.financialRecords || [], total: data.total ?? 0, error: '' }); })
      .catch((error) => { if (!controller.signal.aborted) setResult({ key, records: [], total: 0, error: errorMessage(error, 'Financial records could not be loaded.') }); });
    return () => controller.abort();
  }, [key, filters, page, dateError]);

  const loading = !dateError && result.key !== key;
  const { records, total, error } = result;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasFilters = Object.values(filters).some(Boolean) || Boolean(searchText.trim());
  const setFilter = (name, value) => { setFilters((current) => ({ ...current, [name]: value })); setPage(1); };
  const clearFilters = () => { setFilters(EMPTY_FILTERS); setSearchText(''); setPage(1); };
  const backState = { filters, page };

  // R127: exports every record matching the filters, not just the page on screen.
  const exportRecords = async () => {
    setExporting(true);
    setExportError('');
    try {
      const all = await getAllFinancialRecords(filters);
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

  const chips = [
    filters.dateFrom && { key: 'from', label: `From ${chipDate(filters.dateFrom)}`, onRemove: () => setFilter('dateFrom', '') },
    filters.dateTo && { key: 'to', label: `To ${chipDate(filters.dateTo)}`, onRemove: () => setFilter('dateTo', '') },
  ].filter(Boolean);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-serif text-4xl font-semibold text-ink">Financial Records</h1>
        <button type="button" onClick={exportRecords} disabled={loading || exporting || Boolean(error) || total === 0} className={textLinkClass}>
          <Download aria-hidden="true" className="h-4 w-4" />{exporting ? 'Exporting…' : 'Export CSV'}
        </button>
      </div>
      {exportError && <p role="alert" className="font-semibold text-maroon">{exportError}</p>}

      <FilterBar
        label="Financial record filters"
        search={{ label: 'Search', value: searchText, onChange: setSearchText, maxLength: 200, placeholder: 'Full student ID, request ID or reference' }}
        fields={<>
          <FilterSelect label="Status" placeholder="All statuses" value={filters.status} onChange={(value) => setFilter('status', value)} options={Object.entries(FINANCIAL_RECORD_STATUS).map(([value, { label }]) => ({ value, label }))} />
          <FilterSelect label="Settlement" placeholder="All options" value={filters.settlementOption} onChange={(value) => setFilter('settlementOption', value)} options={[{ value: 'pay_now', label: settlementLabel('pay_now') }, { value: 'defer_to_installment', label: settlementLabel('defer_to_installment') }]} />
        </>}
        more={<>
          {/* Dates are whole days in Cairo time, using the paid, confirmed or creation date shown in the table. */}
          <DateField label="From (Cairo)" value={filters.dateFrom} onChange={(value) => setFilter('dateFrom', value)} invalid={Boolean(dateError)} />
          <DateField label="To (Cairo)" value={filters.dateTo} onChange={(value) => setFilter('dateTo', value)} invalid={Boolean(dateError)} />
        </>}
        moreCount={chips.length}
        chips={chips}
        canClear={hasFilters}
        onClear={clearFilters}
        dateError={dateError}
      />

      <div className="space-y-3">
        <ResultLine loading={loading} count={total} noun="record" hidden={Boolean(error || dateError)} />
        {error ? (
          <p role="alert" className="flex flex-wrap items-center gap-x-4 border-y border-rule py-4 font-semibold text-maroon">{error}<button type="button" onClick={() => setAttempt((n) => n + 1)} className={textLinkClass}>Try again</button></p>
        ) : !dateError && (
          <div className={`overflow-x-auto transition-opacity ${loading ? 'opacity-60' : ''}`}>
            <table aria-busy={loading} className="w-full min-w-[56rem] border-t-2 border-indigo-600 text-[15px]">
              <caption className="sr-only">Extra-hours financial records, newest first. Dates are in Cairo time. Open a reference to see the record.</caption>
              <thead>
                <tr className="border-b border-[#75818a]">
                  <th scope="col" className={th}>Reference</th>
                  <th scope="col" className={th}>Student</th>
                  <th scope="col" className={th}>Courses</th>
                  <th scope="col" className={`${th} text-right`}>Amount</th>
                  <th scope="col" className={th}>Settlement</th>
                  <th scope="col" className={th}>Date</th>
                  <th scope="col" className={th}>Status</th>
                </tr>
              </thead>
              <tbody>
                {!records.length && !loading ? (
                  <tr className="border-b border-rule"><td colSpan={7} className={`${td} text-muted`}>{hasFilters ? 'No records match these filters. Search needs a full ID or reference.' : 'No financial records yet.'}</td></tr>
                ) : records.map((record) => {
                  const courses = record.extraHoursRequest?.courses?.map((course) => course.courseCode).filter(Boolean);
                  const method = record.settlementOption === 'pay_now' && paymentMethodLabel(record.paymentMethod);
                  const raw = relevantDate(record);
                  const status = recordStatus(record.status);
                  return (
                    <tr key={record.id} className="relative border-b border-rule transition-colors hover:bg-white focus-within:bg-white">
                      <td className={`${td} whitespace-nowrap`}>
                        {/* The reference stretches over the whole row, so the row opens the record. */}
                        <Link to={`/financial-records/${record.id}`} state={backState} className="font-semibold text-ink after:absolute after:inset-0 after:content-[''] hover:underline hover:decoration-1 hover:underline-offset-4 focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-indigo-600">
                          {record.reference || 'No reference'}
                        </Link>
                      </td>
                      <td className={td}>
                        <span className="block text-ink">{record.student?.fullName || 'Student unavailable'}</span>
                        {record.student?.studentId && <span className="block text-sm tabular-nums text-muted">{record.student.studentId}</span>}
                      </td>
                      <td className={`${td} text-ink`}>{courses?.length ? courses.join(', ') : <span className="text-muted">—</span>}</td>
                      <td className={`${td} whitespace-nowrap text-right font-semibold tabular-nums text-ink`}>{formatAmount(record.amount, record.currency)}</td>
                      <td className={td}>
                        <span className="block text-ink">{settlementLabel(record.settlementOption)}</span>
                        {method && <span className="block text-sm text-muted">{method}</span>}
                      </td>
                      <td className={`${td} whitespace-nowrap`}>
                        <span className="block tabular-nums text-ink">{formatDay(raw)}</span>
                        <span className="block text-sm text-muted">{relevantDateKind(record)}</span>
                      </td>
                      <td className={td}><StatusText status={record.status} label={status.label} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pager page={page} totalPages={pageCount} disabled={loading} onPage={setPage} />
      </div>
    </div>
  );
}
