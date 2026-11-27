// What an advising student has asked for, shown where their schedule is built (StudentRecordSchedulePage):
//   StudentPreferences       Req 58: the priorities (and their notes) for the "Preferences" row of the editor's sheet
//   PendingSlotChangesNote   Req 47: one line naming the pending slot-change requests, each linking to its review;
//                            nothing at all when there are none
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { schedulingPreferenceApi } from '../../api/schedulingPreferenceApi';
import { getPendingSlotChangeRequestsForStudent } from '../../api/slotChangeApi';
import { COMPONENT_LABELS, labelFor } from '../../constants/student';
import { preferenceDescription } from '../../utils/schedulingPreferences';
import errorMessage from '../../utils/errorMessage';
import { textLinkClass } from '../ui/oxford';

const inlineLink = `${textLinkClass} !min-h-0`;

// Loads once per student; "Try again" reloads.
function useLoad(load, studentId) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  useEffect(() => {
    const controller = new AbortController();
    load(studentId, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setState({ loading: false, data, error: '' }); })
      .catch((err) => { if (!controller.signal.aborted) setState({ loading: false, data: null, error: errorMessage(err, 'Could not be loaded.') }); });
    return () => controller.abort();
  }, [load, studentId, attempt]);
  return { ...state, retry: () => { setState({ loading: true, data: null, error: '' }); setAttempt((n) => n + 1); } };
}

const loadPreferences = (id, config) => schedulingPreferenceApi.getStudentPreferences(id, config);

export function StudentPreferences({ studentId }) {
  const { loading, data, error, retry } = useLoad(loadPreferences, studentId);
  if (loading) return <p role="status" className="text-muted">Loading preferences…</p>;
  if (error) return <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">{error}<button type="button" onClick={retry} className={inlineLink}>Try again</button></p>;
  const items = [...(data?.items || [])].sort((a, b) => a.priority - b.priority);
  if (!items.length) return <p className="text-muted">{data?.term ? 'None submitted for this term.' : 'No scheduling term is open.'}</p>;
  return (
    <div className="space-y-2">
      <ol className="flex flex-wrap gap-x-8 gap-y-2" aria-label="Preferences, highest priority first">
        {items.map((item) => (
          <li key={item._id || item.priority} className="min-w-0 text-ink">
            {preferenceDescription(item)}
            {item.course?.name && <span className="text-muted"> · {item.course.name}</span>}
            {item.note && <span className="block whitespace-pre-wrap break-words text-sm text-muted">{item.note}</span>}
          </li>
        ))}
      </ol>
      {data?.note && <p className="max-w-prose whitespace-pre-wrap break-words text-sm text-ink">{data.note}</p>}
    </div>
  );
}

export function PendingSlotChangesNote({ studentId }) {
  const { data } = useLoad(getPendingSlotChangeRequestsForStudent, studentId);
  const requests = data || [];
  if (!requests.length) return null; // nothing pending (or not loaded): no line at all
  return (
    <p role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-ink">
      <span className="font-semibold">{requests.length} pending slot-change {requests.length === 1 ? 'request' : 'requests'}:</span>
      {requests.map((request, index) => (
        <span key={request.id}>
          {index > 0 && <span aria-hidden="true" className="mr-3 text-muted">·</span>}
          <Link to={`/slot-change-requests/${request.id}`} className={inlineLink}>
            {request.course.code} {labelFor(COMPONENT_LABELS, request.componentType).toLowerCase()}
          </Link>
        </span>
      ))}
    </p>
  );
}
