// Req 68: one removal request with its details and history. Req 69: approve or reject it with a response note.
// Approval removes the course from the mandatory list and from unprocessed schedules; rejection keeps it mandatory.
// The decision is once-only on the server (409 if another Coordinator decided first).
// Laid out in three steps like every request page (components/requests/RequestReview.jsx).
import { useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { ProblemText } from '../../components/ui/ProblemAlert';
import {
  DecisionActions, DecisionForm, DecisionProblem, DecisionRecord, DecisionSaved, Fact, Facts, HistoryDetails, Quote, RecordRow, RecordSheet,
  ReviewBody, ReviewHeader, ReviewLoading, ReviewUnavailable, ReviewFooter, StudentLinks,
} from '../../components/requests/RequestReview';
import { mandatoryRemovalApi } from '../../api/mandatoryRemovalApi';
import { REMOVAL_STATUS, REMOVAL_STATUS_LABELS, REMOVAL_TEXT_MAX } from '../../constants/mandatoryRemovals';
import { labelFor } from '../../constants/student';
import { formatCairoDateTime, hoursLabel, mandatoryReason, removalListLink } from '../../utils/advising';
import { toProblem } from '../../utils/errorMessage';
import useBackLink from '../../hooks/useBackLink';

const SCHEDULE_STATE_LABELS = { draft: 'Draft', ready_for_review: 'Ready for Student Review' };
const CLOSED = { open: false, decision: null, loading: false, problem: null };

// One line on what approving changes beyond the mandatory list (Req 69), shown above the decision.
function approvalEffect(request) {
  const changes = request.approvalEffect?.removesFromSchedules || [];
  if (!changes.length) return `Only the mandatory list changes: ${request.course.code} is not in an unprocessed schedule.`;
  return `Also ${changes.map((change) => [
    `removes ${hoursLabel(change.creditHours)} from the ${(SCHEDULE_STATE_LABELS[change.state] || change.state).toLowerCase()} schedule`,
    change.assignedSlots ? `frees ${change.assignedSlots} ${change.assignedSlots === 1 ? 'seat' : 'seats'}` : '',
    change.pendingSlotChanges ? `closes ${change.pendingSlotChanges} pending slot-change ${change.pendingSlotChanges === 1 ? 'request' : 'requests'}` : '',
  ].filter(Boolean)).map((parts) => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0])).join('; ')}.`;
}

export default function MandatoryRemovalRequestDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const listTo = removalListLink(location.state?.listSearch);
  const { backTo, backLabel, backState } = useBackLink(listTo, 'Back to requests');
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState({ id: null, request: null, problem: null, unavailable: false });
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState('');
  const [confirm, setConfirm] = useState(CLOSED);
  const [decided, setDecided] = useState('');
  const [conflict, setConflict] = useState('');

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

  if (problem) {
    return <ReviewUnavailable backTo={backTo} backLabel={backLabel} title={result.unavailable ? 'Request not found' : "Couldn't load the request"} message={result.unavailable ? 'This removal request does not exist. Go back to the list and open another one.' : problem.message} onRetry={result.unavailable ? null : reload} />;
  }
  if (!request) return <><ReviewHeader backTo={backTo} backLabel={backLabel} backState={backState} /><ReviewLoading /></>;

  const ask = (decision) => {
    if (!note.trim()) { setNoteError('Write a response note for the Advisor before deciding.'); return; }
    setConflict('');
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
        setConflict('Another Coordinator decided this request first. The decision shown below is the one that was saved; yours was not.');
        reload();
        return;
      }
      setConfirm((value) => ({ ...value, loading: false, problem: toProblem(error, 'The decision could not be saved.') }));
    }
  };

  const approving = confirm.decision === REMOVAL_STATUS.APPROVED;
  const pending = request.status === REMOVAL_STATUS.PENDING;
  const term = request.termName || 'this term';
  const history = [...(request.history || [])].sort((a, b) => new Date(a.at) - new Date(b.at)).map((event, index) => ({
    key: `${event.at}-${index}`,
    title: event.to === REMOVAL_STATUS.PENDING && !event.from ? 'Submitted' : labelFor(REMOVAL_STATUS_LABELS, event.to),
    by: event.by?.fullName || 'System',
    at: formatCairoDateTime(event.at),
    note: event.note && event.note.trim() !== request.decision?.note?.trim() ? event.note : '',
  }));

  return (
    <ReviewBody>
      <ReviewHeader
        backTo={backTo}
        backLabel={backLabel}
        backState={backState}
        title={`Remove ${request.course.code} from mandatory courses`}
        meta={[request.student.fullName, request.student.studentId, `${request.course.name} · ${hoursLabel(request.course.creditHours)}`]}
        status={{ value: request.status, label: labelFor(REMOVAL_STATUS_LABELS, request.status) }}
      />

      <RecordSheet alignTop>
        <RecordRow label="Request">
          <Facts>
            <Fact label="Reason">
              {request.reasonLabel}
              {request.pairedCourse && <span className="text-muted"> · with {request.pairedCourse.code}</span>}
            </Fact>
            <Fact label="Mandatory because">{mandatoryReason(request.mandatoryBecause)}</Fact>
            <Fact label="Student">{request.student.fullName}{request.student.email && <span className="block break-all text-sm text-muted">{request.student.email}</span>}</Fact>
            <Fact label="Requested by">{request.requestedBy?.fullName || 'Not recorded'}{request.requestedBy?.email && <span className="block break-all text-sm text-muted">{request.requestedBy.email}</span>}</Fact>
            <Fact label="Submitted"><span className="tabular-nums">{formatCairoDateTime(request.submittedAt)}</span></Fact>
          </Facts>
          <StudentLinks studentId={request.student.id} />
        </RecordRow>
        <RecordRow label="Explanation"><Quote>{request.details}</Quote></RecordRow>
        {pending && <RecordRow label="If approved"><p className="text-ink">{approvalEffect(request)}</p></RecordRow>}
        <RecordRow label="Decision">
          <DecisionProblem>{conflict}</DecisionProblem>
          {decided && <DecisionSaved message={decided} type="mandatory-removals" currentId={request.id} listPath={listTo} />}
          {pending ? (
            <DecisionForm
              note={note}
              onNote={(value) => { setNote(value); setNoteError(''); }}
              noteError={noteError}
              noteRequired
              noteMax={REMOVAL_TEXT_MAX}
            />
          ) : request.decision ? (
            <DecisionRecord
              outcome={request.status === REMOVAL_STATUS.APPROVED ? `Approved: ${request.course.code} was removed from the mandatory courses.` : `Rejected: ${request.course.code} stays mandatory.`}
              by={request.decision.decidedBy?.fullName}
              at={formatCairoDateTime(request.decision.decidedAt)}
              note={request.decision.note}
            />
          ) : <p className="text-muted">No decision recorded.</p>}
        </RecordRow>
      </RecordSheet>

      <ReviewFooter
        history={<HistoryDetails events={history} />}
        actions={pending && <DecisionActions onReject={() => ask(REMOVAL_STATUS.REJECTED)} onApprove={() => ask(REMOVAL_STATUS.APPROVED)} approveLabel="Approve removal" />}
      />

      <ConfirmDialog
        open={confirm.open}
        title={approving ? `Approve removing ${request.course.code}?` : `Reject removing ${request.course.code}?`}
        confirmLabel={approving ? 'Approve removal' : 'Reject request'}
        confirmVariant={approving ? 'primary' : 'danger'}
        loading={confirm.loading}
        error={confirm.problem && <ProblemText problem={confirm.problem} />}
        onCancel={() => setConfirm(CLOSED)}
        onConfirm={decide}
      >
        {approving
          ? `${request.student.fullName} will no longer have to take ${request.course.code} in ${term}. This cannot be undone.`
          : `${request.course.code} stays mandatory for ${request.student.fullName}. This cannot be undone.`}
      </ConfirmDialog>
    </ReviewBody>
  );
}
