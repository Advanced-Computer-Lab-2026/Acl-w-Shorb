import { useEffect, useMemo, useState } from 'react';
import { Activity, AlertCircle, CheckCircle2, ChevronDown, Download, Filter, Loader2, RotateCcw, Search, UserRound, X } from 'lucide-react';
import { scheduleActivityApi } from '../api/scheduleActivityApi';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import errorMessage from '../utils/errorMessage';

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function formatDate(value) {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : dateFormatter.format(date);
}

function actionLabel(action) {
  return action === 'reopened' ? 'Reopened' : 'Processed';
}

function ActivityTable({ activities }) {
  return (
    <div className="overflow-x-auto">
      <table className="min-w-[760px] w-full text-left">
        <caption className="sr-only">Schedule processing and reopening history</caption>
        <thead className="border-b border-gray-200 bg-gray-50 text-xs font-semibold uppercase tracking-wide text-gray-600">
          <tr>
            <th scope="col" className="px-5 py-3">Student ID</th>
            <th scope="col" className="px-5 py-3">Action</th>
            <th scope="col" className="px-5 py-3">Version</th>
            <th scope="col" className="px-5 py-3">Staff member</th>
            <th scope="col" className="px-5 py-3">Date and time</th>
            <th scope="col" className="px-5 py-3">Reopening reason</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 text-sm text-gray-700">
          {activities.map((activity) => {
            const reopened = activity.action === 'reopened';
            return (
              <tr key={activity.id} className="align-top transition-colors hover:bg-indigo-50/40">
                <td className="whitespace-nowrap px-5 py-4 font-mono text-xs font-semibold text-gray-900">{activity.studentId}</td>
                <td className="whitespace-nowrap px-5 py-4">
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${reopened ? 'bg-violet-50 text-violet-700 ring-violet-200' : 'bg-emerald-50 text-emerald-700 ring-emerald-200'}`}>
                    {reopened ? <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" /> : <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />}
                    {actionLabel(activity.action)}
                  </span>
                </td>
                <td className="whitespace-nowrap px-5 py-4 font-semibold tabular-nums text-gray-900">v{activity.scheduleVersion}</td>
                <td className="min-w-52 px-5 py-4">
                  <p className="font-medium text-gray-900">{activity.staff?.fullName || 'Staff member unavailable'}</p>
                  <p className="mt-1 break-all text-xs text-gray-500">{activity.staff?.email || 'Email unavailable'}</p>
                  <p className="mt-1 text-xs capitalize text-gray-500">{activity.staff?.role || 'Role unavailable'}</p>
                </td>
                <td className="whitespace-nowrap px-5 py-4 text-gray-600">{formatDate(activity.occurredAt)}</td>
                <td className="max-w-xs px-5 py-4 leading-5 text-gray-600">{activity.reopeningReason || '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function ScheduleActivityHistoryPage({ studentId = null, studentName = null }) {
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState('');
  const [action, setAction] = useState('');
  const [dateRange, setDateRange] = useState('all');
  const [customDatesOpen, setCustomDatesOpen] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  const filterParams = useMemo(() => {
    if (dateRange === 'custom') return { action, search: search.trim(), from, to };
    if (dateRange === 'all') return { action, search: search.trim() };
    const start = new Date();
    start.setDate(start.getDate() - Number(dateRange));
    return {
      action,
      search: search.trim(),
      from: start.toISOString().slice(0, 10),
      to: new Date().toISOString().slice(0, 10),
    };
  }, [action, dateRange, from, search, to]);

  useEffect(() => {
    const controller = new AbortController();
    const request = studentId
      ? scheduleActivityApi.getForStudent(studentId, filterParams)
      : scheduleActivityApi.getAll(filterParams);

    request
      .then((result) => {
        if (!controller.signal.aborted) setActivities(result.activities || []);
      })
      .catch((requestError) => {
        if (!controller.signal.aborted) setError(errorMessage(requestError, 'Schedule activity history could not be loaded.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  // Filter state is intentionally part of the request identity so the server returns the
  // same filtered result that the table displays.
  }, [filterParams, studentId, attempt]);

  async function exportHistory() {
    setExporting(true);
    setExportError('');
    try {
      const response = studentId
        ? await scheduleActivityApi.exportForStudent(studentId, filterParams)
        : await scheduleActivityApi.exportAll(filterParams);
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = studentId ? 'student-schedule-activity-history.csv' : 'schedule-activity-history.csv';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (requestError) {
      setExportError(errorMessage(requestError, 'The schedule history export could not be downloaded.'));
    } finally {
      setExporting(false);
    }
  }

  const title = studentId ? `${studentName || 'Student'} schedule history` : 'Schedule activity history';
  const description = studentId
    ? 'Automatically recorded processing and reopening actions for this advising student.'
    : 'Automatically recorded processing and reopening actions for all advising students.';

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-gray-900">{title}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-600">{description}</p>
        </div>
        {!loading && !error && (
          <div className="flex items-center gap-4">
            <p className="text-sm text-gray-500">{activities.length} {activities.length === 1 ? 'entry' : 'entries'}</p>
            <Button variant="secondary" icon={Download} loading={exporting} loadingText="Exporting…" onClick={exportHistory}>Export CSV</Button>
          </div>
        )}
      </header>

      <section aria-labelledby="history-filters-title" className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Filter aria-hidden="true" className="h-4 w-4 text-indigo-600" />
            <h2 id="history-filters-title" className="text-sm font-semibold text-gray-900">Refine history</h2>
          </div>
          {(search || action || dateRange !== 'all' || from || to) && (
            <button
              type="button"
              onClick={() => {
                setAction('');
                setSearch('');
                setDateRange('all');
                setFrom('');
                setTo('');
                setCustomDatesOpen(false);
              }}
              className="inline-flex items-center gap-1 rounded text-sm font-medium text-gray-600 hover:text-gray-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
            >
              <X aria-hidden="true" className="h-4 w-4" />Clear filters
            </button>
          )}
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <label className="block text-sm font-medium text-gray-700">
            <span className="mb-1.5 block">Search</span>
            <span className="relative block">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Student ID or staff"
                className="block w-full rounded-lg border border-gray-300 bg-white py-2.5 pl-9 pr-3 text-sm text-gray-900 placeholder:text-gray-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </span>
          </label>
          <label className="block text-sm font-medium text-gray-700">
            <span className="mb-1.5 block">Action</span>
            <select
              value={action}
              onChange={(event) => setAction(event.target.value)}
              className="block w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            >
              <option value="">All actions</option>
              <option value="processed">Processed</option>
              <option value="reopened">Reopened</option>
            </select>
          </label>
          <label className="block text-sm font-medium text-gray-700">
            <span className="mb-1.5 block">Date range</span>
            <select
              value={dateRange}
              onChange={(event) => {
                setDateRange(event.target.value);
                if (event.target.value === 'custom') setCustomDatesOpen(true);
              }}
              className="block w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            >
              <option value="all">All time</option>
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
              <option value="custom">Custom range</option>
            </select>
          </label>
        </div>
        {dateRange === 'custom' && (
          <div className="mt-4 border-t border-gray-100 pt-4">
            <button
              type="button"
              onClick={() => setCustomDatesOpen((open) => !open)}
              className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-700 hover:text-indigo-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
              aria-expanded={customDatesOpen}
            >
              <ChevronDown aria-hidden="true" className={`h-4 w-4 transition-transform ${customDatesOpen ? 'rotate-180' : ''}`} />
              Choose custom dates
            </button>
            {customDatesOpen && (
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium text-gray-700">
                  <span className="mb-1.5 block">From</span>
                  <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="block w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200" />
                </label>
                <label className="block text-sm font-medium text-gray-700">
                  <span className="mb-1.5 block">To</span>
                  <input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="block w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200" />
                </label>
              </div>
            )}
          </div>
        )}
      </section>
      {exportError && <p role="alert" className="text-sm text-red-700">{exportError}</p>}

      {loading ? (
        <div role="status" className="flex min-h-64 items-center justify-center gap-3 rounded-2xl border border-gray-200 bg-white text-sm text-gray-600">
          <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin text-indigo-600" />Loading schedule history…
        </div>
      ) : error ? (
        <div role="alert" className="flex flex-col gap-4 rounded-2xl border border-red-200 bg-red-50 p-5 text-red-800 sm:flex-row sm:items-center">
          <div className="flex flex-1 items-start gap-3">
            <AlertCircle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
            <p className="text-sm">{error}</p>
          </div>
          <Button
            variant="secondary"
            icon={Activity}
            onClick={() => {
              setLoading(true);
              setError('');
              setAttempt((value) => value + 1);
            }}
          >
            Try again
          </Button>
        </div>
      ) : activities.length === 0 ? (
        <EmptyState
          icon={UserRound}
          title="No schedule activity yet"
          description={studentId ? 'Processing and reopening actions for this student will appear here automatically.' : 'Processing and reopening actions will appear here automatically.'}
        />
      ) : (
        <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm" aria-label="Schedule activity entries">
          <ActivityTable activities={activities} />
        </section>
      )}
    </div>
  );
}
