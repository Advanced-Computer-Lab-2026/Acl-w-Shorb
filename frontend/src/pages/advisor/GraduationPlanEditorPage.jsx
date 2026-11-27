// Reqs 103-107, 108: plan an advising student's remaining courses term by term.
//   Save draft  -> Req 106 (unfinished allowed) / Req 104 (update)    Delete draft -> Req 105
//   Submit plan -> Req 103 / 104 strict check, then Req 107 submit    Request exit exam -> Req 108
// New plan:      /advisor/graduation-plans/new/:studentId (opens the student's open plan instead, if any)
// Existing plan: /advisor/graduation-plans/:planId (read-only once submitted)
// Laid out like the admin record pages: serif title with the actions, then one white sheet in parts
// (Decision, Courses, Credit hours, Exit exam, Exit-exam requests), via the shared request-page components.
import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, Loader2, Trash2 } from 'lucide-react';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import ProblemAlert, { ProblemText } from '../../components/ui/ProblemAlert';
import { SelectField } from '../../components/ui/FormFields';
import { controlClass, primaryButtonClass, secondaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import { StatusText } from '../../components/requests/RequestList';
import { DecisionRecord, RecordRow, RecordSheet, ReviewBody, ReviewHeader, ReviewLoading } from '../../components/requests/RequestReview';
import ExitExamRequestDialog from '../../components/graduation/ExitExamRequestDialog';
import { buildPlanBody, hoursByTerm, initialAssignments } from '../../components/graduation/planForm';
import { graduationPlanApi } from '../../api/graduationPlanApi';
import { toProblem } from '../../utils/errorMessage';
import { DECISION_LABELS, PLAN_STATUS_LABELS, formatDate, termKey, termLabel } from '../../constants/graduationPlans';

const STANDING_LABELS = { good: 'Good standing', probation: 'On probation' };
const BACK = '/advisor/graduation-plans';
const BACK_LABEL = 'Back to graduation plans';
// A message about the whole plan, on the page background above the sheet: a thin rule on the left, no fill.
// Delete is destructive: the text-link look in maroon.
const deleteLinkClass = textLinkClass.replace('text-indigo-600', 'text-maroon');
const noteClass = (tone) => `border-l-2 py-1 pl-4 text-ink ${tone === 'warning' ? 'border-amber-600' : tone === 'success' ? 'border-emerald-700' : 'border-indigo-600'}`;

// A term's name and its hours on the tinted band with the navy rule, the same band as the admin tables.
const termBand = 'flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-indigo-600 bg-[#f3f4f9] px-3 py-2.5';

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
  const [attempt, setAttempt] = useState(0); // Try again after a failed load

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
  }, [planId, studentId, navigate, attempt]);
  if (load.status === 'loading') {
    return <ReviewBody><ReviewHeader backTo={BACK} backLabel={BACK_LABEL} /><ReviewLoading label="Loading the plan…" /></ReviewBody>;
  }
  if (load.status === 'error') {
    return (
      <ReviewBody>
        <ReviewHeader backTo={BACK} backLabel={BACK_LABEL} />
        <h1 className="font-serif text-4xl font-semibold text-ink">Couldn&apos;t load the graduation plan</h1>
        <ProblemAlert problem={load.problem} />
        <button type="button" onClick={() => { setLoad({ status: 'loading', problem: null }); setAttempt((n) => n + 1); }} className={textLinkClass}>Try again</button>
      </ReviewBody>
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
  const decidedBy = plan?.decision?.decidedBy?.fullName;
  return (
    <ReviewBody>
      <ReviewHeader
        backTo={BACK}
        backLabel={BACK_LABEL}
        title="Graduation plan"
        meta={[student.name, student.studentId, `Semester ${student.currentSemester}`, STANDING_LABELS[student.standing] ?? student.standing, !plan && 'New plan, not saved yet']}
        status={plan ? { value: plan.status, label: PLAN_STATUS_LABELS[plan.status] ?? plan.status } : null}
        actions={!readOnly && (
          <>
            <button type="button" onClick={saveDraft} disabled={Boolean(busy)} className={secondaryButtonClass}>
              {busy === 'save' && <Loader2 aria-hidden="true" className="h-4 w-4 motion-safe:animate-spin" />}Save draft
            </button>
            <button type="button" onClick={() => { setProblem(null); setDialog('submit'); }} disabled={Boolean(busy)} className={primaryButtonClass}>Submit plan</button>
          </>
        )}
      />

      {flash && <p role="status" className="font-semibold text-emerald-800">{flash}</p>}
      {!dialog && <ProblemAlert problem={problem} />}
      {locked && (
        <p role="status" className={noteClass('notice')}>
          You are not in the advising system, so you can view this graduation plan but not create, change, submit or delete it, or request an exit exam.
        </p>
      )}
      {dropped > 0 && !readOnly && (
        <p role="status" className={`${noteClass('warning')} flex items-start gap-2`}>
          <AlertCircle aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-amber-700" />
          {dropped} planned {dropped === 1 ? 'course is' : 'courses are'} in a term that is no longer available and now show as not assigned.
        </p>
      )}

      <RecordSheet>
        {/* The Coordinator's response (Reqs 107, 113): waiting, accepted, or rejected and back here as a draft. */}
        {readOnly && plan?.status === 'accepted' && (
          <RecordRow label="Decision">
            <DecisionRecord
              outcome={`Accepted by ${decidedBy || 'the Coordinator'} on ${formatDate(plan.decision?.decidedAt)}. The student can now see this plan.`}
              note={plan.decision?.note ? `Note: ${plan.decision.note}` : ''}
            />
          </RecordRow>
        )}
        {readOnly && plan && !['accepted', 'draft'].includes(plan.status) && (
          <RecordRow label="Decision">
            <p className="max-w-prose text-ink">
              {plan.submittedAt ? `Submitted ${formatDate(plan.submittedAt)}. ` : ''}Read-only while it waits for the Coordinator.
            </p>
          </RecordRow>
        )}
        {/* Req 113: a rejected plan comes back here as a draft; show why so the Advisor can correct it. */}
        {!readOnly && plan?.decision?.status === 'rejected' && (
          <RecordRow label="Decision">
            <div className="max-w-prose space-y-2">
              <p className="flex items-start gap-2 font-semibold text-maroon">
                <AlertCircle aria-hidden="true" className="mt-1 h-4 w-4 shrink-0" />
                {decidedBy || 'The Coordinator'} rejected this plan on {formatDate(plan.decision.decidedAt)}:
              </p>
              <p className="whitespace-pre-wrap break-words text-ink">{plan.decision.note}</p>
              <p className="text-muted">Correct it and submit it again.</p>
            </div>
          </RecordRow>
        )}

        <RecordRow label="Courses">
          <h3 className="font-semibold text-ink">{readOnly ? 'Planned courses' : `Courses to place (${toAssign.length})`}</h3>
          {readOnly ? (
            <>
              {!plan && <p className="text-muted">No graduation plan has been saved for this student.</p>}
              {plan?.terms.length > 0 && (
                <ol className="space-y-6">
                  {plan.terms.map((t) => (
                    <li key={t._id ?? termKey(t)} className="border border-rule">
                      <div className={termBand}>
                        <h4 className="font-semibold text-indigo-600">{termLabel(t)}</h4>
                        <p className="text-sm tabular-nums text-muted">{t.courses.reduce((n, c) => n + c.creditHours, 0)} of {t.creditHourLimit} credit hours</p>
                      </div>
                      <ul className="divide-y divide-rule">
                        {t.courses.map((c) => (
                          <li key={String(c.course ?? c.courseCode)} className="flex items-baseline justify-between gap-4 px-3 py-3 text-[15px]">
                            <span className="min-w-0 font-semibold text-ink">{c.courseCode}</span>
                            <span className="shrink-0 tabular-nums text-muted">{c.creditHours} credit hours</span>
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ol>
              )}
              {exitChoice && <p className="text-ink">{exitChoice.courseCode} is covered by an approved exit exam.</p>}
            </>
          ) : toAssign.length === 0 ? (
            <p className="text-muted">No remaining courses to place.</p>
          ) : (
            <ul className="divide-y divide-rule border border-rule">
              {toAssign.map((c) => (
                <li key={c.courseId} className="grid gap-3 px-3 py-4 sm:grid-cols-[minmax(0,1fr)_15rem] sm:items-center sm:gap-6">
                  <div className="min-w-0">
                    <p className="text-[15px] text-ink"><span className="font-semibold">{c.code}</span> {c.name}</p>
                    <p className="mt-0.5 text-sm text-muted">
                      {c.creditHours} credit hours · offered {c.offeringSeasons.join(', ') || 'in no season'}
                      {c.isFailed && <span className="font-semibold text-maroon"> · failed, must be repeated</span>}
                      {c.prerequisites.length ? ` · needs ${c.prerequisites.join(', ')}` : ''}
                    </p>
                  </div>
                  <select
                    aria-label={`Term for ${c.code}`}
                    value={assign[c.courseId] || ''}
                    onChange={(e) => pickTerm(c.courseId, e.target.value)}
                    disabled={Boolean(busy)}
                    className={controlClass(false)}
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
        </RecordRow>

        {!readOnly && (
          <RecordRow label="Credit hours">
            <div className="max-w-xl space-y-3 border-t-2 border-indigo-600 bg-[#f3f4f9] px-4 py-3">
            {Object.keys(used).length === 0 ? (
              <p className="text-muted">Nothing is assigned yet.</p>
            ) : (
              <ul className="divide-y divide-rule">
                {terms.filter((t) => used[termKey(t)]).map((t) => {
                  const over = used[termKey(t)] > t.standardCreditHourLimit;
                  return (
                    <li key={termKey(t)} className="flex items-baseline justify-between gap-3 py-2.5 text-[15px]">
                      <span className="text-ink">{termLabel(t)}</span>
                      <span className={`tabular-nums ${over ? 'font-semibold text-maroon' : 'text-ink'}`}>
                        {over && <AlertCircle className="mr-1 inline h-4 w-4 align-[-2px]" aria-hidden="true" />}
                        {used[termKey(t)]} / {t.standardCreditHourLimit}{over ? ' over the limit' : ''}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className={unassigned.length ? 'font-semibold text-amber-800' : 'font-semibold text-emerald-800'}>
              {unassigned.length ? `${unassigned.length} not assigned yet: ${unassigned.map((c) => c.code).join(', ')}` : 'Every remaining course is assigned.'}
            </p>
            </div>
          </RecordRow>
        )}

        {/* Req 108: an approved exit exam replaces placing the course; with one failed course left, ask for one. */}
        {!readOnly && (data.approvedExitExams.length > 0 ? (
          <RecordRow label="Exit exam">
            <div className="max-w-md">
              <SelectField
                label="Exit exam"
                value={exitId}
                onChange={pickExit}
                placeholder="No exit exam"
                options={data.approvedExitExams.map((e) => ({ value: e.requestId, label: `${e.courseCode} (approved)` }))}
                hint="The course covered by an approved exit exam is not placed in a term."
              />
            </div>
          </RecordRow>
        ) : failed.length === 1 && (
          <RecordRow label="Exit exam">
            {pendingExit ? (
              <div className="max-w-prose text-ink">
                <p>Exit exam for {failed[0].code} requested {formatDate(pendingExit.requestedAt)} · waiting for the Coordinator</p>
                <p>Until it is approved, place {failed[0].code} in a term to submit the plan.</p>
              </div>
            ) : (
              <>
                <p className="max-w-prose text-ink">
                  {failed[0].code} is the only failed course. If it cannot be placed in a term before graduation, request an exit exam.
                </p>
                <div><button type="button" onClick={() => setDialog('exit')} disabled={Boolean(busy)} className={secondaryButtonClass}>Request exit exam</button></div>
              </>
            )}
          </RecordRow>
        ))}

        {exitRequests.length > 0 && (
          <RecordRow label="Exit-exam requests">
            <ul className="max-w-3xl divide-y divide-rule border border-rule">
              {exitRequests.map((r) => (
                <li key={r.id} className="space-y-1 px-3 py-3 text-[15px]">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="font-semibold text-ink">{r.courseCode}</span>
                    <StatusText status={r.status} label={DECISION_LABELS[r.status] ?? r.status} />
                  </div>
                  <p className="text-sm text-muted">Requested {formatDate(r.requestedAt)}{r.requestedBy ? ` by ${r.requestedBy}` : ''}</p>
                  {r.note && (
                    <p className="text-ink">
                      {r.decidedBy || 'The Coordinator'}{r.decidedAt ? ` (${formatDate(r.decidedAt)})` : ''}: {r.note}
                    </p>
                  )}
                  {r.status === 'rejected' && (
                    <p className="font-semibold text-amber-800">Place {r.courseCode} in a valid term before submitting the plan.</p>
                  )}
                </li>
              ))}
            </ul>
          </RecordRow>
        )}
      </RecordSheet>

      {plan?.status === 'draft' && !locked && (
        <div>
          <button type="button" className={deleteLinkClass} onClick={() => { setProblem(null); setDialog('delete'); }} disabled={Boolean(busy)}>
            <Trash2 className="h-4 w-4" aria-hidden="true" />Delete draft
          </button>
        </div>
      )}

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
    </ReviewBody>
  );
}
