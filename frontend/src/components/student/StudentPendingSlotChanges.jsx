import { useEffect, useId, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { getPendingSlotChangeRequestsForStudent } from '../../api/slotChangeApi';
import { COMPONENT_LABELS, labelFor } from '../../constants/student';
import errorMessage from '../../utils/errorMessage';
import AssignedSlot from './AssignedSlot';
import { textLinkClass } from '../ui/oxford';
import { Fact, Facts, RecordRow, RecordSheet } from '../requests/RequestReview';

export default function StudentPendingSlotChanges({ studentId }) {
  const titleId = useId();
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState({ loading: true, requests: [], error: '' });
  useEffect(() => {
    const controller = new AbortController();
    getPendingSlotChangeRequestsForStudent(studentId, { signal: controller.signal })
      .then((requests) => { if (!controller.signal.aborted) setResult({ loading: false, requests, error: '' }); })
      .catch((error) => { if (!controller.signal.aborted) setResult({ loading: false, requests: [], error: errorMessage(error, 'Pending slot-change requests could not be loaded.') }); });
    return () => controller.abort();
  }, [studentId, revision]);

  const retry = () => { setResult({ loading: true, requests: [], error: '' }); setRevision((value) => value + 1); };

  return (
    <section aria-labelledby={titleId} className="min-w-0 space-y-3">
      <h2 id={titleId} className="font-serif text-2xl font-semibold text-ink">Pending slot-change requests</h2>
      {result.loading ? <p role="status" className="flex items-center gap-2 text-muted"><Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />Loading pending requests…</p>
        : result.error ? <p role="alert" className="flex flex-wrap items-center gap-x-4 font-semibold text-maroon">{result.error}<button type="button" onClick={retry} className={textLinkClass}>Try again</button></p>
          : !result.requests.length ? <p className="border-y border-rule py-4 text-muted">No pending slot-change requests.</p>
            : (
              <RecordSheet>
                {result.requests.map((request) => (
                  <RecordRow key={request.id} label={`${request.course.code} ${labelFor(COMPONENT_LABELS, request.componentType).toLowerCase()}`}>
                    <Facts>
                      <Fact label="Current slot"><AssignedSlot slot={request.currentSlot} /></Fact>
                      <Fact label="Student's note"><span className="whitespace-pre-wrap">{request.preferenceNote || 'No note provided.'}</span></Fact>
                    </Facts>
                  </RecordRow>
                ))}
              </RecordSheet>
            )}
    </section>
  );
}
