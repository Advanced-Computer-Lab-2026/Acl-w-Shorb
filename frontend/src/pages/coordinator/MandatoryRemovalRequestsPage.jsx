// Req 65 (list), Req 66 (search by student ID or GUC email, course code, Advisor name or GUC email),
// Req 67 (filter by Advisor, status and submission date). Dates are Cairo calendar days, as on the server.
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Loader2, RotateCcw, Search } from 'lucide-react';
import PageShell from '../../components/PageShell';
import Button from '../../components/ui/Button';
import RemovalRequestsTable from '../../components/advising/RemovalRequestsTable';
import { inputClass, labelClass } from '../../components/offerings/fieldStyles';
import { mandatoryRemovalApi } from '../../api/mandatoryRemovalApi';
import useRemovalRequests from '../../hooks/useRemovalRequests';
import { REMOVAL_FILTERS, REMOVAL_STATUS_LABELS } from '../../constants/mandatoryRemovals';
import errorMessage from '../../utils/errorMessage';

const STATUS_TABS = [{ value: '', label: 'All' }, ...['pending', 'approved', 'rejected'].map((value) => ({ value, label: REMOVAL_STATUS_LABELS[value] }))];

export default function MandatoryRemovalRequestsPage() {
  const location = useLocation();
  const list = useRemovalRequests();
  const [advisors, setAdvisors] = useState({ options: [], error: '' });
  const [advisorAttempt, setAdvisorAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    mandatoryRemovalApi.advisorOptions({ signal: controller.signal })
      .then((options) => { if (!controller.signal.aborted) setAdvisors({ options, error: '' }); })
      .catch((error) => { if (!controller.signal.aborted) setAdvisors({ options: [], error: errorMessage(error, 'Could not load the Advisor list.') }); });
    return () => controller.abort();
  }, [advisorAttempt]);

  const status = list.params.get('status') || '';
  const filtered = Boolean(list.search.trim() || list.params.get('search') || REMOVAL_FILTERS.some((key) => list.params.get(key)));
  const blocked = list.loading || Boolean(list.dateError);

  return (
    <PageShell
      title="Mandatory-course removal requests"
      description="Advisors ask to take a failed or unattended course off a student's mandatory list. Open a request to approve or reject it."
      backTo="/coordinator"
      backLabel="Back to pending work"
      actions={<Button variant="secondary" onClick={list.refresh} loading={list.loading}>Refresh</Button>}
    >
      <section aria-label="Removal requests" className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="space-y-4 border-b border-gray-100 p-4 sm:p-5">
          <div role="group" aria-label="Request status" className="grid grid-cols-4 gap-1 rounded-xl bg-gray-100 p-1 sm:inline-flex">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.value || 'all'}
                type="button"
                aria-pressed={status === tab.value}
                onClick={() => list.update('status', tab.value)}
                className={`rounded-lg px-2 py-2 text-sm sm:px-4 font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${status === tab.value ? 'bg-white text-indigo-700 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,0.7fr)_minmax(0,0.7fr)]">
            <div className="min-w-0">
              <label htmlFor="removal-search" className={`${labelClass} mb-1 text-xs`}>Search</label>
              <div className="relative">
                <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <input id="removal-search" type="search" maxLength={100} value={list.search} onChange={(event) => list.setSearch(event.target.value)} placeholder="Student ID or email, course code, Advisor name or email" className={`${inputClass()} pl-9`} />
              </div>
            </div>
            <div className="min-w-0">
              <label htmlFor="removal-advisor" className={`${labelClass} mb-1 text-xs`}>Advisor</label>
              <select id="removal-advisor" value={list.params.get('advisor') || ''} onChange={(event) => list.update('advisor', event.target.value)} className={inputClass()}>
                <option value="">All Advisors</option>
                {advisors.options.map((advisor) => <option key={advisor.id} value={advisor.id}>{advisor.fullName} ({advisor.requestCount})</option>)}
              </select>
            </div>
            {[['from', 'Submitted from'], ['to', 'Submitted to']].map(([key, label]) => (
              <div key={key} className="min-w-0">
                <label htmlFor={`removal-${key}`} className={`${labelClass} mb-1 text-xs`}>{label}</label>
                <input id={`removal-${key}`} type="date" value={list.params.get(key) || ''} onChange={(event) => list.update(key, event.target.value)} className={inputClass(Boolean(list.dateError))} aria-invalid={Boolean(list.dateError)} aria-describedby={list.dateError ? 'removal-date-error' : undefined} />
              </div>
            ))}
          </div>
          {list.dateError && <p id="removal-date-error" role="alert" className="text-sm text-red-700">{list.dateError}</p>}
          {advisors.error && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-700">{advisors.error}<Button variant="secondary" onClick={() => setAdvisorAttempt((value) => value + 1)}>Retry</Button></div>}
          <div className="flex min-h-9 flex-wrap items-center justify-between gap-3">
            <p className="flex items-center text-sm text-gray-500" aria-live="polite">
              {!list.error && !list.dateError && (list.loading
                ? <><Loader2 aria-hidden="true" className="mr-1 h-4 w-4 animate-spin text-indigo-600" />Loading requests…</>
                : `${list.total} ${list.total === 1 ? 'request' : 'requests'}${filtered ? ` ${list.total === 1 ? 'matches' : 'match'}` : ''}`)}
            </p>
            {filtered && <button type="button" onClick={list.reset} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold text-indigo-600 hover:bg-indigo-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"><RotateCcw aria-hidden="true" className="h-4 w-4" />Clear search and filters</button>}
          </div>
        </div>

        <div className="p-4 sm:p-5"><RemovalRequestsTable list={list} listSearch={location.search} hasFilters={filtered} /></div>

        {list.totalPages > 1 && (
          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-gray-100 p-4 text-sm text-gray-600 sm:p-5">
            <Button variant="secondary" disabled={blocked || list.page <= 1} onClick={() => list.update('page', String(list.page - 1))}>Previous</Button>
            <span className="tabular-nums">Page {list.page} of {list.totalPages}</span>
            <Button variant="secondary" disabled={blocked || list.page >= list.totalPages} onClick={() => list.update('page', String(list.page + 1))}>Next</Button>
          </div>
        )}
      </section>
    </PageShell>
  );
}
