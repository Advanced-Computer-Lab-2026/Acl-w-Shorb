// Reqs 103-107, 108: plan an advising student's remaining courses term by term.
//   Save draft  -> Req 106 (unfinished allowed) / Req 104 (update)    Delete draft -> Req 105
//   Submit plan -> Req 103 / 104 strict check, then Req 107 submit    Request exit exam -> Req 108
// New plan:      /advisor/graduation-plans/new/:studentId (opens the student's open plan instead, if any)
// Existing plan: /advisor/graduation-plans/:planId (read-only once submitted)
import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, Loader2, Trash2 } from 'lucide-react';
import PageShell from '../../components/PageShell';
import Alert from '../../components/ui/Alert';
import Button from '../../components/ui/Button';
import BackLink from '../../components/ui/BackLink';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import ProblemAlert, { ProblemText } from '../../components/ui/ProblemAlert';
import { SelectField } from '../../components/ui/FormFields';
import { inputClass } from '../../components/offerings/fieldStyles';
import { DecisionBadge, PlanStatusBadge } from '../../components/graduation/StatusBadges';
import ExitExamRequestDialog from '../../components/graduation/ExitExamRequestDialog';
import { buildPlanBody, hoursByTerm, initialAssignments } from '../../components/graduation/planForm';
import { graduationPlanApi } from '../../api/graduationPlanApi';
import { toProblem } from '../../utils/errorMessage';
import { formatDate, termKey, termLabel } from '../../constants/graduationPlans';

const STANDING_LABELS = { good: 'Good standing', probation: 'On probation' };
const deleteLinkClass = 'inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500';

export default function GraduationPlanEditorPage() {
  const { planId, studentId } = useParams();
  return <Editor key={planId || studentId} planId={planId} studentId={studentId} />;
}

function Editor({ planId, studentId }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [load, setLoad] = useState({ status: 'loading', problem: null });
  const [plan, setPlan] = useState(null);
  const [data, setData] = useState(null);
  const [assign, setAssign] = useState({});
  const [dropped, setDropped] = useState(0);
  const [exitId, setExitId] = useState('');
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState(null);
  const [flash, setFlash] = useState(() => location.state?.flash || '');
  const [dialog, setDialog] = useState(''); // 'submit' | 'delete' | 'exit'

  useEffect(() => {
    if (location.state?.flash) navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let found = null;
        let sid = studentId;
        if (planId) {
          found = await graduationPlanApi.get(planId);
          sid = found.student;
        } else {
          // A student has one open plan at a time: open it instead of starting a second one.
          const open = (await graduationPlanApi.list({ studentId })).find((p) => ['draft', 'submitted'].includes(p.status));
          if (open) { navigate(`/advisor/graduation-plans/${open._id}`, { replace: true }); return; }
        }
        const planning = await graduationPlanApi.planning(sid);
        if (cancelled) return;
        const initial = initialAssignments(found, planning.terms);
        setPlan(found);
        setData(planning);
        setAssign(initial.assign);
        setDropped(initial.dropped);
        setExitId(found?.exitExamRequest ?? '');
        setLoad({ status: 'ready', problem: null });
      } catch (err) {
        if (!cancelled) setLoad({ status: 'error', problem: toProblem(err, 'The graduation plan could not be loaded.') });
      }
    })();
    return () => { cancelled = true; };
  }, [planId, studentId, navigate]);

  if (load.status === 'loading') {
    return <div className="flex justify-center py-24 text-indigo-600" role="status" aria-label="Loading plan"><Loader2 className="h-8 w-8 animate-spin" /></div>;
  }
  if (load.status === 'error') {
    return (
      <div className="space-y-4">
        <BackLink to="/advisor/graduation-plans">Back to graduation plans</BackLink>
        <ProblemAlert problem={load.problem} />
      </div>
    );
  }

  const terms = data.terms;
  // An Advisor removed from the advising system can still open their plans, but not change them.
  const locked = data.canEdit === false;
  const readOnly = (Boolean(plan) && plan.status !== 'draft') || locked;
  const exitRequests = data.exitExamRequests ?? [];
  const exitChoice = data.approvedExitExams.find((e) => e.requestId === exitId);
  const toAssign = data.remainingCourses.filter((c) => c.courseId !== exitChoice?.courseId);
  const used = hoursByTerm(toAssign, assign);
  const unassigned = toAssign.filter((c) => !assign[c.courseId]);
  const failed = data.remainingCourses.filter((c) => c.isFailed);
  const pendingExit = failed.length === 1 && exitRequests.find((r) => r.status === 'pending' && r.courseCode === failed[0].code);

  // After an exit-exam request is sent, reload so the pending request shows and the button goes away.
  const reloadPlanning = async () => {
    try { setData(await graduationPlanApi.planning(data.student.id)); } catch { /* keep the current data */ }
  };
  const pickTerm = (courseId, key) => setAssign((a) => {
    const next = { ...a };
    if (key) next[courseId] = key; else delete next[courseId];
    return next;
  });
  const pickExit = (requestId) => {
    setExitId(requestId);
    const hit = data.approvedExitExams.find((e) => e.requestId === requestId);
    if (hit) setAssign((a) => { const next = { ...a }; delete next[hit.courseId]; return next; });
  };
  const closeDialog = () => { if (!busy) { setDialog(''); setProblem(null); } };

  const persist = (unfinished) => {
    const body = buildPlanBody({
      terms, courses: toAssign, assign, exitExamRequestId: exitId, unfinished, studentId: plan ? undefined : data.student.id,
    });
    return plan ? graduationPlanApi.update(plan._id, body) : graduationPlanApi.create(body);
  };

  const saveDraft = async () => {
    setBusy('save'); setProblem(null); setFlash('');
    try {
      const saved = await persist(true);
      if (plan) { setPlan(saved); setFlash('Draft saved.'); } else navigate(`/advisor/graduation-plans/${saved._id}`, { replace: true, state: { flash: 'Draft saved.' } });
    } catch (err) {
      setProblem(toProblem(err, 'The draft could not be saved.'));
    } finally { setBusy(''); }
  };

  const submit = async () => {
    setBusy('submit'); setProblem(null);
    try {
      const saved = await persist(false); // strict: every remaining course must be placed
      if (!plan) setPlan(saved);
      await graduationPlanApi.submit(saved._id);
      navigate('/advisor/graduation-plans', { state: { flash: 'Plan submitted. It is read-only until the Coordinator decides.' } });
    } catch (err) {
      setProblem(toProblem(err, 'The plan could not be submitted.'));
    } finally { setBusy(''); }
  };

  const remove = async () => {
    setBusy('delete'); setProblem(null);
    try {
      await graduationPlanApi.remove(plan._id);
      navigate('/advisor/graduation-plans', { state: { flash: 'Draft deleted.' } });
    } catch (err) {
      setProblem(toProblem(err, 'The draft could not be deleted.'));
    } finally { setBusy(''); }
  };

  const { student } = data;
  return (
    <PageShell
      title={`Graduation plan: ${student.name}`}
      description={`${student.studentId} · Semester ${student.currentSemester} · ${STANDING_LABELS[student.standing] ?? student.standing}`}
      backTo="/advisor/graduation-plans"
      backLabel="Back to graduation plans"
      actions={readOnly ? (plan ? <PlanStatusBadge status={plan.status} /> : null) : (
        <>
          <Button variant="secondary" onClick={saveDraft} loading={busy === 'save'} disabled={Boolean(busy)}>Save draft</Button>
          <Button onClick={() => { setProblem(null); setDialog('submit'); }} disabled={Boolean(busy)}>Submit plan</Button>
        </>
      )}
    >
      <Alert variant="success">{flash}</Alert>
      {!dialog && <ProblemAlert problem={problem} />}
      {locked && (
        <Alert variant="notice">
          You are not in the advising system, so you can view this graduation plan but not create, change, submit or delete it, or request an exit exam.
        </Alert>
      )}
      {readOnly && plan?.status === 'accepted' && (
        <Alert variant="success">
          Accepted by {plan.decision?.decidedBy?.fullName || 'the Coordinator'} on {formatDate(plan.decision?.decidedAt)}. The student can now see this plan.
          {plan.decision?.note ? ` Note: ${plan.decision.note}` : ''}
        </Alert>
      )}
      {readOnly && plan && !['accepted', 'draft'].includes(plan.status) && (
        <Alert variant="notice">
          This plan is {plan.status}{plan.submittedAt ? ` (submitted ${formatDate(plan.submittedAt)})` : ''} and read-only while it waits for the Coordinator.
        </Alert>
      )}
      {/* Req 113: a rejected plan comes back here as a draft; show why so the Advisor can correct it. */}
      {!readOnly && plan?.decision?.status === 'rejected' && (
        <Alert variant="warning" icon={AlertCircle}>
          {plan.decision.decidedBy?.fullName || 'The Coordinator'} rejected this plan on {formatDate(plan.decision.decidedAt)}: {plan.decision.note} Correct it and submit it again.
        </Alert>
      )}
      {dropped > 0 && !readOnly && (
        <Alert variant="warning" icon={AlertCircle}>
          {dropped} planned {dropped === 1 ? 'course is' : 'courses are'} in a term that is no longer available and now show as not assigned.
        </Alert>
      )}

      <div className="grid gap-8 lg:grid-cols-3">
        <section aria-labelledby="courses-title" className="lg:col-span-2">
          <h2 id="courses-title" className="text-lg font-semibold text-gray-900">
            {readOnly ? 'Planned courses' : `Remaining courses (${toAssign.length})`}
          </h2>
          {readOnly ? (
            <div className="mt-4 space-y-4">
              {!plan && <p className="text-sm text-gray-500">No graduation plan has been saved for this student.</p>}
              {plan?.terms.map((t) => (
                <div key={t._id ?? termKey(t)} className="rounded-xl border border-gray-200 bg-white p-4">
                  <p className="font-semibold text-gray-900">{termLabel(t)} <span className="font-normal text-gray-500">· {t.courses.reduce((n, c) => n + c.creditHours, 0)} of {t.creditHourLimit} credit hours</span></p>
                  <p className="mt-1 text-sm text-gray-600">{t.courses.map((c) => c.courseCode).join(', ')}</p>
                </div>
              ))}
              {exitChoice && <p className="text-sm text-gray-600">{exitChoice.courseCode} is covered by an approved exit exam.</p>}
            </div>
          ) : toAssign.length === 0 ? (
            <p className="mt-4 text-sm text-gray-500">No remaining courses to place.</p>
          ) : (
            <ul className="mt-4 divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200 bg-white">
              {toAssign.map((c) => (
                <li key={c.courseId} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-900">{c.code} <span className="font-normal text-gray-600">{c.name}</span></p>
                    <p className="text-sm text-gray-500">
                      {c.creditHours} credit hours · offered {c.offeringSeasons.join(', ') || 'in no season'}
                      {c.isFailed ? ' · failed, must be repeated' : ''}
                      {c.prerequisites.length ? ` · needs ${c.prerequisites.join(', ')}` : ''}
                    </p>
                  </div>
                  <select
                    aria-label={`Term for ${c.code}`}
                    value={assign[c.courseId] || ''}
                    onChange={(e) => pickTerm(c.courseId, e.target.value)}
                    disabled={Boolean(busy)}
                    className={`${inputClass(false)} sm:w-56`}
                  >
                    <option value="">Not assigned</option>
                    {terms.map((t) => {
                      const offered = c.offeringSeasons.includes(t.season);
                      return <option key={termKey(t)} value={termKey(t)} disabled={!offered}>{termLabel(t)}{offered ? '' : ' (not offered)'}</option>;
                    })}
                  </select>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside className="space-y-8">
          {!readOnly && (
            <section aria-labelledby="hours-title">
              <h2 id="hours-title" className="text-lg font-semibold text-gray-900">Credit hours per term</h2>
              {Object.keys(used).length === 0 ? (
                <p className="mt-3 text-sm text-gray-500">Nothing is assigned yet.</p>
              ) : (
                <ul className="mt-3 space-y-2 text-sm">
                  {terms.filter((t) => used[termKey(t)]).map((t) => {
                    const over = used[termKey(t)] > t.standardCreditHourLimit;
                    return (
                      <li key={termKey(t)} className="flex items-center justify-between gap-3">
                        <span className="text-gray-700">{termLabel(t)}</span>
                        <span className={over ? 'font-semibold text-red-700' : 'text-gray-900'}>
                          {over && <AlertCircle className="mr-1 inline h-4 w-4" aria-hidden="true" />}
                          {used[termKey(t)]} / {t.standardCreditHourLimit}{over ? ' over the limit' : ''}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className={`mt-3 text-sm ${unassigned.length ? 'text-amber-700' : 'text-green-700'}`}>
                {unassigned.length ? `${unassigned.length} not assigned yet: ${unassigned.map((c) => c.code).join(', ')}` : 'Every remaining course is assigned.'}
              </p>
            </section>
          )}

          {!readOnly && (data.approvedExitExams.length > 0 ? (
            <SelectField
              label="Exit exam"
              value={exitId}
              onChange={pickExit}
              placeholder="No exit exam"
              options={data.approvedExitExams.map((e) => ({ value: e.requestId, label: `${e.courseCode} (approved)` }))}
              hint="The course covered by an approved exit exam is not placed in a term."
            />
          ) : failed.length === 1 && (
            <section aria-labelledby="exit-title">
              <h2 id="exit-title" className="text-lg font-semibold text-gray-900">Exit exam</h2>
              {pendingExit ? (
                <p className="mt-2 text-sm text-gray-600">
                  An exit exam for {failed[0].code} was requested on {formatDate(pendingExit.requestedAt)} and is waiting for the Coordinator's decision. Until then, the course still has to be placed in a term to submit the plan.
                </p>
              ) : (
                <>
                  <p className="mt-2 text-sm text-gray-600">
                    {failed[0].code} is the only failed course. If it cannot be placed in a term before graduation, ask the Coordinator for an exit exam.
                  </p>
                  <div className="mt-3"><Button variant="secondary" onClick={() => setDialog('exit')} disabled={Boolean(busy)}>Request exit exam</Button></div>
                </>
              )}
            </section>
          ))}

          {exitRequests.length > 0 && (
            <section aria-labelledby="exit-requests-title">
              <h2 id="exit-requests-title" className="text-lg font-semibold text-gray-900">Exit-exam requests</h2>
              <ul className="mt-3 space-y-3">
                {exitRequests.map((r) => (
                  <li key={r.id} className="rounded-xl border border-gray-200 bg-white p-4 text-sm">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-semibold text-gray-900">{r.courseCode}</span>
                      <DecisionBadge status={r.status} />
                    </div>
                    <p className="mt-1 text-gray-500">Requested {formatDate(r.requestedAt)}{r.requestedBy ? ` by ${r.requestedBy}` : ''}</p>
                    {r.note && (
                      <p className="mt-2 text-gray-700">
                        {r.decidedBy || 'The Coordinator'}{r.decidedAt ? ` (${formatDate(r.decidedAt)})` : ''}: {r.note}
                      </p>
                    )}
                    {r.status === 'rejected' && (
                      <p className="mt-2 text-amber-700">Place {r.courseCode} in a valid term before submitting the plan.</p>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {plan?.status === 'draft' && !locked && (
            <button type="button" className={deleteLinkClass} onClick={() => { setProblem(null); setDialog('delete'); }} disabled={Boolean(busy)}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />Delete draft
            </button>
          )}
        </aside>
      </div>

      <ConfirmDialog
        open={dialog === 'submit'}
        title="Submit this plan?"
        confirmLabel="Submit plan"
        confirmVariant="primary"
        loading={busy === 'submit'}
        error={problem ? <ProblemText problem={problem} /> : null}
        onConfirm={submit}
        onCancel={closeDialog}
      >
        Every remaining course must be assigned (or covered by an approved exit exam). After submitting, the plan is read-only until the Coordinator decides.
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === 'delete'}
        title="Delete this draft?"
        confirmLabel="Delete draft"
        loading={busy === 'delete'}
        error={problem ? <ProblemText problem={problem} /> : null}
        onConfirm={remove}
        onCancel={closeDialog}
      >
        The draft is removed for good. You can start a new plan for {student.name} afterwards.
      </ConfirmDialog>
      <ExitExamRequestDialog
        open={dialog === 'exit'}
        studentId={student.id}
        courseCode={failed[0]?.code}
        onClose={closeDialog}
        onSent={(message) => { setDialog(''); setFlash(message); reloadPlanning(); }}
      />
    </PageShell>
  );
}
