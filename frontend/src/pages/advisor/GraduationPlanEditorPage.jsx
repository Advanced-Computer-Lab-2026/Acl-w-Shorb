// Reqs 103-107, 108: plan an advising student's remaining courses term by term.
//   Save draft  -> Req 106 (unfinished allowed) / Req 104 (update)    Delete draft -> Req 105
//   Submit plan -> Req 103 / 104 strict check, then Req 107 submit    Request exit exam -> Req 108
// Choose student: /advisor/graduation-plans/new (the list's "New plan"), then
// New plan:      /advisor/graduation-plans/new/:studentId (opens the student's open plan instead, if any)
// Existing plan: /advisor/graduation-plans/:planId (read-only once submitted)
// Laid out like the admin record pages: serif title with the actions, then one white sheet in parts
// (Courses, Credit hours, Exit exam, Exit-exam requests, Decision last), via the shared request-page components;
// tables in the course catalogue's style, Delete draft as a maroon link at the bottom.
import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import useBackLink from '../../hooks/useBackLink';
import { AlertCircle, Loader2 } from 'lucide-react';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import ProblemAlert, { ProblemText } from '../../components/ui/ProblemAlert';
import { SelectField } from '../../components/ui/FormFields';
import { controlClass, primaryButtonClass, secondaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import { StatusText } from '../../components/requests/RequestList';
import {
  DecisionRecord, RecordRow, RecordSheet, RecordWideRow, ReviewBody, ReviewHeader, ReviewLoading,
} from '../../components/requests/RequestReview';
import ExitExamRequestDialog from '../../components/graduation/ExitExamRequestDialog';
import AdvisingStudentPicker from '../../components/advising/AdvisingStudentPicker';
import { buildPlanBody, hoursByTerm, initialAssignments } from '../../components/graduation/planForm';
import { graduationPlanApi } from '../../api/graduationPlanApi';
import { toProblem } from '../../utils/errorMessage';
import {
  DECISION_LABELS, PLAN_STATUS_LABELS, SEASON_LABELS, formatDate, termKey, termLabel,
} from '../../constants/graduationPlans';
import '../../components/ui/RecordTable.css';
import '../../components/ui/DataCard.css';

const STANDING_LABELS = { good: 'Good standing', probation: 'On probation' };
const BACK = '/advisor/graduation-plans';
const BACK_LABEL = 'Back to graduation plans';
// A message about the whole plan, on the page background above the sheet: a thin rule on the left, no fill.
// Delete is destructive: the text-link look in maroon.
const deleteLinkClass = textLinkClass.replace('text-indigo-600', 'text-maroon');
const noteClass = (tone) => `border-l-2 py-1 pl-4 text-ink ${tone === 'warning' ? 'border-amber-600' : tone === 'success' ? 'border-emerald-700' : 'border-indigo-600'}`;

const seasons = (list) => list.map((s) => SEASON_LABELS[s] ?? s).join(', ') || 'Not offered';

// Tables in the course catalogue's style (tinted header band, navy rule, 15px rows), as on the slot-change page.
const tableCard = 'data-card record-table-surface overflow-x-auto !p-0';

// Draft: every remaining course with its hours, seasons and what to watch (failed, prerequisites), and a term to put it in.
function CoursesToPlace({ courses, terms, assign, onPick, busy }) {
  return (
    <div className={tableCard} role="region" aria-label="Courses to place" tabIndex={0}>
      <table className="record-table min-w-[44rem]">
        <caption className="sr-only">Remaining courses and the term each is placed in</caption>
        <thead>
          <tr>
            <th scope="col">Course</th>
            <th scope="col" className="data-end">Credit hours</th>
            <th scope="col">Offered</th>
            <th scope="col" className="w-60">Term</th>
          </tr>
        </thead>
        <tbody>
          {courses.map((c) => (
            <tr key={c.courseId}>
              <th scope="row" className="!font-normal">
                <span className="block font-semibold text-ink">{c.code}</span>
                <span className="block text-ink">{c.name}</span>
                {c.isFailed && <span className="block text-sm font-semibold text-maroon">Failed, must be repeated</span>}
                {c.prerequisites.length > 0 && <span className="block text-sm text-muted">Needs {c.prerequisites.join(', ')}</span>}
              </th>
              <td className="data-end tabular-nums">{c.creditHours}</td>
              <td className="whitespace-nowrap">{seasons(c.offeringSeasons)}</td>
              <td>
                <select
                  aria-label={`Term for ${c.code}`}
                  value={assign[c.courseId] || ''}
                  onChange={(e) => onPick(c.courseId, e.target.value)}
                  disabled={busy}
                  className={controlClass(false)}
                >
                  <option value="">Not assigned</option>
                  {terms.map((t) => {
                    const offered = c.offeringSeasons.includes(t.season);
                    return <option key={termKey(t)} value={termKey(t)} disabled={!offered}>{termLabel(t)}{offered ? '' : ' (not offered)'}</option>;
                  })}
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Draft: the hours placed in each term against its limit; over the limit in maroon.
function TermHours({ terms, used }) {
  return (
    <div className={tableCard} role="region" aria-label="Credit hours by term" tabIndex={0}>
      <table className="record-table">
        <caption className="sr-only">Credit hours placed in each term</caption>
        <thead>
          <tr>
            <th scope="col">Term</th>
            <th scope="col" className="data-end">Placed</th>
            <th scope="col" className="data-end">Limit</th>
          </tr>
        </thead>
        <tbody>
          {terms.map((t) => {
            const hours = used[termKey(t)];
            const over = hours > t.standardCreditHourLimit;
            return (
              <tr key={termKey(t)}>
                <th scope="row" className="!font-normal text-ink">{termLabel(t)}</th>
                <td className={`data-end tabular-nums ${over ? 'font-semibold text-maroon' : ''}`}>{hours}{over && <span className="block text-sm">Over the limit</span>}</td>
                <td className="data-end tabular-nums">{t.standardCreditHourLimit}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// Submitted or accepted: one table, a heading row per term with its hours (like the study-group rows on the
// slot-change page), then its courses with their names.
function PlannedTerms({ terms, names }) {
  return (
    <div className={tableCard} role="region" aria-label="Planned courses by term" tabIndex={0}>
      <table className="record-table min-w-[32rem]">
        <caption className="sr-only">Planned courses by term</caption>
        <thead>
          <tr>
            <th scope="col">Course</th>
            <th scope="col" className="data-end">Credit hours</th>
          </tr>
        </thead>
        {terms.map((t) => (
          <tbody key={t._id ?? termKey(t)}>
            <tr>
              <th scope="colgroup" colSpan={2} className="!py-0">
                <span className="flex min-h-12 items-center justify-between gap-3">
                  <span className="font-semibold text-ink">{termLabel(t)}</span>
                  <span className="text-sm font-normal tabular-nums text-muted">{t.courses.reduce((n, c) => n + c.creditHours, 0)} of {t.creditHourLimit} credit hours</span>
                </span>
              </th>
            </tr>
            {t.courses.map((c) => (
              <tr key={String(c.course ?? c.courseCode)}>
                <th scope="row" className="!font-normal">
                  <span className="block font-semibold text-ink">{c.courseCode}</span>
                  {names[c.courseCode] && <span className="block text-ink">{names[c.courseCode]}</span>}
                </th>
                <td className="data-end tabular-nums">{c.creditHours}</td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}

export default function GraduationPlanEditorPage() {
  const { planId, studentId } = useParams();
  const navigate = useNavigate();
  // "New plan" from the list: choose the student here, then open their plan (or their open one, see Editor).
  if (!planId && !studentId) return <NewPlanPicker onChoose={(id) => navigate(`/advisor/graduation-plans/new/${id}`)} />;
  return <Editor key={planId || studentId} planId={planId} studentId={studentId} />;
}

// Which plan a student already has: the open one (draft or submitted) first, then the newest other one.
const PLAN_ORDER = { draft: 0, submitted: 0, accepted: 1, rejected: 2 };
function plansByStudent(plans) {
  const best = {};
  plans.forEach((plan) => {
    const key = String(plan.student?._id ?? plan.student);
    const held = best[key];
    if (!held || (PLAN_ORDER[plan.status] ?? 3) < (PLAN_ORDER[held.status] ?? 3)) best[key] = plan;
  });
  return best;
}

function NewPlanPicker({ onChoose }) {
  const [plans, setPlans] = useState({});
  useEffect(() => {
    let cancelled = false;
    graduationPlanApi.list()
      .then((list) => { if (!cancelled) setPlans(plansByStudent(list)); })
      .catch(() => { /* the column then shows dashes; choosing a student still opens their open plan */ });
    return () => { cancelled = true; };
  }, []);
  const planColumn = {
    header: 'Plan',
    render: (student) => {
      const plan = plans[String(student.id)];
      return plan
        ? <StatusText status={plan.status} label={PLAN_STATUS_LABELS[plan.status] ?? plan.status} />
        : <span aria-label="No plan yet" className="text-muted">—</span>;
    },
  };
  return (
    <ReviewBody>
      <AdvisingStudentPicker title="New graduation plan" onChoose={onChoose} extraColumn={planColumn} />
    </ReviewBody>
  );
}

function Editor({ planId, studentId }) {
  const navigate = useNavigate();
  const location = useLocation();
  // Opened from a student's record, Back returns to it; kept when a saved draft moves to its own address.
  const { backTo, backLabel, backState, back } = useBackLink(BACK, BACK_LABEL);
  const [origin] = useState(() => (back ? { back } : null));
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
    if (location.state?.flash) navigate(location.pathname, { replace: true, state: origin });
  }, [location, navigate, origin]);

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
          // One plan per student: open their draft, submitted or accepted plan instead of starting another one.
          const open = (await graduationPlanApi.list({ studentId })).find((p) => ['draft', 'submitted', 'accepted'].includes(p.status));
          if (open) { navigate(`/advisor/graduation-plans/${open._id}`, { replace: true, state: origin }); return; }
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
  }, [planId, studentId, navigate, attempt, origin]);
  if (load.status === 'loading') {
    return <ReviewBody><ReviewHeader backTo={backTo} backLabel={backLabel} backState={backState} /><ReviewLoading label="Loading the plan…" /></ReviewBody>;
  }
  if (load.status === 'error') {
    return (
      <ReviewBody>
        <ReviewHeader backTo={backTo} backLabel={backLabel} backState={backState} />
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
      if (plan) { setPlan(saved); setFlash('Draft saved.'); } else navigate(`/advisor/graduation-plans/${saved._id}`, { replace: true, state: { ...origin, flash: 'Draft saved.' } });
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
  // Saved plans keep only course codes; the names come from the student's remaining courses.
  const names = Object.fromEntries(data.remainingCourses.map((c) => [c.code, c.name]));
  const placed = toAssign.length - unassigned.length;
  return (
    <ReviewBody>
      {/* Like the slot-change and extra-hours pages: no back link (the sidebar is the way back), who and when in
          the line under the title. */}
      <ReviewHeader
        backTo={backTo}
        backLabel={backLabel}
        backState={backState}
        title="Graduation plan"
        meta={[
          student.name, student.studentId, `Semester ${student.currentSemester}`, STANDING_LABELS[student.standing] ?? student.standing,
          !plan && 'New plan, not saved yet',
          readOnly && plan?.submittedAt && `Submitted ${formatDate(plan.submittedAt)}`,
        ]}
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
      {/* Req 113: a rejected plan comes back here as a draft. Why it was rejected is read before editing, so it
          sits above the sheet, not in the Decision row at the end. */}
      {!readOnly && plan?.decision?.status === 'rejected' && (
        <div role="status" className="max-w-prose space-y-1 border-l-2 border-maroon py-1 pl-4">
          <p className="font-semibold text-maroon">{decidedBy || 'The Coordinator'} rejected this plan on {formatDate(plan.decision.decidedAt)}</p>
          {plan.decision.note && <p className="whitespace-pre-wrap break-words text-ink">{plan.decision.note}</p>}
        </div>
      )}

      <RecordSheet>
        {/* The table names itself ("Course", the terms), so it takes the full width without a side label. */}
        <RecordWideRow label="Courses">
          {readOnly ? (
            <>
              {!plan && <p className="text-muted">No graduation plan has been saved for this student.</p>}
              {plan?.terms.length > 0 && <PlannedTerms terms={plan.terms} names={names} />}
              {exitChoice && <p className="text-ink">{exitChoice.courseCode} is covered by an approved exit exam.</p>}
            </>
          ) : toAssign.length === 0 ? (
            <p className="text-muted">No remaining courses to place.</p>
          ) : (
            <CoursesToPlace courses={toAssign} terms={terms} assign={assign} onPick={pickTerm} busy={Boolean(busy)} />
          )}
        </RecordWideRow>

        {!readOnly && toAssign.length > 0 && (
          <RecordRow label="Credit hours">
            <div className="max-w-xl space-y-3">
              {Object.keys(used).length > 0 && <TermHours terms={terms.filter((t) => used[termKey(t)])} used={used} />}
              <p className={placed === toAssign.length ? 'font-semibold text-emerald-800' : 'text-ink'}>
                <span className="tabular-nums">{placed} of {toAssign.length}</span> courses placed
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

        {/* The Coordinator's response (Reqs 107, 113), last like on every request page. */}
        {readOnly && plan?.status === 'submitted' && (
          <RecordRow label="Decision"><p className="text-muted">Waiting for the Coordinator’s decision.</p></RecordRow>
        )}
        {readOnly && plan?.status === 'accepted' && (
          <RecordRow label="Decision">
            <DecisionRecord
              outcome="Accepted. The student can now see this plan."
              by={decidedBy}
              at={plan.decision?.decidedAt ? formatDate(plan.decision.decidedAt) : ''}
              note={plan.decision?.note}
            />
          </RecordRow>
        )}
      </RecordSheet>

      {/* Kept apart from Save and Submit (top right), like "Delete course" on the admin pages. */}
      {plan?.status === 'draft' && !locked && (
        <div className="flex justify-start border-t border-rule pt-4">
          <button type="button" className={deleteLinkClass} onClick={() => { setProblem(null); setDialog('delete'); }} disabled={Boolean(busy)}>
            Delete draft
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
