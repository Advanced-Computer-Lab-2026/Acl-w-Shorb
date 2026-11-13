import { useEffect, useId, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { getPendingSlotChangeRequestsForStudent } from '../../api/slotChangeApi';
import { COMPONENT_LABELS, labelFor } from '../../constants/student';
import errorMessage from '../../utils/errorMessage';
import AssignedSlot from './AssignedSlot';
import Button from '../ui/Button';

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

  return (
    <section aria-labelledby={titleId} className="min-w-0 overflow-hidden rounded-xl border border-gray-200 bg-white">
      <div className="space-y-3 border-b border-gray-100 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 id={titleId} className="text-xl font-semibold text-gray-900">Slot-change requests</h2>
          <p>Pending requests · Read only</p>
          <Button variant="secondary" icon={RefreshCw} disabled={result.loading} onClick={() => { setResult({ loading: true, requests: [], error: '' }); setRevision((value) => value + 1); }}>Refresh</Button>
        </div>
      </div>
      {result.loading ? <p role="status" className="flex items-center gap-2 p-5 text-sm text-gray-500"><Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />Loading pending requests…</p>
        : result.error ? <p role="alert" className="p-5 text-sm text-red-700">{result.error} Use Refresh to try again.</p>
          : !result.requests.length ? <p className="p-5 text-sm text-gray-500">No pending slot-change requests.</p>
            : <ul className="divide-y divide-gray-200">{result.requests.map((request) => (
              <li key={request.id} className="space-y-3 p-5 text-sm sm:px-6">
                <h3 className="font-semibold text-gray-900">{request.course.code} · {labelFor(COMPONENT_LABELS, request.componentType)}</h3>
                <div className="space-y-1"><p className="font-medium text-gray-500">Slot to change</p><AssignedSlot slot={request.currentSlot} /></div>
                <div className="space-y-1 rounded-lg bg-gray-50 p-3"><p className="font-medium text-gray-700">Student note</p><p className="whitespace-pre-wrap break-words leading-6 text-gray-600">{request.preferenceNote || 'No preference note provided.'}</p></div>
              </li>
            ))}</ul>}
    </section>
  );
}
