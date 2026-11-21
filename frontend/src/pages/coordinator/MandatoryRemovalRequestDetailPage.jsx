// Req 68: one removal request with its details and history. Req 69: approve or reject it with a response note.
// Approval removes the course from the mandatory list and from unprocessed schedules; rejection keeps it mandatory.
// The decision is once-only on the server (409 if another Coordinator decided first).
import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Check, CheckCircle2, RefreshCw, X } from 'lucide-react';
import BackLink from '../../components/ui/BackLink';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Alert from '../../components/ui/Alert';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import ProblemAlert, { ProblemText } from '../../components/ui/ProblemAlert';
import { TextAreaField } from '../../components/ui/FormFields';
import { mandatoryRemovalApi } from '../../api/mandatoryRemovalApi';
import { REMOVAL_STATUS, REMOVAL_STATUS_COLORS, REMOVAL_STATUS_LABELS, REMOVAL_TEXT_MAX } from '../../constants/mandatoryRemovals';
import { labelFor } from '../../constants/student';
import { formatCairoDateTime, hoursLabel, mandatoryReason, removalListLink } from '../../utils/advising';
import { toProblem } from '../../utils/errorMessage';

const SCHEDULE_STATE_LABELS = { draft: 'Draft', ready_for_review: 'Ready for Student Review' };
const linkClass = 'rounded text-sm font-semibold text-indigo-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600';
const CLOSED = { open: false, decision: null, loading: false, problem: null };

function Fact({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-gray-500">{label}</dt>
      <dd className="mt-1 break-words text-sm text-gray-900">{children}</dd>
    </div>
  );
}

function ApprovalEffect({ request }) {
  const changes = request.approvalEffect?.removesFromSchedules || [];
  if (!changes.length) return <p>{request.course.code} is not in any unprocessed schedule, so only the mandatory list changes.</p>;
  return (
    <ul className="space-y-1">
      {changes.map((change) => (
        <li key={change.scheduleId}>
          Removes {hoursLabel(change.creditHours)} from the {SCHEDULE_STATE_LABELS[change.state] || change.state} schedule (version {change.revision})
          {change.assignedSlots ? ` and frees ${change.assignedSlots} assigned ${change.assignedSlots === 1 ? 'seat' : 'seats'}` : ''}.
          {change.pendingSlotChanges > 0 && ` The student's ${change.pendingSlotChanges === 1 ? 'pending slot-change request' : `${change.pendingSlotChanges} pending slot-change requests`} on this course ${change.pendingSlotChanges === 1 ? 'is' : 'are'} closed as rejected.`}
        </li>
      ))}
    </ul>
  );
}

export default function MandatoryRemovalRequestDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const backTo = removalListLink(location.state?.listSearch);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState({ id: null, request: null, problem: null, unavailable: false });
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState('');
  const [confirm, setConfirm] = useState(CLOSED);
  const [decided, setDecided] = useState('');
  const [conflict, setConflict] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    mandatoryRemovalApi.get(id, { signal: controller.signal })
      .then((request) => { if (!controller.signal.aborted) setResult({ id, request, problem: null, unavailable: false }); })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setResult({ id, request: null, problem: toProblem(error, 'Could not load this request.'), unavailable: [400, 404].includes(error.response?.status) });
        }
      });
    return () => controller.abort();
  }, [id, revision]);

  const current = result.id === id ? result : { request: null, problem: null };
  const { request, problem } = current;
  const reload = () => setRevision((value) => value + 1);

  const ask = (decision) => {
    if (!note.trim()) { setNoteError('Write a response note for the Advisor before deciding.'); return; }
    setConfirm({ ...CLOSED, open: true, decision });
  };

  const decide = async () => {
    setConfirm((value) => ({ ...value, loading: true, problem: null }));
    try {
      const response = await mandatoryRemovalApi.decide(id, confirm.decision, note.trim());
      setConfirm(CLOSED);
      setNote('');
      setDecided(response.message);
      reload();
    } catch (error) {
      if (error.response?.status === 409) {
        // Decided elsewhere in the meantime: show the stored outcome instead of a stale form.
        setConfirm(CLOSED);
        setConflict({ message: 'Another Coordinator decided this request first. The decision shown below is the one that was saved; yours was not.' });
        reload();
        return;
      }
      setConfirm((value) => ({ ...value, loading: false, problem: toProblem(error, 'The decision could not be saved.') }));
    }
  };

  const approving = confirm.decision === REMOVAL_STATUS.APPROVED;
  const pending = request?.status === REMOVAL_STATUS.PENDING;
  const history = [...(request?.history || [])].sort((a, b) => new Date(a.at) - new Date(b.at));

  return (
    <div className="min-w-0 space-y-6">
      <nav aria-label="Request navigation" className="flex flex-wrap items-center justify-between gap-4">
        <BackLink to={backTo}>Back to removal requests</BackLink>
        <Button variant="secondary" icon={RefreshCw} onClick={reload} loading={!request && !problem}>Refresh</Button>
      </nav>

      {problem ? (
        <div role="alert" className="space-y-3 rounded-xl border border-gray-200 bg-white p-6">
          <h1 className="text-xl font-semibold text-gray-900">{result.unavailable ? 'Request not found' : 'Could not load the request'}</h1>
          <p className="text-gray-600">{result.unavailable ? 'This removal request does not exist. Go back to the list and open another one.' : problem.message}</p>
          {!result.unavailable && <Button variant="secondary" onClick={reload}>Try again</Button>}
        </div>
      ) : !request ? (
        <div role="status" aria-label="Loading request" className="space-y-4">
          <div className="h-24 rounded-xl bg-gray-100 motion-safe:animate-pulse" />
          <div className="h-64 rounded-xl bg-gray-100 motion-safe:animate-pulse" />
        </div>
      ) : (
        <>
          <header className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className="break-words text-2xl font-bold text-gray-900">Remove {request.course.code} from {request.student.fullName}&apos;s mandatory courses</h1>
              <p className="mt-1 text-gray-500">{request.course.name} · {hoursLabel(request.course.creditHours)} · {request.termName || 'Term not recorded'}</p>
            </div>
            <Badge color={REMOVAL_STATUS_COLORS[request.status] || 'gray'}>{labelFor(REMOVAL_STATUS_LABELS, request.status)}</Badge>
          </header>

          <Alert variant="success" icon={CheckCircle2}>{decided}</Alert>
          <ProblemAlert problem={conflict} variant="warning" />

          <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <div className="min-w-0 space-y-6 rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
              <section aria-labelledby="request-facts-title">
                <h2 id="request-facts-title" className="text-lg font-semibold text-gray-900">Request</h2>
                <dl className="mt-4 grid gap-x-8 gap-y-4 sm:grid-cols-2">
                  <Fact label="Student">
                    <span className="font-medium">{request.student.fullName}</span> · <span className="tabular-nums">{request.student.studentId}</span>
                    <span className="block text-gray-500">{request.student.email}</span>
                  </Fact>
                  <Fact label="Mandatory because">{mandatoryReason(request.mandatoryBecause)}</Fact>
                  <Fact label="Reason">
                    {request.reasonLabel}
                    {request.pairedCourse && <span className="block text-gray-500">Paired with {request.pairedCourse.code}</span>}
                  </Fact>
                  <Fact label="Requested by">
                    {request.requestedBy?.fullName || 'Not recorded'}
                    {request.requestedBy?.email && <span className="block break-all text-gray-500">{request.requestedBy.email}</span>}
                  </Fact>
                  <Fact label="Submitted"><span className="tabular-nums">{formatCairoDateTime(request.submittedAt)}</span></Fact>
                </dl>
                <div className="mt-4 flex flex-wrap gap-5">
                  <Link className={linkClass} to={`/students/${request.student.id}/profile`}>Advising profile</Link>
                  <Link className={linkClass} to={`/students/${request.student.id}/schedule`}>Student schedule</Link>
                  <Link className={linkClass} to={`/students/${request.student.id}/academic-history`}>Academic history</Link>
                </div>
              </section>

              <section aria-labelledby="request-details-title" className="border-t border-gray-200 pt-5">
                <h2 id="request-details-title" className="text-lg font-semibold text-gray-900">Advisor&apos;s explanation</h2>
                <p className="mt-2 max-w-prose whitespace-pre-wrap break-words leading-6 text-gray-700">{request.details}</p>
              </section>

              <section aria-labelledby="request-history-title" className="border-t border-gray-200 pt-5">
                <h2 id="request-history-title" className="text-lg font-semibold text-gray-900">History</h2>
                {history.length ? (
                  <ol className="mt-3 divide-y divide-gray-100">
                    {history.map((event, index) => (
                      <li key={`${event.at}-${index}`} className="grid gap-x-6 gap-y-1 py-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto]">
                        <p className="text-gray-900">
                          <span className="font-medium">{event.to === REMOVAL_STATUS.PENDING && !event.from ? 'Submitted' : labelFor(REMOVAL_STATUS_LABELS, event.to)}</span>
                          <span className="text-gray-600"> by {event.by?.fullName || 'System'}</span>
                        </p>
                        <p className="tabular-nums text-gray-500">{formatCairoDateTime(event.at)}</p>
                        {event.note && event.note.trim() !== request.decision?.note?.trim() && <p className="whitespace-pre-wrap break-words text-gray-600 sm:col-span-2">{event.note}</p>}
                      </li>
                    ))}
                  </ol>
                ) : <p className="mt-3 text-sm text-gray-500">No history recorded.</p>}
              </section>
            </div>

            <section aria-labelledby="decision-title" className="min-w-0 space-y-4 rounded-xl border border-gray-200 bg-white p-5 sm:p-6 lg:sticky lg:top-6">
              <h2 id="decision-title" className="text-lg font-semibold text-gray-900">Decision</h2>
              {pending ? (
                <>
                  <div className="space-y-3 text-sm text-gray-700">
                    <div>
                      <p className="font-semibold text-gray-900">If you approve</p>
                      <div className="mt-1">{request.course.code} is no longer mandatory for {request.termName || 'this term'}.</div>
                      <div className="mt-1"><ApprovalEffect request={request} /></div>
                    </div>
                    <div>
                      <p className="font-semibold text-gray-900">If you reject</p>
                      <p className="mt-1">{request.course.code} stays mandatory. The Advisor can send a new request later.</p>
                    </div>
                  </div>
                  <TextAreaField
                    label="Response note"
                    value={note}
                    onChange={(value) => { setNote(value); setNoteError(''); }}
                    maxLength={REMOVAL_TEXT_MAX}
                    rows={4}
                    error={noteError}
                    hint={`${note.length}/${REMOVAL_TEXT_MAX}. Required. ${request.requestedBy?.fullName || 'The Advisor'} is notified with it.`}
                  />
                  <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                    <Button variant="secondary" icon={X} onClick={() => ask(REMOVAL_STATUS.REJECTED)}>Reject</Button>
                    <Button icon={Check} onClick={() => ask(REMOVAL_STATUS.APPROVED)}>Approve removal</Button>
                  </div>
                </>
              ) : request.decision ? (
                <dl className="space-y-3 text-sm">
                  <Fact label="Outcome">
                    {request.status === REMOVAL_STATUS.APPROVED ? `${request.course.code} was removed from the mandatory courses.` : `${request.course.code} stays mandatory.`}
                  </Fact>
                  <Fact label="Decided by">{request.decision.decidedBy?.fullName || 'Not recorded'} · <span className="tabular-nums">{formatCairoDateTime(request.decision.decidedAt)}</span></Fact>
                  <Fact label="Response note"><span className="whitespace-pre-wrap">{request.decision.note || 'No note recorded.'}</span></Fact>
                </dl>
              ) : <ProblemAlert problem={{ message: 'This request has no decision recorded.' }} variant="warning" />}
            </section>
          </div>
        </>
      )}

      <ConfirmDialog
        open={confirm.open}
        title={approving ? `Approve removing ${request?.course.code}?` : `Reject removing ${request?.course.code}?`}
        confirmLabel={approving ? 'Approve removal' : 'Reject request'}
        confirmVariant={approving ? 'primary' : 'danger'}
        icon={approving ? Check : X}
        loading={confirm.loading}
        error={confirm.problem && <ProblemText problem={confirm.problem} />}
        onCancel={() => setConfirm(CLOSED)}
        onConfirm={decide}
      >
        {approving
          ? `${request?.student.fullName} will no longer have to take ${request?.course.code} in ${request?.termName || 'this term'}. This cannot be undone.`
          : `${request?.course.code} stays mandatory for ${request?.student.fullName}. This cannot be undone.`}
      </ConfirmDialog>
    </div>
  );
}
