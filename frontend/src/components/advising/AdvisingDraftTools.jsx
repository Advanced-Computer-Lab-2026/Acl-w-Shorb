// The schedule builder of a student's Schedule tab (editing mode), in four steps with a step bar (Back / Next, any
// step can be opened; editing starts on Mandatory courses; the step is in the URL):
//   1 Mandatory courses  failed and unattended courses, lowest semester first; ticked and added together (Req 61, 63),
//                        Request removal after adding one (Req 64)
//   2 Courses            the courses already added (Remove, Req 72), then eligible courses (Add, Req 70-71)
//   3 Slots              every course with its slots; opening one shows its lecture / tutorial / lab slot tables inline
//                        (components/slots/CourseSlots.jsx, Req 75-78), one course at a time
//   4 Review             the draft's courses and slots, then the page's review part (validation, Mark ready; Req 79-80)
// Credit hours (Req 73) heads every step; the student's preferences (Req 58, leadingRows) show in steps 2 and 3, and
// the page's timetable under steps 3 and 4. The bachelor project (Req 60) has its own tab. Shows why nothing can be
// changed (deadline passed, schedule not a draft, Advisor outside the advising system) before the user tries.
import { useEffect, useState } from 'react';
import { CalendarRange, Check, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import useAuth from '../../context/useAuth';
import { ROLES } from '../../constants/roles';
import useAdvisingDraft from '../../hooks/useAdvisingDraft';
import { advisingApi } from '../../api/advisingApi';
import { scheduleApi } from '../../api/scheduleApi';
import Button from '../ui/OxfordButton';
import { textLinkClass } from '../ui/oxford';
import { RecordRow, RecordSheet, RecordWideRow } from '../requests/RequestReview';
import RemovalRequestDialog from './RemovalRequestDialog';
import AutoScheduleDialog from './AutoScheduleDialog';
import CourseSlots from '../slots/CourseSlots';
import {
  canWorkInAdvising, creditBudget, formatCairoDate, hoursLabel, mandatoryKindLabel, mandatoryPriorityDetail,
  pairCandidates,
} from '../../utils/advising';
import { sectionLabel } from '../../utils/slotChanges';
import errorMessage, { toProblem } from '../../utils/errorMessage';
import '../ui/RecordTable.css';
import '../ui/DataCard.css';
import './AdvisingDraftTools.css';

const COMPONENTS = [['lecture', 'Lecture'], ['tutorial', 'Tutorial'], ['lab', 'Lab']];
const STEPS = [
  { n: 1, label: 'Mandatory courses' }, { n: 2, label: 'Courses' }, { n: 3, label: 'Slots' }, { n: 4, label: 'Review' },
];

// The four steps like the Coordinator's Requests tabs (pages/coordinator/CoordinatorRequestsPage.jsx): sharing the
// full width equally, navy labels, a sliding underline; each with its number, or a check once it is done.
function StepBar({ current, done, onStep }) {
  const activeIndex = STEPS.findIndex((step) => step.n === current);
  return (
    <div className="overflow-x-auto">
      <nav aria-label="Schedule steps" className="relative grid min-w-[36rem] auto-cols-fr grid-flow-col border-b border-rule">
        {STEPS.map((step) => {
          const active = step.n === current;
          return (
            <button
              key={step.n}
              type="button"
              aria-current={active ? 'step' : undefined}
              onClick={() => onStep(step.n)}
              className={`flex items-center justify-center gap-2 px-2 pb-3 pt-2 text-[15px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600 ${
                active ? 'text-indigo-700' : 'text-muted hover:text-ink'
              }`}
            >
              <span className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-bold leading-5 ${done[step.n] ? 'bg-indigo-600 text-white' : active ? 'bg-indigo-600 text-white' : 'bg-rule text-muted'}`}>
                {done[step.n] ? <Check aria-hidden="true" className="h-3 w-3" /> : step.n}
              </span>
              {step.label}
              {done[step.n] && <span className="sr-only">(done)</span>}
            </button>
          );
        })}
        <span
          aria-hidden="true"
          className="absolute bottom-0 left-0 h-0.5 bg-indigo-600 motion-safe:transition-transform motion-safe:duration-300"
          style={{ width: `${100 / STEPS.length}%`, transform: `translateX(${activeIndex * 100}%)` }}
        />
      </nav>
    </div>
  );
}

// Why a course is in the draft (not its catalogue type): an added course is a regular course the student is eligible for.
const SOURCE_LABELS = { mandatory: 'Mandatory', eligible: 'Regular', extra_hours: 'Extra hours', bachelor_project: 'Bachelor project', template: 'Group plan' };

const rowLink = 'text-sm font-semibold text-indigo-600 underline decoration-1 underline-offset-4 hover:decoration-2 disabled:cursor-not-allowed disabled:opacity-50 disabled:no-underline';

// "Lec 2 · Tut 4 · Lab —": the components the course needs, plus any that is assigned anyway.
function SlotSummary({ item }) {
  const parts = COMPONENTS.filter(([type]) => item.requiredComponents?.includes(type) || item.sections?.[type]);
  if (!parts.length) return <span className="text-muted">—</span>;
  return (
    <span className="flex flex-wrap justify-center gap-x-2">
      {parts.map(([type, label], index) => {
        const section = item.sections?.[type];
        return (
          <span key={type} className={section ? 'text-ink' : 'text-muted'}>
            {index > 0 && <span aria-hidden="true" className="mr-2 font-normal text-muted">·</span>}
            {section ? sectionLabel(section) : `${label} not assigned`}
          </span>
        );
      })}
    </span>
  );
}

// A full-width table in the course catalogue's style, in its own labelled, keyboard-scrollable region (UI.md).
function TableCard({ label, children }) {
  return (
    <div className="data-card record-table-surface relative overflow-x-auto !p-0" role="region" aria-label={label} tabIndex={0}>{children}</div>
  );
}

// Keep the closing content mounted until the shared 220ms slide finishes; unopened courses
// still load their slot options only when expanded.
function SlotDetails({ open, id, children }) {
  const [retained, setRetained] = useState(open);
  if (open && !retained) setRetained(true);

  useEffect(() => {
    if (open) return undefined;
    const delay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 220;
    const timer = setTimeout(() => setRetained(false), delay);
    return () => clearTimeout(timer);
  }, [open]);

  return (
    <div id={id} className="advising-slot-expansion" data-expanded={open} inert={!open}>
      <div className="advising-slot-expansion-inner">
        {(open || retained) && <div className="px-2 pb-5 pt-1">{children}</div>}
      </div>
    </div>
  );
}

// Req 73 in one line: "15 of 18 h · 3 h left", with extra hours and going over only when they apply (in maroon).
function CreditLine({ budget }) {
  const parts = [
    <span key="used" className="font-semibold tabular-nums text-ink">{budget.used} of {budget.allowed} h</span>,
    budget.over > 0
      ? <span key="left" className="font-semibold text-maroon">{hoursLabel(budget.over)} over the allowance</span>
      : <span key="left" className="tabular-nums">{budget.remaining} h left</span>,
    budget.preview > 0 && <span key="preview" className="text-muted">includes {budget.preview} h ticked to add</span>,
    budget.extraNeeded > 0 && (
      <span key="extra" className={budget.uncovered > 0 ? 'font-semibold text-maroon' : ''}>
        {budget.extraNeeded} h extra{budget.uncovered > 0 ? `, ${budget.uncovered} h still need approval` : ', approved'}
      </span>
    ),
  ].filter(Boolean);
  return (
    <div aria-live="polite" className="space-y-1">
      <p className="flex flex-wrap gap-x-3 text-ink">
        {parts.map((part, index) => <span key={index}>{index > 0 && <span aria-hidden="true" className="mr-3 text-muted">·</span>}{part}</span>)}
      </p>
      {budget.approvedExtra > 0 && <p className="text-sm text-muted">{budget.baseAllowance} h base + {budget.approvedExtra} h approved extra</p>}
    </div>
  );
}

function useEligibleCourses(studentId, scheduleId, items, enabled) {
  const [result, setResult] = useState({ key: null, courses: [], error: '' });
  const key = `${scheduleId}:${items.map((item) => item.id).join(',')}`;
  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    scheduleApi.getEligibleAdvisingCourses(studentId, scheduleId, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setResult({ key, courses: data.courses || [], error: '' }); })
      .catch((error) => { if (!controller.signal.aborted) setResult({ key, courses: [], error: errorMessage(error, 'Eligible courses could not be loaded.') }); });
    return () => controller.abort();
  }, [studentId, scheduleId, key, enabled]);
  return { loading: enabled && result.key !== key, courses: result.courses, error: result.error };
}

// leadingRows: the page's preferences row; step / onStep: the step in the URL; timetable, review (issues) and
// finishAction (Mark ready, at the bottom of step 4): the page's parts for steps 3-4; onCreateDraft: opens an empty draft (step 2 needs one to list the eligible courses).
export default function AdvisingDraftTools({
  student, termId, scheduleId, scheduleItems = [], scheduleState, onScheduleChanged, leadingRows = null,
  step = null, onStep, timetable = null, review = null, finishAction = null, onCreateDraft,
}) {
  const { user } = useAuth();
  const draft = useAdvisingDraft(student._id, termId);
  const items = scheduleItems.filter((item) => item.state !== 'revoked');
  const isDraft = scheduleState === 'draft' && Boolean(scheduleId);
  // Req 70: the server lists eligible courses only for users who can build the draft (removed Advisors get 403).
  const member = canWorkInAdvising(user);
  const eligible = useEligibleCourses(student._id, scheduleId, items, isDraft && member);
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState({ success: '', error: '' });
  const [removalCourse, setRemovalCourse] = useState(null);
  const [autoScheduleMode, setAutoScheduleMode] = useState(null);
  const [openItem, setOpenItem] = useState(null); // the course whose slots are open in step 3
  const [advanceFrom, setAdvanceFrom] = useState(null); // a course just given a slot: open the next one once it is complete

  if (draft.loading && !draft.mandatory) return <p role="status" className="data-card text-muted sm:p-6">Loading the student&apos;s courses…</p>;
  if (draft.error && !draft.mandatory) {
    return (
      <p role="alert" className="data-card flex flex-wrap items-center gap-x-4 font-semibold text-maroon sm:p-6">
        {draft.error}<button type="button" onClick={draft.retry} className={textLinkClass}>Try again</button>
      </p>
    );
  }

  const { profile, mandatory } = draft;
  const isAdvisor = user.role === ROLES.ADVISOR;
  const open = mandatory.term.advisingOpen;
  // Req 62-64: the server refuses every draft change and removal request for a student who is not enrolled.
  const enrolled = profile.student.enrollmentStatus !== 'inactive';
  const editableState = !scheduleState || scheduleState === 'draft';
  // Req 62-64: changes need an open advising period and an Advisor in the advising system (or a Coordinator).
  const canEdit = member && open && enrolled && editableState && mandatory.allowance.defined;
  // Req 64: Advisors only, and never on a processed schedule.
  const canRequestRemoval = isAdvisor && member && open && enrolled && scheduleState !== 'processed';

  let notice = '';
  if (!enrolled) notice = `${student.fullName} is not actively enrolled, so no schedule can be built and no removal can be requested.`;
  else if (!open) notice = `The advising deadline for ${mandatory.term.name} passed on ${formatCairoDate(profile.term.advisingDeadline)}, so the courses can no longer be changed.`;
  else if (!member) notice = 'You are not in the advising system, so you can view this draft but not change it.';
  else if (scheduleState === 'ready_for_review') notice = `The schedule is ready for student review, so courses cannot be added.${isAdvisor ? ' You can still request a mandatory-course removal.' : ''}`;
  else if (!mandatory.allowance.defined) notice = 'No credit-hour allowance is defined for this student\'s semester. Ask an administrator to add it to the settings.';

  const changed = (text) => {
    // Keep the step the user is on: the first change can open the draft, which reloads the page around this builder.
    if (!step) onStep?.(current);
    setMessage({ success: text, error: '' });
    setSelected([]);
    draft.reload();
    onScheduleChanged?.();
  };
  const run = async (key, action, fallback) => {
    setBusy(key);
    setMessage({ success: '', error: '' });
    try {
      const response = await action();
      changed(response.message);
    } catch (error) {
      setMessage({ success: '', error: toProblem(error, fallback).message });
    } finally {
      setBusy('');
    }
  };

  const mandatoryByCode = new Map(mandatory.courses.map((course) => [course.code, course]));
  const toAdd = mandatory.courses.filter((course) => !course.inDraft);
  const chosen = toAdd.filter((course) => selected.includes(String(course.courseId)) && course.selectable);
  const chosenHours = chosen.reduce((sum, course) => sum + (course.creditHours || 0), 0);
  const budget = creditBudget(mandatory.credit, chosenHours);
  const removalLink = (course) => (course.pendingRemoval
    ? <span className="text-sm text-muted">Removal pending</span>
    : canRequestRemoval && course.inDraft && <button type="button" className={rowLink} onClick={() => { setMessage({ success: '', error: '' }); setRemovalCourse(course); }}>Request removal<span className="sr-only"> of {course.code}</span></button>);

  const actionsGap = 'inline-flex flex-wrap justify-end gap-x-4';
  const slotsComplete = (item) => (item.requiredComponents || []).every((type) => item.sections?.[type]);
  const optionalItems = items.filter((item) => !item.isMandatory);
  // The eligible list refreshes after the schedule. Hide saved courses immediately so their old
  // catalogue labels cannot linger beside their new Regular rows while that request finishes.
  const addedCodes = new Set(items.map((item) => item.courseCode));
  const availableCourses = eligible.courses.filter((course) => !addedCodes.has(course.code));
  const withSlots = items.filter(slotsComplete).length;
  // A step is done when there is nothing left to do in it.
  const done = {
    1: mandatory.mustSelectBeforeOtherCourses.length === 0,
    // Other courses are optional: done once one is added or the slots have been started.
    2: items.length > 0 && (optionalItems.length > 0 || withSlots > 0),
    3: items.length > 0 && withSlots === items.length,
    4: false,
  };
  // Once the course just worked on has all its slots (after the reload), open the next one that still needs some.
  const advancing = advanceFrom && items.find((item) => item.id === advanceFrom);
  if (advancing && slotsComplete(advancing)) {
    setAdvanceFrom(null);
    setOpenItem(items.find((item) => !slotsComplete(item))?.id ?? advancing.id);
  }
  // Editing always opens on Mandatory courses (they come first, Req 63); any step can then be opened.
  const current = STEPS.some((s) => s.n === step) ? step : 1;
  const go = (n) => { setMessage({ success: '', error: '' }); setSelected([]); setOpenItem(null); onStep?.(n); };
  const why = (item) => {
    const mandatoryCourse = mandatoryByCode.get(item.courseCode);
    return item.isMandatory
      ? ['Mandatory', mandatoryCourse && mandatoryKindLabel(mandatoryCourse).toLowerCase(), mandatoryCourse && mandatoryPriorityDetail(mandatoryCourse)]
      : [SOURCE_LABELS[item.source] || 'Course'];
  };
  const courseCell = (code, name, detail) => (
    <th scope="row" className="min-w-[14rem] !font-normal">
      <span className="font-semibold text-ink">{code}</span> <span className="text-ink">{name}</span>
      {detail && <span className="block text-sm text-muted">{detail}</span>}
    </th>
  );
  const removeButton = (item) => (
    <button type="button" className={`${rowLink} !font-normal !text-muted hover:!text-ink`} disabled={Boolean(busy)} onClick={() => run(item.id, () => advisingApi.removeEligibleCourse(student._id, scheduleId, item.id), 'The course could not be removed from the draft.')}>
      {busy === item.id ? 'Removing…' : 'Remove'}<span className="sr-only"> {item.courseCode}</span>
    </button>
  );

  return (
    <div className="space-y-6">
      <StepBar current={current} done={done} onStep={go} />

      {(notice || message.success || message.error) && (
        <div className="space-y-1">
          {notice && <p className="text-muted">{notice}</p>}
          {message.success && <p role="status" className="font-semibold text-emerald-800">{message.success}</p>}
          {message.error && <p role="alert" className="font-semibold text-maroon">{message.error}</p>}
        </div>
      )}

      <RecordSheet>
        {budget && (
          <RecordRow label="Credit hours">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <CreditLine budget={budget} />
              {canEdit && current <= 2 && (
                <Button size="sm" variant="secondary" icon={CalendarRange} disabled={Boolean(busy)} onClick={() => setAutoScheduleMode('auto_fill')}>
                  Auto-build draft
                </Button>
              )}
            </div>
          </RecordRow>
        )}
        {/* The student's preferences matter while choosing courses and slots. */}
        {(current === 2 || current === 3) && leadingRows}

        {current === 1 && (
          <RecordWideRow label="Mandatory courses">
            {!mandatory.courses.length ? <p className="text-muted">No failed or unattended course, so nothing is mandatory.</p> : (
              <>
                <TableCard label="Mandatory courses">
                  <table className="record-table min-w-[40rem]">
                    <caption className="sr-only">Failed and unattended courses, lowest semester first</caption>
                    <thead>
                      <tr>
                        <th scope="col">Mandatory courses</th>
                        <th scope="col" className="!text-center">Hours</th>
                        <th scope="col"><span className="sr-only">Actions</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {mandatory.courses.map((course) => {
                        const id = String(course.courseId);
                        const selectable = canEdit && course.selectable && !course.inDraft;
                        const detail = [mandatoryKindLabel(course), mandatoryPriorityDetail(course), course.inDraft ? 'in the draft' : course.notSelectableReason?.replace(/\.$/, '')].filter(Boolean).join(' · ');
                        return (
                          <tr key={id}>
                            <th scope="row" className="min-w-[14rem] !font-normal">
                              <label className={`flex items-start gap-3 ${selectable ? 'cursor-pointer' : ''}`}>
                                <input
                                  type="checkbox"
                                  checked={course.inDraft || (selected.includes(id) && course.selectable)}
                                  onChange={() => setSelected((list) => (list.includes(id) ? list.filter((value) => value !== id) : [...list, id]))}
                                  disabled={!selectable || Boolean(busy)}
                                  className="mt-1 h-4 w-4 shrink-0 accent-indigo-600 disabled:opacity-40"
                                />
                                <span>
                                  <span className="font-semibold text-ink">{course.code}</span> <span className="text-ink">{course.name}</span>
                                  <span className="block text-sm text-muted">{detail}</span>
                                </span>
                              </label>
                            </th>
                            <td className="!align-middle !text-center tabular-nums">{course.creditHours}</td>
                            <td className="data-end whitespace-nowrap !align-middle">{removalLink(course)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </TableCard>
                {canEdit && toAdd.some((course) => course.selectable) && (
                  <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
                    <p className="text-sm text-muted" aria-live="polite">{chosen.length > 0 && `${chosen.length} selected · ${hoursLabel(chosenHours)}`}</p>
                    <Button icon={Plus} disabled={!chosen.length} loading={busy === 'mandatory'} loadingText="Adding…" onClick={() => run('mandatory', () => advisingApi.addMandatoryCourses(student._id, chosen.map((course) => course.courseId), termId), 'The mandatory courses could not be added.')}>
                      {chosen.length > 1 ? `Add ${chosen.length} courses` : 'Add course'}
                    </Button>
                  </div>
                )}
              </>
            )}
          </RecordWideRow>
        )}

        {current === 2 && (
          <RecordWideRow label="Courses">
            {!done[1] && (
              <p className="text-ink">
                Add the mandatory {mandatory.mustSelectBeforeOtherCourses.join(', ')} first.{' '}
                <button type="button" className={rowLink} onClick={() => go(1)}>Mandatory courses</button>
              </p>
            )}
            {!isDraft ? (
              <div className="flex flex-wrap items-center justify-between gap-4">
                <p className="text-muted">There is no draft yet. Open one to add courses.</p>
                {canEdit && onCreateDraft && <Button onClick={onCreateDraft}>Open the draft</Button>}
              </div>
            ) : (
              <TableCard label="Courses">
                <table className="record-table min-w-[40rem]">
                  <caption className="sr-only">Courses added to the draft, then the other courses the student is eligible for</caption>
                  <thead>
                    <tr>
                      <th scope="col">Courses</th>
                      <th scope="col" className="!text-center">Hours</th>
                      <th scope="col"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {optionalItems.map((item) => (
                      <tr key={item.id} className="bg-indigo-50/50">
                        {courseCell(item.courseCode, item.courseName, `${why(item).filter(Boolean).join(' · ')} · in the draft`)}
                        <td className="!align-middle !text-center tabular-nums">{item.creditHours}</td>
                        <td className="data-end whitespace-nowrap !align-middle">{item.source === 'eligible' && canEdit && removeButton(item)}</td>
                      </tr>
                    ))}
                    {member && availableCourses.map((course) => (
                      <tr key={`e-${course.id}`}>
                        {courseCell(course.code, course.name, [
                          <span key="t" className="capitalize">{course.courseType}</span>, ` · Semester ${course.recommendedSemester}`,
                          course.prerequisites.length > 0 && ` · after ${course.prerequisites.map((prerequisite) => prerequisite.code).join(', ')}`,
                        ])}
                        <td className="!align-middle !text-center tabular-nums">{course.creditHours}</td>
                        <td className="data-end whitespace-nowrap !align-middle">
                          <button type="button" className={rowLink} disabled={!canEdit || Boolean(busy)} onClick={() => run(course.id, () => advisingApi.addEligibleCourse(student._id, scheduleId, course.id), 'The course could not be added to the draft.')}>
                            {busy === course.id ? 'Adding…' : 'Add'}<span className="sr-only"> {course.code}</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                    {member && eligible.loading && <tr><td colSpan={3} className="text-muted">Checking eligible courses…</td></tr>}
                    {member && eligible.error && <tr><td colSpan={3} className="font-semibold text-maroon">{eligible.error}</td></tr>}
                    {!member && <tr><td colSpan={3} className="text-muted">Eligible courses are listed only for users in the advising system.</td></tr>}
                    {member && !eligible.loading && !eligible.error && !availableCourses.length && !optionalItems.length && (
                      <tr><td colSpan={3} className="text-muted">No eligible courses this term.</td></tr>
                    )}
                  </tbody>
                </table>
              </TableCard>
            )}
          </RecordWideRow>
        )}

        {current === 3 && (
          <RecordWideRow label="Slots">
            {!items.length ? (
              <div className="flex flex-wrap items-center justify-between gap-4">
                <p className="text-muted">Add courses first; their slots are chosen here.</p>
                {canEdit && (
                  <Button size="sm" variant="secondary" icon={CalendarRange} disabled={Boolean(busy)} onClick={() => setAutoScheduleMode('auto_fill')}>
                    Auto-build draft
                  </Button>
                )}
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-ink" aria-live="polite"><span className="font-semibold tabular-nums">{withSlots} of {items.length}</span> courses have all their slots</p>
                  {canEdit && (
                    <Button size="sm" variant="secondary" icon={CalendarRange} disabled={Boolean(busy)} onClick={() => setAutoScheduleMode('draft')}>
                      Auto-generate timetable
                    </Button>
                  )}
                </div>
                <ul className="divide-y divide-rule border-y border-rule">
                  {items.map((item) => {
                    const isOpen = openItem === item.id;
                    const complete = slotsComplete(item);
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          aria-controls={`course-slots-${item.id}`}
                          onClick={() => setOpenItem(isOpen ? null : item.id)}
                          className="flex w-full items-center gap-3 px-2 py-3 text-left hover:bg-indigo-50 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600"
                        >
                          <ChevronRight aria-hidden="true" className={`h-4 w-4 shrink-0 text-muted motion-safe:transition-transform motion-safe:duration-[220ms] ${isOpen ? 'rotate-90' : ''}`} />
                          <span className="min-w-0 flex-1">
                            <span className="font-semibold text-ink">{item.courseCode}</span> <span className="text-ink">{item.courseName}</span>
                          </span>
                          <SlotSummary item={item} />
                          {complete
                            ? <Check aria-label="All slots assigned" className="h-4 w-4 shrink-0 text-indigo-600" />
                            : <span className="w-4 shrink-0" aria-hidden="true" />}
                        </button>
                        <SlotDetails open={isOpen} id={`course-slots-${item.id}`}>
                            {isDraft && member
                              ? <CourseSlots key={item.id} scheduleId={scheduleId} item={item} onChanged={() => { setAdvanceFrom(item.id); changed(''); }} />
                              : <p className="text-muted">Slots can be chosen only in an open draft.</p>}
                        </SlotDetails>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </RecordWideRow>
        )}

        {current === 4 && (
          <RecordWideRow label="In the draft">
            <TableCard label="Courses in the draft">
              <table className="record-table min-w-[40rem]">
                <caption className="sr-only">Courses in the draft with their slots</caption>
                <thead>
                  <tr>
                    <th scope="col">In the draft</th>
                    <th scope="col" className="!text-center">Hours</th>
                    <th scope="col" className="!text-center">Slots</th>
                    <th scope="col"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {!items.length ? (
                    <tr><td colSpan={4} className="text-muted">No courses in the draft yet.</td></tr>
                  ) : items.map((item) => {
                    const mandatoryCourse = mandatoryByCode.get(item.courseCode);
                    return (
                      <tr key={item.id}>
                        {courseCell(item.courseCode, item.courseName, why(item).filter(Boolean).join(' · '))}
                        <td className="!align-middle !text-center tabular-nums">{item.creditHours}</td>
                        <td className="!align-middle !text-center"><SlotSummary item={item} /></td>
                        <td className="data-end whitespace-nowrap !align-middle">
                          <span className={actionsGap}>
                            {item.source === 'eligible' && !item.isMandatory && canEdit && removeButton(item)}
                            {mandatoryCourse && removalLink(mandatoryCourse)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableCard>
          </RecordWideRow>
        )}
      </RecordSheet>

      {current === 4 && review}
      {current >= 3 && timetable}

      <div className="flex flex-wrap items-center justify-between gap-3">
        {current > 1 ? <Button variant="secondary" icon={ChevronLeft} onClick={() => go(current - 1)}>Back</Button> : <span />}
        {current < 4 ? <Button onClick={() => go(current + 1)}>Next: {STEPS[current].label}</Button> : finishAction}
      </div>

      {autoScheduleMode && (
        <AutoScheduleDialog
          key={`${student._id}-${autoScheduleMode}`}
          open
          student={student}
          termId={termId}
          scheduleId={scheduleId}
          hasDraftCourses={items.length > 0}
          initialMode={autoScheduleMode}
          onClose={() => setAutoScheduleMode(null)}
          onApplied={(response) => {
            setAutoScheduleMode(null);
            changed(response.message);
            onStep?.(response.unassignedCount > 0 ? 3 : 4);
          }}
        />
      )}

      {removalCourse && (
        <RemovalRequestDialog
          course={removalCourse}
          student={student}
          termId={termId}
          termName={mandatory.term.name}
          pairOptions={pairCandidates(mandatory.courses, mandatory.schedule?.items, removalCourse.courseId)}
          onClose={() => setRemovalCourse(null)}
          onSent={(text) => { setRemovalCourse(null); changed(text); }}
        />
      )}
    </div>
  );
}
