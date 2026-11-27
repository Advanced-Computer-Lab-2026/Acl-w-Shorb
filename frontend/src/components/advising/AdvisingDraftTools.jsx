// The "Courses" view of a student's Schedule tab: everything an Advisor or Coordinator does with the courses of an
// advising draft, in two tables instead of separate panels.
//   In the draft   every course in the draft: why it is there, hours, its assigned slots; Manage slots (Req 75-78),
//                  Remove for a non-mandatory course (Req 71), Request removal for a mandatory one (Req 64)
//   Add courses    mandatory courses not yet added, ticked and added together first (Req 63), in the server's
//                  priority order (lowest semester first, failed and unattended mixed); then the other
//                  eligible courses, one click each (Req 71); the bachelor project below them (Req 60)
// Laid out like the admin record pages: each part is a white sheet with a serif heading and a count line, the credit
// figures (Req 73) sit in a tinted summary panel with a navy top rule, and the tables use the shared record-table styles.
// Shows why nothing can be changed (deadline passed, schedule not a draft, Advisor outside the advising system)
// before the user tries, instead of only after the server refuses.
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
    <span className="flex flex-wrap gap-x-2">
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

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// One white sheet of the Courses view (like the admin list and record cards): serif heading, a count line, the content.
function CourseSheet({ id, title, count, children }) {
  return (
    <section aria-labelledby={id} className="data-card record-table-surface space-y-4 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h3 id={id} className="font-serif text-2xl font-semibold leading-tight text-ink">{title}</h3>
        {count && <p aria-live="polite" className="text-sm text-muted">{count}</p>}
      </div>
      {children}
    </section>
  );
}

// A wide table in its own labelled, keyboard-scrollable region (UI.md).
function TableRegion({ label, children }) {
  return (
    <div className="relative overflow-x-auto" role="region" aria-label={label} tabIndex={0}>{children}</div>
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

export default function AdvisingDraftTools({
  student, termId, scheduleId, scheduleItems = [], scheduleState, onScheduleChanged,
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

  const addCount = toAdd.length + (isDraft && member ? eligible.courses.length : 0);
  const figures = budget && [
    { label: 'Selected', value: `${budget.used} h`, note: budget.preview > 0 ? `Includes ${budget.preview} h ticked to add` : `${budget.mandatory} h mandatory` },
    { label: 'Allowed', value: `${budget.allowed} h`, note: `${budget.baseAllowance} h base${budget.approvedExtra > 0 ? ` + ${budget.approvedExtra} h approved extra` : ''}` },
    { label: 'Extra hours', value: `${budget.extraNeeded} h`, note: budget.uncovered > 0 ? `${budget.uncovered} h still need approval` : budget.extraNeeded > 0 ? 'Covered by approval' : 'None needed', alert: budget.uncovered > 0 },
    { label: 'Remaining', value: budget.remaining < 0 ? `−${Math.abs(budget.remaining)} h` : `${budget.remaining} h`, note: budget.over ? `${hoursLabel(budget.over)} over the allowance` : 'Left to add', alert: budget.over > 0 },
  ];

  return (
    <div className="space-y-6">
      {(notice || message.success || message.error) && (
        <div className="space-y-1">
          {notice && <p className="text-muted">{notice}</p>}
          {message.success && <p role="status" className="font-semibold text-emerald-800">{message.success}</p>}
          {message.error && <p role="alert" className="font-semibold text-maroon">{message.error}</p>}
        </div>
      )}

      <CourseSheet id="draft-courses-title" title="In the draft" count={plural(items.length, 'course')}>
        {/* Req 73: selected, allowed, extra and remaining credit hours, live while the draft is built
            (ticked mandatory courses are counted before they are added). A tinted summary panel with a navy top rule. */}
        {figures && (
          <dl aria-label="Credit hours" aria-live="polite" className="grid grid-cols-2 border border-t-2 border-[#d6dde8] border-t-indigo-600 bg-[#f2f6fb] sm:grid-cols-4 sm:divide-x sm:divide-[#d6dde8]">
            {figures.map((figure) => (
              <div key={figure.label} className="min-w-0 px-4 py-3 sm:px-5 sm:py-4">
                <dt className="text-sm text-muted">{figure.label}</dt>
                <dd className={`font-serif text-2xl font-semibold tabular-nums ${figure.alert ? 'text-maroon' : 'text-indigo-600'}`}>{figure.value}</dd>
                <dd className={`text-sm ${figure.alert ? 'font-semibold text-maroon' : 'text-muted'}`}>{figure.note}</dd>
              </div>
            ))}
          </dl>
        )}
        <TableRegion label="Courses in the draft">
          <table className="record-table min-w-[44rem]">
            <caption className="sr-only">Courses in the draft with their slots</caption>
            <thead>
              <tr>
                <th scope="col">Course</th>
                <th scope="col">Type</th>
                <th scope="col" className="data-end">Hours</th>
                <th scope="col">Slots</th>
                <th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {!items.length ? (
                <tr><td colSpan={5} className="text-muted">No courses in the draft yet.</td></tr>
              ) : items.map((item) => {
                const mandatoryCourse = mandatoryByCode.get(item.courseCode);
                const optional = item.source === 'eligible' && !item.isMandatory;
                return (
                  <tr key={item.id}>
                    <td className="min-w-[14rem]">
                      <span className="font-semibold text-ink">{item.courseCode}</span> <span className="text-ink">{item.courseName}</span>
                    </td>
                    <td className="text-muted">
                      <span className="block whitespace-nowrap">{item.isMandatory ? 'Mandatory' : SOURCE_LABELS[item.source] || 'Course'}</span>
                      {/* Req 61: why it is mandatory (Failed or Unattended, its semester and term), also once it is in the draft. */}
                      {item.isMandatory && mandatoryCourse && <span className="block text-sm">{[mandatoryKindLabel(mandatoryCourse), mandatoryPriorityDetail(mandatoryCourse)].filter(Boolean).join(' · ')}</span>}
                    </td>
                    <td className="data-end tabular-nums text-ink">{item.creditHours} h</td>
                    <td><SlotSummary item={item} /></td>
                    <td className="data-end whitespace-nowrap">
                      <span className="inline-flex flex-wrap justify-end gap-x-4">
                        {isDraft && member && <button type="button" className={rowLink} onClick={() => setSlotsItem(item)}>Manage slots<span className="sr-only"> for {item.courseCode}</span></button>}
                        {optional && canEdit && (
                          <button type="button" className={`${rowLink} text-maroon`} disabled={Boolean(busy)} onClick={() => run(item.id, () => advisingApi.removeEligibleCourse(student._id, scheduleId, item.id), 'The course could not be removed from the draft.')}>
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
        </TableRegion>
      </CourseSheet>

      {(toAdd.length > 0 || isDraft) && (
        <CourseSheet id="add-courses-title" title="Add courses" count={!(isDraft && member && eligible.loading) && plural(addCount, 'course')}>
          {mandatory.mustSelectBeforeOtherCourses.length > 0 && (
            <p className="text-ink">Add the mandatory {mandatory.mustSelectBeforeOtherCourses.join(', ')} before any other course, or request {mandatory.mustSelectBeforeOtherCourses.length === 1 ? 'its' : 'their'} removal. They are listed by priority: the lowest semester first.</p>
          )}
          <TableRegion label="Courses that can be added">
            <table className="record-table min-w-[44rem]">
              <caption className="sr-only">Courses that can be added: mandatory courses first (lowest semester first), then the other eligible courses</caption>
              <thead>
                <tr>
                  <th scope="col">Course</th>
                  <th scope="col">Type</th>
                  <th scope="col" className="data-end">Hours</th>
                  <th scope="col">Notes</th>
                  <th scope="col"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {toAdd.map((course) => {
                  const id = String(course.courseId);
                  const selectable = canEdit && course.selectable;
                  return (
                    <tr key={`m-${id}`}>
                      <td className="min-w-[14rem]">
                        <label className={`flex items-start gap-3 ${selectable ? 'cursor-pointer' : ''}`}>
                          <input
                            type="checkbox"
                            checked={selected.includes(id) && course.selectable}
                            onChange={() => setSelected((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]))}
                            disabled={!selectable || Boolean(busy)}
                            className="mt-1 h-4 w-4 shrink-0 accent-indigo-600 disabled:opacity-40"
                          />
                          <span><span className="font-semibold text-ink">{course.code}</span> <span className="text-ink">{course.name}</span></span>
                        </label>
                      </td>
                      <td className="whitespace-nowrap">
                        <span className="block font-semibold text-ink">Mandatory</span>
                        <span className="block text-sm text-muted">{mandatoryKindLabel(course)}</span>
                      </td>
                      <td className="data-end tabular-nums text-ink">{course.creditHours} h</td>
                      <td className="text-sm text-muted">{[mandatoryPriorityDetail(course), course.notSelectableReason].filter(Boolean).join(' · ')}</td>
                      <td className="data-end whitespace-nowrap">{removalLink(course)}</td>
                    </tr>
                  );
                })}
                {isDraft && member && eligible.courses.map((course) => (
                  <tr key={`e-${course.id}`}>
                    <td className="min-w-[14rem]"><span className="font-semibold text-ink">{course.code}</span> <span className="text-ink">{course.name}</span></td>
                    <td className="whitespace-nowrap capitalize text-muted">{course.courseType}</td>
                    <td className="data-end tabular-nums text-ink">{course.creditHours} h</td>
                    <td className="text-sm text-muted">
                      Semester {course.recommendedSemester}{course.prerequisites.length > 0 && ` · needs ${course.prerequisites.map((prerequisite) => prerequisite.code).join(', ')}`}
                    </td>
                    <td className="data-end whitespace-nowrap">
                      <button type="button" className={rowLink} disabled={!canEdit || Boolean(busy)} onClick={() => run(course.id, () => advisingApi.addEligibleCourse(student._id, scheduleId, course.id), 'The course could not be added to the draft.')}>
                        {busy === course.id ? 'Adding…' : 'Add'}<span className="sr-only"> {course.code}</span>
                      </button>
                    </td>
                  </tr>
                ))}
                {isDraft && member && eligible.loading && <tr><td colSpan={5} className="text-muted">Checking which other courses are eligible…</td></tr>}
                {isDraft && member && eligible.error && <tr><td colSpan={5} className="font-semibold text-maroon">{eligible.error}</td></tr>}
                {!toAdd.length && !member && (
                  <tr><td colSpan={5} className="text-muted">The other eligible courses are listed only for users in the advising system.</td></tr>
                )}
                {!toAdd.length && isDraft && member && !eligible.loading && !eligible.error && !eligible.courses.length && (
                  <tr><td colSpan={5} className="text-muted">No other course is eligible this term.</td></tr>
                )}
              </tbody>
            </table>
          </TableRegion>
          {canEdit && toAdd.some((course) => course.selectable) && (
            <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
              <p className="text-sm text-muted" aria-live="polite">{chosen.length ? `${chosen.length} mandatory selected · ${hoursLabel(chosenHours)}` : 'Tick the mandatory courses to add.'}</p>
              <Button icon={Plus} disabled={!chosen.length} loading={busy === 'mandatory'} loadingText="Adding…" onClick={() => run('mandatory', () => advisingApi.addMandatoryCourses(student._id, chosen.map((course) => course.courseId), termId), 'The mandatory courses could not be added.')}>
                {chosen.length > 1 ? `Add ${chosen.length} mandatory courses` : 'Add mandatory course'}
              </Button>
            </div>
          )}
        </CourseSheet>
      )}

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
