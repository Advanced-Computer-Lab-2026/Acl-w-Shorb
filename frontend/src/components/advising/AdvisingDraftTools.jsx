// The editor of a student's Schedule tab (editing mode): everything an Advisor or Coordinator does with the courses
// of an advising draft, as one record sheet like the request pages:
//   Credit hours   Req 73 in one line ("15 of 18 h · 3 h left"; extra hours and going over only when they apply)
//   (page rows)    leadingRows, e.g. the student's preferences
//   In the draft   every course in the draft: why it is there, hours, its assigned slots; Slots (Req 75-78),
//                  Remove for a non-mandatory course (Req 71), Request removal for a mandatory one (Req 64)
//   Add courses    mandatory courses not yet added, ticked and added together first (Req 63), in the server's
//                  priority order (lowest semester first); then the other eligible courses, one click each (Req 71)
// then the bachelor project (Req 60) when the student is eligible. The two tables are full width in the course
// catalogue's style. Shows why nothing can be changed (deadline passed, schedule not a draft, Advisor outside the
// advising system) before the user tries, instead of only after the server refuses.
import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import useAuth from '../../context/useAuth';
import { ROLES } from '../../constants/roles';
import useAdvisingDraft from '../../hooks/useAdvisingDraft';
import { advisingApi } from '../../api/advisingApi';
import { scheduleApi } from '../../api/scheduleApi';
import Button from '../ui/OxfordButton';
import { textLinkClass } from '../ui/oxford';
import BachelorProjectPanel from './BachelorProjectPanel';
import { RecordRow, RecordSheet, RecordWideRow } from '../requests/RequestReview';
import RemovalRequestDialog from './RemovalRequestDialog';
import ManageSlotsDialog from '../slots/ManageSlotsDialog';
import {
  canWorkInAdvising, creditBudget, formatCairoDate, hoursLabel, mandatoryKindLabel, mandatoryPriorityDetail,
  pairCandidates,
} from '../../utils/advising';
import { sectionLabel } from '../../utils/slotChanges';
import errorMessage, { toProblem } from '../../utils/errorMessage';
import '../ui/RecordTable.css';
import '../ui/DataCard.css';

const COMPONENTS = [['lecture', 'Lecture'], ['tutorial', 'Tutorial'], ['lab', 'Lab']];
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
          <span key={type} className={section ? 'text-ink' : 'font-semibold text-maroon'}>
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

// leadingRows: the page's own short rows for the sheet, after Credit hours (e.g. the student's preferences).
export default function AdvisingDraftTools({
  student, termId, scheduleId, scheduleItems = [], scheduleState, onScheduleChanged, leadingRows = null,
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
  const [slotsItem, setSlotsItem] = useState(null);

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
    : canRequestRemoval && <button type="button" className={rowLink} onClick={() => { setMessage({ success: '', error: '' }); setRemovalCourse(course); }}>Request removal<span className="sr-only"> of {course.code}</span></button>);

  const actionsGap = 'inline-flex flex-wrap justify-end gap-x-4';
  return (
    <div className="space-y-6">
      {(notice || message.success || message.error) && (
        <div className="space-y-1">
          {notice && <p className="text-muted">{notice}</p>}
          {message.success && <p role="status" className="font-semibold text-emerald-800">{message.success}</p>}
          {message.error && <p role="alert" className="font-semibold text-maroon">{message.error}</p>}
        </div>
      )}

      {/* One sheet like the request pages: short facts as labelled rows, the two course tables at full width
          (their first heading names them). */}
      <RecordSheet>
        {budget && <RecordRow label="Credit hours"><CreditLine budget={budget} /></RecordRow>}
        {leadingRows}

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
                  const optional = item.source === 'eligible' && !item.isMandatory;
                  // Req 61: why it is there (and for a mandatory course: Failed or Unattended, its semester and term).
                  const why = item.isMandatory
                    ? ['Mandatory', mandatoryCourse && mandatoryKindLabel(mandatoryCourse).toLowerCase(), mandatoryCourse && mandatoryPriorityDetail(mandatoryCourse)]
                    : [SOURCE_LABELS[item.source] || 'Course'];
                  return (
                    <tr key={item.id}>
                      <th scope="row" className="min-w-[14rem] !font-normal">
                        <span className="font-semibold text-ink">{item.courseCode}</span> <span className="text-ink">{item.courseName}</span>
                        <span className="block text-sm text-muted">{why.filter(Boolean).join(' · ')}</span>
                      </th>
                      <td className="!align-middle !text-center tabular-nums">{item.creditHours}</td>
                      <td className="!align-middle !text-center"><SlotSummary item={item} /></td>
                      <td className="data-end whitespace-nowrap !align-middle">
                        <span className={actionsGap}>
                          {isDraft && member && <button type="button" className={rowLink} onClick={() => setSlotsItem(item)}>Slots<span className="sr-only"> of {item.courseCode}</span></button>}
                          {optional && canEdit && (
                            <button type="button" className={`${rowLink} !text-maroon`} disabled={Boolean(busy)} onClick={() => run(item.id, () => advisingApi.removeEligibleCourse(student._id, scheduleId, item.id), 'The course could not be removed from the draft.')}>
                              {busy === item.id ? 'Removing…' : 'Remove'}<span className="sr-only"> {item.courseCode}</span>
                            </button>
                          )}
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

        {(toAdd.length > 0 || isDraft) && (
          <RecordWideRow label="Add courses">
            {mandatory.mustSelectBeforeOtherCourses.length > 0 && (
              <p className="text-ink">Add the mandatory {mandatory.mustSelectBeforeOtherCourses.join(', ')} before any other course, or request {mandatory.mustSelectBeforeOtherCourses.length === 1 ? 'its' : 'their'} removal. They are listed by priority: the lowest semester first.</p>
            )}
            <TableCard label="Courses that can be added">
              <table className="record-table min-w-[40rem]">
                <caption className="sr-only">Courses that can be added: mandatory courses first (lowest semester first), then the other eligible courses</caption>
                <thead>
                  <tr>
                    <th scope="col">Add courses</th>
                    <th scope="col" className="!text-center">Hours</th>
                    <th scope="col"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {toAdd.map((course) => {
                    const id = String(course.courseId);
                    const selectable = canEdit && course.selectable;
                    return (
                      <tr key={`m-${id}`}>
                        <th scope="row" className="min-w-[14rem] !font-normal">
                          <label className={`flex items-start gap-3 ${selectable ? 'cursor-pointer' : ''}`}>
                            <input
                              type="checkbox"
                              checked={selected.includes(id) && course.selectable}
                              onChange={() => setSelected((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]))}
                              disabled={!selectable || Boolean(busy)}
                              className="mt-1 h-4 w-4 shrink-0 accent-indigo-600 disabled:opacity-40"
                            />
                            <span>
                              <span className="font-semibold text-ink">{course.code}</span> <span className="text-ink">{course.name}</span>
                              <span className="block text-sm text-muted">
                                {['Mandatory', mandatoryKindLabel(course).toLowerCase(), mandatoryPriorityDetail(course), course.notSelectableReason].filter(Boolean).join(' · ')}
                              </span>
                            </span>
                          </label>
                        </th>
                        <td className="!align-middle !text-center tabular-nums">{course.creditHours}</td>
                        <td className="data-end whitespace-nowrap !align-middle">{removalLink(course)}</td>
                      </tr>
                    );
                  })}
                  {isDraft && member && eligible.courses.map((course) => (
                    <tr key={`e-${course.id}`}>
                      <th scope="row" className="min-w-[14rem] !font-normal">
                        <span className="font-semibold text-ink">{course.code}</span> <span className="text-ink">{course.name}</span>
                        <span className="block text-sm text-muted">
                          <span className="capitalize">{course.courseType}</span> · Semester {course.recommendedSemester}
                          {course.prerequisites.length > 0 && ` · needs ${course.prerequisites.map((prerequisite) => prerequisite.code).join(', ')}`}
                        </span>
                      </th>
                      <td className="!align-middle !text-center tabular-nums">{course.creditHours}</td>
                      <td className="data-end whitespace-nowrap !align-middle">
                        <button type="button" className={rowLink} disabled={!canEdit || Boolean(busy)} onClick={() => run(course.id, () => advisingApi.addEligibleCourse(student._id, scheduleId, course.id), 'The course could not be added to the draft.')}>
                          {busy === course.id ? 'Adding…' : 'Add'}<span className="sr-only"> {course.code}</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                  {isDraft && member && eligible.loading && <tr><td colSpan={3} className="text-muted">Checking which other courses are eligible…</td></tr>}
                  {isDraft && member && eligible.error && <tr><td colSpan={3} className="font-semibold text-maroon">{eligible.error}</td></tr>}
                  {!toAdd.length && !member && (
                    <tr><td colSpan={3} className="text-muted">The other eligible courses are listed only for users in the advising system.</td></tr>
                  )}
                  {!toAdd.length && isDraft && member && !eligible.loading && !eligible.error && !eligible.courses.length && (
                    <tr><td colSpan={3} className="text-muted">No other course is eligible this term.</td></tr>
                  )}
                </tbody>
              </table>
            </TableCard>
            {canEdit && toAdd.some((course) => course.selectable) && (
              <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
                <p className="text-sm text-muted" aria-live="polite">{chosen.length ? `${chosen.length} mandatory selected · ${hoursLabel(chosenHours)}` : 'Tick the mandatory courses to add.'}</p>
                <Button icon={Plus} disabled={!chosen.length} loading={busy === 'mandatory'} loadingText="Adding…" onClick={() => run('mandatory', () => advisingApi.addMandatoryCourses(student._id, chosen.map((course) => course.courseId), termId), 'The mandatory courses could not be added.')}>
                  {chosen.length > 1 ? `Add ${chosen.length} mandatory courses` : 'Add mandatory course'}
                </Button>
              </div>
            )}
          </RecordWideRow>
        )}
      </RecordSheet>

      <BachelorProjectPanel studentId={student._id} termId={termId} profile={profile} mandatory={mandatory} canEdit={canEdit} onAdded={changed} />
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
      {slotsItem && (
        <ManageSlotsDialog key={slotsItem.id} scheduleId={scheduleId} item={slotsItem} onClose={() => setSlotsItem(null)} onChanged={() => changed('')} />
      )}
    </div>
  );
}
