import TableLoading from '../components/ui/TableLoading';
import { useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { scheduleActivityApi } from '../api/scheduleActivityApi';
import DateField from '../components/ui/DateField';
import { SelectField } from '../components/ui/FormFields';
import { textLinkClass } from '../components/ui/oxford';
import { FilterBar, FilterSelect, ResultLine, StatusText } from '../components/requests/RequestList';
import errorMessage from '../utils/errorMessage';
import '../components/ui/RecordTable.css';
import '../components/ui/DataCard.css';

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

// The table inside the same white card as the course offerings (DataCard.css). On a student's record the student
// column is left out.
function ActivityTable({ activities, showStudent }) {
  return (
    <div className="relative overflow-x-auto" role="region" aria-label="Schedule activity" tabIndex={0}>
      <table className="record-table min-w-[44rem]">
        <caption className="sr-only">Schedule processing and reopening history, newest first</caption>
        <thead>
          <tr>
            {showStudent && <th scope="col">Student ID</th>}
            <th scope="col">Action</th>
            <th scope="col">Version</th>
            <th scope="col">Staff member</th>
            <th scope="col">Date and time</th>
            <th scope="col">Reopening reason</th>
          </tr>
        </thead>
        <tbody>
          {activities.map((activity) => (
            <tr key={activity.id}>
              {showStudent && <td className="whitespace-nowrap tabular-nums text-ink">{activity.studentId}</td>}
              <td className="whitespace-nowrap"><StatusText status={activity.action === 'reopened' ? 'pending' : 'processed'} label={actionLabel(activity.action)} /></td>
              <td className="whitespace-nowrap tabular-nums text-ink">v{activity.scheduleVersion}</td>
              <td className="min-w-[11rem]">
                <span className="block text-ink">{activity.staff?.fullName || 'Staff member unavailable'}</span>
                <span className="block break-all text-sm text-muted">{activity.staff?.email || 'Email unavailable'}</span>
                <span className="block text-sm capitalize text-muted">{activity.staff?.role || 'Role unavailable'}</span>
              </td>
              <td className="whitespace-nowrap tabular-nums text-ink">{formatDate(activity.occurredAt)}</td>
              <td className="max-w-xs text-ink">{activity.reopeningReason || <span className="text-muted">—</span>}</td>
            </tr>
          ))}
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
    // Deferred so the loading state also shows while filters change (not only on the first load).
    const timer = setTimeout(() => {
    setLoading(true);
    setError('');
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
    }, 0);

    return () => { clearTimeout(timer); controller.abort(); };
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

  const exportButton = !loading && !error && (
    <button type="button" onClick={exportHistory} disabled={exporting} className={textLinkClass}>
      <Download aria-hidden="true" className="h-4 w-4" />{exporting ? 'Exporting…' : 'Export CSV'}
    </button>
  );
  const filtered = Boolean(search || action || dateRange !== 'all' || from || to);
  const clearFilters = () => { setAction(''); setSearch(''); setDateRange('all'); setFrom(''); setTo(''); };

  return (
    <section aria-label={studentId ? `${studentName || 'Student'}'s schedule history` : 'Schedule activity'} className="space-y-6">
      {/* On a student's record the tab names the page, so only the standalone page has a title. */}
      {!studentId && (
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="font-serif text-4xl font-semibold text-ink">Schedule activity</h1>
          {exportButton}
        </div>
      )}

      <FilterBar
        label="Schedule history filters"
        stretch
        search={{ label: 'Search', value: search, onChange: setSearch, placeholder: studentId ? 'Staff name or email' : 'Student ID or staff' }}
        fields={<>
          <FilterSelect label="Action" placeholder="All actions" value={action} onChange={setAction} options={[{ value: 'processed', label: 'Processed' }, { value: 'reopened', label: 'Reopened' }]} />
          <SelectField
            appearance="filter"
            label="Date range"
            value={dateRange}
            onChange={setDateRange}
            options={[{ value: 'all', label: 'All time' }, { value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 90 days' }, { value: 'custom', label: 'Custom range' }]}
          />
          {dateRange === 'custom' && <>
            <DateField label="From" value={from} onChange={setFrom} />
            <DateField label="To" value={to} onChange={setTo} />
          </>}
        </>}
        canClear={filtered}
        onClear={clearFilters}
      />
      {exportError && <p role="alert" className="font-semibold text-maroon">{exportError}</p>}

      {error ? (
        <div role="alert" className="flex flex-wrap items-center gap-x-4 border-y border-rule py-4">
          <p className="font-semibold text-maroon">{error}</p>
          <button type="button" className={textLinkClass} onClick={() => { setLoading(true); setError(''); setAttempt((value) => value + 1); }}>Try again</button>
        </div>
      ) : (
        <TableLoading loading={loading && !activities.length} initialHeight={360} label="Loading schedule history">
        <div aria-busy={loading} className={`data-card record-table-surface space-y-3 transition-opacity ${loading ? 'opacity-60' : ''}`}>
          <div className="flex flex-wrap items-center justify-between gap-x-4">
            <ResultLine loading={loading} count={activities.length} noun="entry" plural="entries" />
            {studentId && exportButton}
          </div>
          {!loading && activities.length === 0
            ? <p className="border-y border-rule py-4 text-muted">{filtered ? 'No entries match these filters.' : studentId ? 'No processing or reopening yet for this student.' : 'No processing or reopening yet.'}</p>
            : <ActivityTable activities={activities} showStudent={!studentId} />}
        </div>
        </TableLoading>
      )}
    </section>
  );
}
