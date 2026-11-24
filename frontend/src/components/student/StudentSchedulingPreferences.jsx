import { useEffect, useId, useState } from 'react';
import { schedulingPreferenceApi } from '../../api/schedulingPreferenceApi';
import { textLinkClass } from '../ui/oxford';
import { Fact, Facts, RecordRow, RecordSheet } from '../requests/RequestReview';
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

  const retry = () => { setResult({ loading: true, data: null, error: '' }); setAttempt((value) => value + 1); };

  // A record sheet like the rest of the student record (components/requests/RequestReview.jsx).
  return (
    <section aria-labelledby={titleId} className="min-w-0 space-y-3">
      <h2 id={titleId} className="font-serif text-2xl font-semibold text-ink">Scheduling preferences</h2>
      <RecordSheet>
        {loading ? (
          <RecordRow label="Preferences"><p role="status" className="text-muted">Loading preferences…</p></RecordRow>
        ) : error ? (
          <RecordRow label="Preferences">
            <p role="alert" className="flex flex-wrap items-center gap-x-4 font-semibold text-maroon">{error}<button type="button" onClick={retry} className={textLinkClass}>Try again</button></p>
          </RecordRow>
        ) : (
          <>
            <RecordRow label="Submitted">
              <Facts>
                <Fact label="Term">{data?.term?.name || 'No active scheduling term'}</Fact>
                <Fact label="Last updated">{updateLabel ? <time dateTime={updatedAt.toISOString()}>{updateLabel}</time> : 'Not submitted'}</Fact>
              </Facts>
            </RecordRow>
            <RecordRow label="Priorities">
              {items.length ? (
                <ol className="space-y-2.5" aria-label="Preferences, highest priority first">
                  {items.map((item) => (
                    <li key={item._id || item.priority} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-2">
                      <span aria-label={`Priority ${item.priority}`} className="font-serif text-lg font-semibold tabular-nums leading-6 text-indigo-600">{item.priority}</span>
                      <div className="min-w-0">
                        <p className="font-semibold text-ink">{preferenceDescription(item)}</p>
                        {item.course?.name && <p className="text-sm text-muted">{item.course.name}</p>}
                        {item.note && <p className="mt-1 whitespace-pre-wrap break-words text-ink">{item.note}</p>}
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p role="status" className="text-muted">{data?.term
                  ? 'No preferences submitted for this term. The schedule can still be built from the academic and scheduling rules.'
                  : 'Preferences will appear here when a scheduling term is available.'}</p>
              )}
            </RecordRow>
            {data?.note && <RecordRow label="Student's note"><p className="max-w-prose whitespace-pre-wrap break-words text-ink">{data.note}</p></RecordRow>}
          </>
        )}
      </RecordSheet>
    </section>
  );
}
