// Req 115: an advising student sees the status of their exit-exam requests and the Coordinator's response.
import { useEffect, useState } from 'react';
import { ClipboardCheck, Loader2 } from 'lucide-react';
import PageShell from '../../components/PageShell';
import Alert from '../../components/ui/Alert';
import EmptyState from '../../components/ui/EmptyState';
import { DecisionBadge } from '../../components/graduation/StatusBadges';
import { exitExamApi } from '../../api/exitExamApi';
import errorMessage from '../../utils/errorMessage';
import { JUSTIFICATION_LABELS, formatDate } from '../../constants/graduationPlans';

export default function MyExitExamRequestsPage() {
  const [state, setState] = useState({ loading: true, requests: [], error: '' });

  useEffect(() => {
    let cancelled = false;
    exitExamApi.listMine()
      .then((requests) => { if (!cancelled) setState({ loading: false, requests, error: '' }); })
      .catch((err) => { if (!cancelled) setState({ loading: false, requests: [], error: errorMessage(err, 'Your exit-exam requests could not be loaded.') }); });
    return () => { cancelled = true; };
  }, []);

  const { loading, requests, error } = state;

  return (
    <PageShell title="Exit-exam requests" description="Requests your advisor sent for you, and the Coordinator's response." backTo="/student" backLabel="Back to student home">
      <Alert>{error}</Alert>
      {loading ? (
        <div className="flex justify-center py-16 text-indigo-600" role="status" aria-label="Loading requests"><Loader2 className="h-8 w-8 animate-spin" /></div>
      ) : requests.length === 0 && !error ? (
        <EmptyState icon={ClipboardCheck} title="No exit-exam requests" description="If your advisor asks for an exit exam for you, it appears here." />
      ) : (
        <ul className="space-y-4">
          {requests.map((r) => (
            <li key={r.id} className="rounded-2xl border border-gray-200 bg-white p-5">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="font-semibold text-gray-900">{r.courseCode}{r.courseName ? <span className="font-normal text-gray-600"> {r.courseName}</span> : null}</p>
                  <p className="text-sm text-gray-500">Requested{r.requestedBy ? ` by ${r.requestedBy}` : ''} on {formatDate(r.requestedAt)}</p>
                </div>
                <DecisionBadge status={r.status} />
              </div>
              <p className="mt-3 text-sm font-semibold text-gray-700">{JUSTIFICATION_LABELS[r.justification] ?? r.justification}</p>
              <p className="mt-1 whitespace-pre-line break-words text-sm text-gray-600">{r.explanation}</p>
              <p className="mt-4 border-t border-gray-100 pt-3 text-sm text-gray-600">
                {r.response
                  ? <><span className="font-semibold text-gray-700">Response{r.response.decidedBy ? ` from ${r.response.decidedBy}` : ''} on {formatDate(r.response.decidedAt)}:</span> {r.response.note}</>
                  : 'Waiting for the Coordinator to respond.'}
              </p>
            </li>
          ))}
        </ul>
      )}
    </PageShell>
  );
}
