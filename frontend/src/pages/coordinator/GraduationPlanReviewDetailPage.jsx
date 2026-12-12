// Req 110: one submitted or accepted graduation plan with its history. Req 113: accept or reject it with a response note.
// Accepting confirms the student can finish within one year and shows the plan to the student (Req 114).
// Rejecting returns it to its Advisor as a private draft, so it leaves this list. Once-only on the server (409).
// Laid out in three steps like every request page (components/requests/RequestReview.jsx).
import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { ProblemText } from '../../components/ui/ProblemAlert';
import PlanTerms from '../../components/graduation/PlanTerms';
import {
  DecisionActions, DecisionForm, DecisionProblem, DecisionRecord, DecisionSaved, Fact, Facts, HistoryDetails, RecordRow, RecordSheet,
  ReviewBody, ReviewHeader, ReviewLoading, ReviewUnavailable, ReviewFooter, StudentLinks,
} from '../../components/requests/RequestReview';
import { graduationPlanApi } from '../../api/graduationPlanApi';
import { PLAN_STATUS_LABELS } from '../../constants/graduationPlans';
import { formatCairoDateTime, hoursLabel } from '../../utils/advising';
import { toProblem } from '../../utils/errorMessage';
import useBackLink from '../../hooks/useBackLink';

const NOTE_MAX = 2000;
const ACCEPT = 'approved';
const REJECT = 'rejected';
const CLOSED = { open: false, decision: null, loading: false, problem: null };
const HISTORY_LABELS = { ...PLAN_STATUS_LABELS, submitted: 'Submitted' };

const listLink = (search) => `/coordinator/graduation-plans${typeof search === 'string' && search.startsWith('?') ? search : ''}`;

export default function GraduationPlanReviewDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const listTo = listLink(location.state?.listSearch);
  const { backTo, backLabel, backState } = useBackLink(listTo, 'Back to graduation plans');
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState({ id: null, plan: null, problem: null, unavailable: false });
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState('');
  const [confirm, setConfirm] = useState(CLOSED);
  const [decided, setDecided] = useState('');
  const [conflict, setConflict] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    graduationPlanApi.getForReview(id, { signal: controller.signal })
      .then((plan) => { if (!controller.signal.aborted) setResult({ id, plan, problem: null, unavailable: false }); })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setResult({ id, plan: null, problem: toProblem(error, 'Could not load this plan.'), unavailable: [400, 404].includes(error.response?.status) });
        }
      });
    return () => controller.abort();
  }, [id, revision]);

  const current = result.id === id ? result : { plan: null, problem: null };
  const { plan, problem } = current;
  const reload = () => setRevision((value) => value + 1);

  if (problem) {
    return <ReviewUnavailable backTo={backTo} backLabel={backLabel} title={result.unavailable ? 'Plan not found' : "Couldn't load the plan"} message={result.unavailable ? 'This plan does not exist or was returned to its Advisor as a draft. Go back to the list and open another one.' : problem.message} onRetry={result.unavailable ? null : reload} />;
  }
  if (!plan) return <><ReviewHeader backTo={backTo} backLabel={backLabel} backState={backState} /><ReviewLoading label="Loading the plan…" /></>;

  const ask = (decision) => {
    if (!note.trim()) { setNoteError('Write a response note for the Advisor before deciding.'); return; }
    setConflict('');
    setConfirm({ ...CLOSED, open: true, decision });
  };

  const decide = async () => {
    setConfirm((value) => ({ ...value, loading: true, problem: null }));
    try {
      const response = await graduationPlanApi.decide(id, confirm.decision, note.trim());
      setConfirm(CLOSED);
      setNote('');
      // A rejected plan is a private draft again, so it can no longer be opened here: go back to the list.
      if (confirm.decision === REJECT) { navigate(listTo, { state: { flash: response.message } }); return; }
      setDecided(response.message);
      reload();
    } catch (error) {
      if (error.response?.status === 409) {
        setConfirm(CLOSED);
        setConflict('Another Coordinator decided this plan first. The status shown below is the saved one; your decision was not saved.');
        reload();
        return;
      }
      setConfirm((value) => ({ ...value, loading: false, problem: toProblem(error, 'The decision could not be saved.') }));
    }
  };

  const accepting = confirm.decision === ACCEPT;
  const submitted = plan.status === 'submitted';
  const advisorName = plan.advisor?.fullName || 'the Advisor';
  const history = [...(plan.history || [])].sort((a, b) => new Date(a.at) - new Date(b.at)).map((event, index) => ({
    key: `${event.at}-${index}`,
    title: HISTORY_LABELS[event.to] || event.to,
    by: event.by?.fullName || 'System',
    at: formatCairoDateTime(event.at),
    note: event.note && event.note !== 'Plan submitted' ? event.note : '',
  }));

  return (
    <ReviewBody>
      <ReviewHeader
        backTo={backTo}
        backLabel={backLabel}
        backState={backState}
        title="Graduation plan"
        meta={[plan.student.fullName, plan.student.studentId, `${plan.terms.length} ${plan.terms.length === 1 ? 'term' : 'terms'} · ${hoursLabel(plan.totalHours)}`]}
        status={{ value: plan.status, label: PLAN_STATUS_LABELS[plan.status] || plan.status }}
      />

      <RecordSheet alignTop>
        <RecordRow label="Plan">
          <Facts>
            <Fact label="Student">{plan.student.fullName}{plan.student.email && <span className="block break-all text-sm text-muted">{plan.student.email}</span>}</Fact>
            <Fact label="Advisor">{plan.advisor?.fullName || 'Not recorded'}{plan.advisor?.email && <span className="block break-all text-sm text-muted">{plan.advisor.email}</span>}</Fact>
            <Fact label="Submitted"><span className="tabular-nums">{formatCairoDateTime(plan.submittedAt)}</span></Fact>
          </Facts>
          <StudentLinks studentId={plan.student.id} links={['profile', 'academic-history']} />
        </RecordRow>
        <RecordRow label="Courses"><PlanTerms plan={plan} /></RecordRow>
        <RecordRow label="Decision">
          <DecisionProblem>{conflict}</DecisionProblem>
          {decided && <DecisionSaved message={decided} type="graduation-plans" currentId={plan.id} listPath={listTo} />}
          {submitted ? (
            <DecisionForm
              note={note}
              onNote={(value) => { setNote(value); setNoteError(''); }}
              noteError={noteError}
              noteRequired
              noteMax={NOTE_MAX}
            />
          ) : plan.decision ? (
            <DecisionRecord
              outcome={`Accepted: ${plan.student.fullName} can see this plan.`}
              by={plan.decision.decidedBy?.fullName}
              at={formatCairoDateTime(plan.decision.decidedAt)}
              note={plan.decision.note}
            />
          ) : <p className="text-muted">No decision recorded.</p>}
        </RecordRow>
      </RecordSheet>

      <ReviewFooter
        history={<HistoryDetails events={history} />}
        actions={submitted && <DecisionActions onReject={() => ask(REJECT)} onApprove={() => ask(ACCEPT)} approveLabel="Accept plan" />}
      />

      <ConfirmDialog
        open={confirm.open}
        title={accepting ? `Accept ${plan.student.fullName}'s graduation plan?` : `Reject ${plan.student.fullName}'s graduation plan?`}
        confirmLabel={accepting ? 'Accept plan' : 'Reject plan'}
        confirmVariant={accepting ? 'primary' : 'danger'}
        loading={confirm.loading}
        error={confirm.problem && <ProblemText problem={confirm.problem} />}
        onCancel={() => setConfirm(CLOSED)}
        onConfirm={decide}
      >
        {accepting
          ? `You confirm ${plan.student.fullName} can graduate within one year, and they will see this plan. This cannot be undone.`
          : `The plan goes back to ${advisorName} as a private draft to correct and submit again.`}
      </ConfirmDialog>
    </ReviewBody>
  );
}
