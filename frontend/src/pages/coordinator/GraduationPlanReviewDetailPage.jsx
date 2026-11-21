// Req 110: one submitted or accepted graduation plan with its history. Req 113: accept or reject it with a response note.
// Accepting confirms the student can finish within one year and shows the plan to the student (Req 114).
// Rejecting returns it to its Advisor as a private draft, so it leaves this list. Once-only on the server (409).
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Check, CheckCircle2, RefreshCw, X } from 'lucide-react';
import BackLink from '../../components/ui/BackLink';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import ProblemAlert, { ProblemText } from '../../components/ui/ProblemAlert';
import { TextAreaField } from '../../components/ui/FormFields';
import { PlanStatusBadge } from '../../components/graduation/StatusBadges';
import PlanTerms from '../../components/graduation/PlanTerms';
import { graduationPlanApi } from '../../api/graduationPlanApi';
import { PLAN_STATUS_LABELS } from '../../constants/graduationPlans';
import { formatCairoDateTime, hoursLabel } from '../../utils/advising';
import { toProblem } from '../../utils/errorMessage';

const NOTE_MAX = 2000;
const ACCEPT = 'approved';
const REJECT = 'rejected';
const CLOSED = { open: false, decision: null, loading: false, problem: null };
const linkClass = 'rounded text-sm font-semibold text-indigo-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600';
const HISTORY_LABELS = { ...PLAN_STATUS_LABELS, submitted: 'Submitted' };

const listLink = (search) => `/coordinator/graduation-plans${typeof search === 'string' && search.startsWith('?') ? search : ''}`;

function Fact({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-gray-500">{label}</dt>
      <dd className="mt-1 break-words text-sm text-gray-900">{children}</dd>
    </div>
  );
}

export default function GraduationPlanReviewDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const backTo = listLink(location.state?.listSearch);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState({ id: null, plan: null, problem: null, unavailable: false });
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState('');
  const [confirm, setConfirm] = useState(CLOSED);
  const [decided, setDecided] = useState('');
  const [conflict, setConflict] = useState(null);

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

  const ask = (decision) => {
    if (!note.trim()) { setNoteError('Write a response note for the Advisor before deciding.'); return; }
    setConfirm({ ...CLOSED, open: true, decision });
  };

  const decide = async () => {
    setConfirm((value) => ({ ...value, loading: true, problem: null }));
    try {
      const response = await graduationPlanApi.decide(id, confirm.decision, note.trim());
      setConfirm(CLOSED);
      setNote('');
      // A rejected plan is a private draft again, so it can no longer be opened here: go back to the list.
      if (confirm.decision === REJECT) { navigate(backTo, { state: { flash: response.message } }); return; }
      setDecided(response.message);
      reload();
    } catch (error) {
      if (error.response?.status === 409) {
        setConfirm(CLOSED);
        setConflict({ message: 'Another Coordinator decided this plan first. The status shown below is the saved one; your decision was not saved.' });
        reload();
        return;
      }
      setConfirm((value) => ({ ...value, loading: false, problem: toProblem(error, 'The decision could not be saved.') }));
    }
  };

  const accepting = confirm.decision === ACCEPT;
  const submitted = plan?.status === 'submitted';
  const history = [...(plan?.history || [])].sort((a, b) => new Date(a.at) - new Date(b.at));

  return (
    <div className="min-w-0 space-y-6">
      <nav aria-label="Plan navigation" className="flex flex-wrap items-center justify-between gap-4">
        <BackLink to={backTo}>Back to graduation plans</BackLink>
        <Button variant="secondary" icon={RefreshCw} onClick={reload} loading={!plan && !problem}>Refresh</Button>
      </nav>

      {problem ? (
        <div role="alert" className="space-y-3 rounded-xl border border-gray-200 bg-white p-6">
          <h1 className="text-xl font-semibold text-gray-900">{result.unavailable ? 'Plan not found' : 'Could not load the plan'}</h1>
          <p className="text-gray-600">{result.unavailable ? 'This plan does not exist or was returned to its Advisor as a draft. Go back to the list and open another one.' : problem.message}</p>
          {!result.unavailable && <Button variant="secondary" onClick={reload}>Try again</Button>}
        </div>
      ) : !plan ? (
        <div role="status" aria-label="Loading plan" className="space-y-4">
          <div className="h-24 rounded-xl bg-gray-100 motion-safe:animate-pulse" />
          <div className="h-64 rounded-xl bg-gray-100 motion-safe:animate-pulse" />
        </div>
      ) : (
        <>
          <header className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className="break-words text-2xl font-bold text-gray-900">Graduation plan: {plan.student.fullName}</h1>
              <p className="mt-1 text-gray-500">
                <span className="tabular-nums">{plan.student.studentId}</span> · {plan.terms.length} {plan.terms.length === 1 ? 'term' : 'terms'} · {hoursLabel(plan.totalHours)}
              </p>
            </div>
            <PlanStatusBadge status={plan.status} />
          </header>

          <Alert variant="success" icon={CheckCircle2}>{decided}</Alert>
          <ProblemAlert problem={conflict} variant="warning" />

          <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <div className="min-w-0 space-y-6 rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
              <section aria-labelledby="plan-facts-title">
                <h2 id="plan-facts-title" className="text-lg font-semibold text-gray-900">Plan</h2>
                <dl className="mt-4 grid gap-x-8 gap-y-4 sm:grid-cols-2">
                  <Fact label="Student">
                    <span className="font-medium">{plan.student.fullName}</span> · <span className="tabular-nums">{plan.student.studentId}</span>
                    {plan.student.email && <span className="block break-all text-gray-500">{plan.student.email}</span>}
                  </Fact>
                  <Fact label="Advisor">
                    {plan.advisor?.fullName || 'Not recorded'}
                    {plan.advisor?.email && <span className="block break-all text-gray-500">{plan.advisor.email}</span>}
                  </Fact>
                  <Fact label="Submitted"><span className="tabular-nums">{formatCairoDateTime(plan.submittedAt)}</span></Fact>
                </dl>
                <div className="mt-4 flex flex-wrap gap-5">
                  <Link className={linkClass} to={`/students/${plan.student.id}/profile`}>Advising profile</Link>
                  <Link className={linkClass} to={`/students/${plan.student.id}/academic-history`}>Academic history</Link>
                </div>
              </section>

              <section aria-labelledby="plan-terms-title" className="border-t border-gray-200 pt-5">
                <h2 id="plan-terms-title" className="mb-4 text-lg font-semibold text-gray-900">Courses by term</h2>
                <PlanTerms plan={plan} />
              </section>

              <section aria-labelledby="plan-history-title" className="border-t border-gray-200 pt-5">
                <h2 id="plan-history-title" className="text-lg font-semibold text-gray-900">History</h2>
                {history.length ? (
                  <ol className="mt-3 divide-y divide-gray-100">
                    {history.map((event, index) => (
                      <li key={`${event.at}-${index}`} className="grid gap-x-6 gap-y-1 py-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto]">
                        <p className="text-gray-900">
                          <span className="font-medium">{HISTORY_LABELS[event.to] || event.to}</span>
                          <span className="text-gray-600"> by {event.by?.fullName || 'System'}</span>
                        </p>
                        <p className="tabular-nums text-gray-500">{formatCairoDateTime(event.at)}</p>
                        {event.note && event.note !== 'Plan submitted' && <p className="whitespace-pre-wrap break-words text-gray-600 sm:col-span-2">{event.note}</p>}
                      </li>
                    ))}
                  </ol>
                ) : <p className="mt-3 text-sm text-gray-500">No history recorded.</p>}
              </section>
            </div>

            <section aria-labelledby="decision-title" className="min-w-0 space-y-4 rounded-xl border border-gray-200 bg-white p-5 sm:p-6 lg:sticky lg:top-6">
              <h2 id="decision-title" className="text-lg font-semibold text-gray-900">Decision</h2>
              {submitted ? (
                <>
                  <div className="space-y-3 text-sm text-gray-700">
                    <div>
                      <p className="font-semibold text-gray-900">If you accept</p>
                      <p className="mt-1">You confirm {plan.student.fullName} can finish the remaining requirements within one year. The student can then see this plan.</p>
                    </div>
                    <div>
                      <p className="font-semibold text-gray-900">If you reject</p>
                      <p className="mt-1">The plan goes back to {plan.advisor?.fullName || 'the Advisor'} as a private draft to correct and submit again.</p>
                    </div>
                  </div>
                  <TextAreaField
                    label="Response note"
                    value={note}
                    onChange={(value) => { setNote(value); setNoteError(''); }}
                    maxLength={NOTE_MAX}
                    rows={4}
                    error={noteError}
                    hint={`${note.length}/${NOTE_MAX}. Required. ${plan.advisor?.fullName || 'The Advisor'} is notified with it.`}
                  />
                  <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                    <Button variant="secondary" icon={X} onClick={() => ask(REJECT)}>Reject</Button>
                    <Button icon={Check} onClick={() => ask(ACCEPT)}>Accept plan</Button>
                  </div>
                </>
              ) : plan.decision ? (
                <dl className="space-y-3 text-sm">
                  <Fact label="Outcome">Accepted. {plan.student.fullName} can see this plan.</Fact>
                  <Fact label="Decided by">{plan.decision.decidedBy?.fullName || 'Not recorded'} · <span className="tabular-nums">{formatCairoDateTime(plan.decision.decidedAt)}</span></Fact>
                  <Fact label="Response note"><span className="whitespace-pre-wrap">{plan.decision.note || 'No note recorded.'}</span></Fact>
                </dl>
              ) : <ProblemAlert problem={{ message: 'This plan has no decision recorded.' }} variant="warning" />}
            </section>
          </div>
        </>
      )}

      <ConfirmDialog
        open={confirm.open}
        title={accepting ? `Accept ${plan?.student.fullName}'s graduation plan?` : `Reject ${plan?.student.fullName}'s graduation plan?`}
        confirmLabel={accepting ? 'Accept plan' : 'Reject plan'}
        confirmVariant={accepting ? 'primary' : 'danger'}
        icon={accepting ? Check : X}
        loading={confirm.loading}
        error={confirm.problem && <ProblemText problem={confirm.problem} />}
        onCancel={() => setConfirm(CLOSED)}
        onConfirm={decide}
      >
        {accepting
          ? `${plan?.student.fullName} will see this plan, and it is recorded that they can graduate within one year. This cannot be undone.`
          : `The plan goes back to ${plan?.advisor?.fullName || 'its Advisor'} as a private draft and leaves this list.`}
      </ConfirmDialog>
    </div>
  );
}
