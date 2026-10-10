import { useEffect, useId, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { schedulingPreferenceApi } from '../../api/schedulingPreferenceApi';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import errorMessage from '../../utils/errorMessage';
import { preferenceDescription } from '../../utils/schedulingPreferences';

export default function StudentSchedulingPreferences({ studentId }) {
  const titleId = useId();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ loading: true, data: null, error: '' });

  useEffect(() => {
    const controller = new AbortController();
    schedulingPreferenceApi.getStudentPreferences(studentId, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setResult({ loading: false, data, error: '' });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setResult({ loading: false, data: null, error: errorMessage(error, 'Scheduling preferences could not be loaded.') });
      });
    return () => controller.abort();
  }, [studentId, attempt]);

  const { loading, data, error } = result;
  const updatedAt = data?.updatedAt ? new Date(data.updatedAt) : null;
  const updateLabel = updatedAt && !Number.isNaN(updatedAt.getTime())
    ? new Intl.DateTimeFormat(undefined, { dateStyle: 'long', timeStyle: 'short' }).format(updatedAt)
    : null;
  const items = [...(data?.items || [])].sort((left, right) => left.priority - right.priority);

  return (
    <section aria-labelledby={titleId} className="min-w-0 space-y-5 rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id={titleId} className="text-xl font-semibold text-gray-900">Scheduling preferences</h2>
          <p className="mt-1 text-sm text-gray-500">Latest submitted preferences · Read only</p>
          {data?.term && <p className="mt-2 text-sm font-medium text-indigo-900">{data.term.name}</p>}
          {updateLabel && <p className="mt-1 text-xs text-gray-500">Last updated <time dateTime={updatedAt.toISOString()}>{updateLabel}</time></p>}
        </div>
        <Button variant="secondary" icon={RefreshCw} disabled={loading} onClick={() => {
          setResult({ loading: true, data: null, error: '' });
          setAttempt((value) => value + 1);
        }}>Refresh</Button>
      </div>

      {loading ? (
        <div role="status" className="flex items-center gap-2 py-6 text-sm text-gray-500"><Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />Loading preferences…</div>
      ) : error ? (
        <Alert variant="error">{error} Use Refresh to try again.</Alert>
      ) : (
        <>
          {data?.note && (
            <div className="rounded-lg bg-gray-50 p-4">
              <h3 className="text-sm font-semibold text-gray-900">Student note</h3>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm text-gray-600">{data.note}</p>
            </div>
          )}
          {items.length ? (
            <>
              <p className="text-sm text-gray-500">Priority 1 is the highest priority.</p>
              <ol className="space-y-3">
                {items.map((item) => (
                  <li key={item._id || item.priority} className="flex gap-3 rounded-xl border border-gray-200 p-4">
                    <span aria-label={`Priority ${item.priority}`} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-800">{item.priority}</span>
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-gray-900">{preferenceDescription(item)}</h3>
                      {item.course?.name && <p className="mt-1 text-xs text-gray-500">{item.course.name}</p>}
                      {item.note && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-gray-600">{item.note}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <div role="status" className="rounded-xl border border-dashed border-gray-300 px-5 py-8 text-center">
              <h3 className="font-semibold text-gray-900">{data?.term ? 'No submitted preferences for this term' : 'No active scheduling term'}</h3>
              <p className="mt-2 text-sm text-gray-500">{data?.term
                ? 'You can still create or update this student’s schedule using the academic and scheduling rules.'
                : 'Preferences will appear here when a scheduling term is available.'}</p>
            </div>
          )}
        </>
      )}
    </section>
  );
}
