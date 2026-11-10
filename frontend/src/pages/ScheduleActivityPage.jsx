import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import useAuth from '../context/useAuth';
import useStaffReport from '../hooks/useStaffReport';
import { exportActivity, loadActivity } from '../api/staffReportsApi';
import PageShell from '../components/PageShell';
import Button from '../components/ui/Button';
import Alert from '../components/ui/Alert';
import { SelectField, TextField } from '../components/ui/FormFields';
import errorMessage from '../utils/errorMessage';

const dateTime = (value) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

function HistoryFilters({ params, onApply }) {
  const [search, setSearch] = useState(params.get('search') || '');
  const [action, setAction] = useState(params.get('action') || '');
  const [from, setFrom] = useState(params.get('from') || '');
  const [to, setTo] = useState(params.get('to') || '');
  return <form onSubmit={(e) => { e.preventDefault(); onApply({ search, action, from, to }); }} className="grid items-end gap-4 sm:grid-cols-2 xl:grid-cols-5">
    <TextField label="Student ID or staff name/email" type="search" maxLength={150} value={search} onChange={setSearch} />
    <SelectField label="Action" value={action} onChange={setAction} placeholder="All actions" options={[{ value: 'processed', label: 'Processed' }, { value: 'reopened', label: 'Reopened' }]} />
    <TextField label="From date (Cairo)" type="date" value={from} onChange={setFrom} max={to || undefined} />
    <TextField label="To date (Cairo)" type="date" value={to} onChange={setTo} min={from || undefined} />
    <div className="flex gap-2"><Button type="submit">Apply filters</Button><Button variant="secondary" onClick={() => onApply({})}>Clear</Button></div>
  </form>;
}

export default function ScheduleActivityPage() {
  const { studentId } = useParams();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const query = Object.fromEntries(['search', 'action', 'from', 'to', 'page'].filter((key) => params.get(key)).map((key) => [key, params.get(key)]));
  if (studentId) query.student = studentId;
  const report = useStaffReport(loadActivity, query);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const apply = (values) => { setExportError(''); setParams(Object.fromEntries(Object.entries(values).filter(([, value]) => value))); };
  const download = async () => {
    setExporting(true); setExportError('');
    try { await exportActivity(query); } catch (e) { setExportError(errorMessage(e, 'History could not be exported. Try again.')); }
    finally { setExporting(false); }
  };
  const data = report.data;
  const exportButton = <Button variant="secondary" loading={exporting} disabled={!data || !data.total || report.loading} onClick={download}>Export filtered history</Button>;
  const content = <>
    <HistoryFilters key={params.toString()} params={params} onApply={apply} />
    {exportError && <Alert>{exportError}</Alert>}
    {report.error ? <div className="space-y-4"><Alert>{report.error}</Alert><Button variant="secondary" onClick={report.reload}>Try again</Button></div> : report.loading ? <p role="status">Loading activity history...</p> : <>
      <p role="status" className="text-sm text-gray-600">{data.total} matching {data.total === 1 ? 'entry' : 'entries'}. Export includes all matching pages.</p>
      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Advising schedule processing and reopening history, Cairo time</caption>
          <thead className="bg-gray-50 text-gray-700"><tr>{['Student', 'Action / version', 'Staff member', 'Date and time', 'Reopening reason'].map((h) => <th key={h} scope="col" className="whitespace-nowrap px-4 py-3 font-semibold">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-gray-200">{data.entries.map((entry) => <tr key={entry._id}>
            <td className="px-4 py-4"><span className="whitespace-nowrap font-semibold">{entry.studentId}</span>{entry.studentName && <span className="block">{entry.studentName}</span>}</td>
            <td className="px-4 py-4 capitalize">{entry.action}<span className="block whitespace-nowrap text-gray-600">Version {entry.scheduleRevision}</span></td>
            <td className="px-4 py-4"><span className="block font-medium">{entry.actor?.fullName || 'Not recorded'}</span><span className="block break-all">{entry.actor?.email || 'Not recorded'}</span><span className="capitalize text-gray-600">{entry.actor?.role || 'Not recorded'}</span></td>
            <td className="whitespace-nowrap px-4 py-4">{dateTime(entry.at)}</td><td className="min-w-48 max-w-md whitespace-pre-wrap break-words px-4 py-4">{entry.reason || '—'}</td>
          </tr>)}</tbody>
        </table>
        {!data.entries.length && <p className="p-6 text-gray-600">No activity matches these filters. Processing and reopening actions appear here automatically.</p>}
      </div>
      <nav aria-label="History pages" className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="secondary" disabled={data.page <= 1} onClick={() => apply({ ...Object.fromEntries(params), page: data.page - 1 })}>Previous</Button>
        <span className="text-sm text-gray-600">Page {data.page} of {Math.max(1, Math.ceil(data.total / data.pageSize))}</span>
        <Button variant="secondary" disabled={data.page * data.pageSize >= data.total} onClick={() => apply({ ...Object.fromEntries(params), page: data.page + 1 })}>Next</Button>
      </nav>
    </>}
  </>;
  if (studentId) return <section className="space-y-6" aria-labelledby="student-activity-heading">
    <header className="flex flex-wrap items-end justify-between gap-4"><div><h2 id="student-activity-heading" className="text-2xl font-semibold text-gray-900">Schedule activity history</h2>
      <p className="mt-1 text-gray-600">Processing and reopening actions. Dates and times are shown in Cairo time.</p></div>{exportButton}</header>
    {content}
  </section>;
  return <PageShell title="Schedule activity history" description="Processing and reopening actions for advising students. Dates and times are shown in Cairo time."
    backTo={user.role === 'coordinator' ? '/coordinator' : '/admin'} backLabel="Back to dashboard" actions={exportButton}>{content}</PageShell>;
}
