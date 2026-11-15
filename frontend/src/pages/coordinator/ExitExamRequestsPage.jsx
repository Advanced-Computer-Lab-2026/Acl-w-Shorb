// Req 109: the Coordinator approves or rejects exit-exam requests and writes a response note.
import { useEffect, useState } from 'react';
import { ClipboardCheck, Loader2 } from 'lucide-react';
import PageShell from '../../components/PageShell';
import Alert from '../../components/ui/Alert';
import Button from '../../components/ui/Button';
import Dialog from '../../components/ui/Dialog';
import EmptyState from '../../components/ui/EmptyState';
import ProblemAlert from '../../components/ui/ProblemAlert';
import { TextAreaField } from '../../components/ui/FormFields';
import { inputClass, labelClass } from '../../components/offerings/fieldStyles';
import { DecisionBadge } from '../../components/graduation/StatusBadges';
import { exitExamApi } from '../../api/exitExamApi';
import errorMessage, { toProblem } from '../../utils/errorMessage';
import {
  DECISION_LABELS, JUSTIFICATION_LABELS, formatDate,
} from '../../constants/graduationPlans';

const FILTERS = Object.entries(DECISION_LABELS).map(([value, label]) => ({ value, label }));

export default function ExitExamRequestsPage() {
  const [status, setStatus] = useState('pending');
  const [reload, setReload] = useState(0);
  const [state, setState] = useState({ loading: true, requests: [], error: '' });
  const [target, setTarget] = useState(null); // { request, decision }
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState('');
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState('');

  // Loading starts where the change happens (filter change, after a decision), not inside the effect.
  const startLoading = () => setState((s) => ({ ...s, loading: true, error: '' }));
  const changeStatus = (value) => { startLoading(); setStatus(value); };

  useEffect(() => {
    let cancelled = false;
    exitExamApi.listAll({ status })
      .then((requests) => { if (!cancelled) setState({ loading: false, requests, error: '' }); })
      .catch((err) => { if (!cancelled) setState({ loading: false, requests: [], error: errorMessage(err, 'Exit-exam requests could not be loaded.') }); });
    return () => { cancelled = true; };
  }, [status, reload]);

  const openDecision = (request, decision) => {
    setTarget({ request, decision }); setNote(''); setNoteError(''); setProblem(null); setFlash('');
  };
  const closeDecision = () => { if (!busy) setTarget(null); };

  const decide = async () => {
    if (!note.trim()) { setNoteError('Write a response note for the advisor.'); return; }
    setBusy(true); setProblem(null);
    try {
      await exitExamApi.decide(target.request._id, { decision: target.decision, note: note.trim() });
      setFlash(`${target.request.courseCode} ${target.decision === 'approved' ? 'approved' : 'rejected'}.`);
      setTarget(null);
      startLoading();
      setReload((n) => n + 1);
    } catch (err) {
      setProblem(toProblem(err, 'The decision could not be saved.'));
    } finally { setBusy(false); }
  };

  const approving = target?.decision === 'approved';
  const { loading, requests, error } = state;

  return (
    <PageShell title="Exit-exam requests" description="Requests from advisors for students with one remaining failed course." backTo="/coordinator" backLabel="Back to pending work">
      <div className="max-w-xs">
        <label htmlFor="exit-status" className={labelClass}>Show</label>
        <select id="exit-status" value={status} onChange={(e) => changeStatus(e.target.value)} className={`${inputClass(false)} mt-1`}>
          {FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </select>
      </div>

      <Alert variant="success">{flash}</Alert>
      <Alert>{error}</Alert>

      {loading ? (
        <div className="flex justify-center py-16 text-indigo-600" role="status" aria-label="Loading requests"><Loader2 className="h-8 w-8 animate-spin" /></div>
      ) : requests.length === 0 && !error ? (
        <EmptyState icon={ClipboardCheck} title={`No ${DECISION_LABELS[status].toLowerCase()} requests`} description="New requests from advisors appear here." />
      ) : (
        <ul className="space-y-4">
          {requests.map((r) => (
            <li key={r._id} className="rounded-2xl border border-gray-200 bg-white p-5">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className="font-semibold text-gray-900">{r.courseCode} <span className="font-normal text-gray-600">for {r.studentSnapshot?.fullName ?? 'a student'}{r.studentSnapshot?.studentId ? ` (${r.studentSnapshot.studentId})` : ''}</span></p>
                  <p className="text-sm text-gray-500">Requested by {r.requestedBy?.fullName ?? 'an advisor'} on {formatDate(r.createdAt)}</p>
                </div>
                <DecisionBadge status={r.decision.status} />
              </div>
              <p className="mt-3 text-sm font-semibold text-gray-700">{JUSTIFICATION_LABELS[r.justification] ?? r.justification}</p>
              <p className="mt-1 whitespace-pre-line break-words text-sm text-gray-600">{r.explanation}</p>
              {r.decision.status === 'pending' ? (
                <div className="mt-4 flex flex-wrap gap-3">
                  <Button onClick={() => openDecision(r, 'approved')}>Approve</Button>
                  <Button variant="secondary" onClick={() => openDecision(r, 'rejected')}>Reject</Button>
                </div>
              ) : (
                <p className="mt-4 border-t border-gray-100 pt-3 text-sm text-gray-600">
                  <span className="font-semibold text-gray-700">Response{r.decision.decidedBy?.fullName ? ` from ${r.decision.decidedBy.fullName}` : ''}:</span> {r.decision.note}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={Boolean(target)}
        title={`${approving ? 'Approve' : 'Reject'} exit exam for ${target?.request.courseCode ?? ''}`}
        description={approving
          ? 'The course can then be covered by the exit exam in the graduation plan.'
          : 'The advisor must place the course in a valid term before submitting the plan.'}
        size="md"
        busy={busy}
        onClose={closeDecision}
        onSubmit={decide}
        footer={(
          <>
            <Button variant="secondary" onClick={closeDecision} disabled={busy}>Cancel</Button>
            <Button type="submit" variant={approving ? 'primary' : 'danger'} loading={busy}>{approving ? 'Approve request' : 'Reject request'}</Button>
          </>
        )}
      >
        <ProblemAlert problem={problem} />
        <TextAreaField label="Response note" value={note} onChange={setNote} maxLength={2000} error={noteError} hint="The advisor and the student see this note." />
      </Dialog>
    </PageShell>
  );
}
