import { useEffect, useState } from 'react';
import { Activity, AlertCircle, CheckCircle2, Loader2, RotateCcw, UserRound } from 'lucide-react';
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

  useEffect(() => {
    const controller = new AbortController();
    const request = studentId
      ? scheduleActivityApi.getForStudent(studentId)
      : scheduleActivityApi.getAll();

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
  }, [attempt, studentId]);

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
        {!loading && !error && <p className="text-sm text-gray-500">{activities.length} {activities.length === 1 ? 'entry' : 'entries'}</p>}
      </header>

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
