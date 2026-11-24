// Req 22: add a lecture / tutorial / lab group to an offering. Req 25: update one. Shown inline on its setup step.
// A group meets as often as its course needs (2 contact hours = 1 meeting a week), so exactly that many
// meeting rows are shown. The backend re-checks everything, including room and instructor clashes.
// Any active doctor (lectures) or TA (tutorials, labs) can be picked: someone who is not yet one of the
// offering's instructors is added to it first, and removed again if the group then cannot be saved.
// Reqs 28-30: a group can be tagged with the major + semester and study group it is for.
// The parent reads isDirty() / save() through `ref`, so leaving the step can save a finished form first.
import { useImperativeHandle, useState } from 'react';
import { ChevronDown, Plus, X } from 'lucide-react';
import { courseOfferingApi } from '../../../api/courseOfferingApi';
import useInstructorAccounts from '../../../hooks/useInstructorAccounts';
import { toProblem } from '../../../utils/errorMessage';
import { ProblemText } from '../../ui/ProblemAlert';
import {
  SLOT_TYPE_LABELS, WEEK_DAYS, requiredMeetings, slotName,
  INSTRUCTOR_KIND_FOR_SLOT, INSTRUCTOR_KIND_PLURALS, cohortKey, parseCohortKey,
} from '../../../constants/courseOfferings';
import {
  controlClass, fieldLabelClass, primaryButtonClass, secondaryButtonClass, textLinkClass,
} from '../../ui/oxford';
import { MAJOR_PERIOD_CONFIGS } from '../../ScheduleGrid';

// Must match TEACHING_HOURS in the backend: the timetable grid only draws 08:15-17:15.
const TEACHING_DAY = Object.freeze({ start: '08:15', end: '17:15' });

// The periods the timetable grid draws; picking one fills both times.
const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th'];
const PERIODS = MAJOR_PERIOD_CONFIGS.engineering.periods.map((p, i) => ({
  value: p.id, label: `${ORDINALS[i] ?? `${i + 1}th`} period, ${p.startTime}–${p.endTime}`, startTime: p.startTime, endTime: p.endTime,
}));
const CUSTOM = 'custom';
const periodOf = (m) => PERIODS.find((p) => p.startTime === m.startTime && p.endTime === m.endTime)?.value
  ?? (m.startTime || m.endTime ? CUSTOM : '');

let nextKey = 0;
const meetingRow = (m = {}) => ({
  key: `m${nextKey++}`, day: m.day || '', startTime: m.startTime || '', endTime: m.endTime || '', room: m.room || '', custom: false,
});
const blankMeetings = (count) => Array.from({ length: Math.max(count, 1) }, () => meetingRow());

const LEGACY = 'legacy';
const idOf = (ins) => String(ins.instructorId ?? ins._id);
const kindFor = (type) => INSTRUCTOR_KIND_FOR_SLOT[type];
const onOffering = (offering, type) => offering.instructors.filter((i) => i.instructorId && i.kind === kindFor(type));

function initialInstructor(slot, offering) {
  const ref = slot?.instructor;
  if (!ref?.fullName && !ref?.email && !ref?.instructorId) return '';
  const match = ref.instructorId && onOffering(offering, slot.type).find((i) => idOf(i) === String(ref.instructorId));
  return match ? idOf(match) : LEGACY;
}

// How the offering's current instructors are sent back when one is added (older entries have only an email).
const instructorRefs = (list) => list.map((i) => (i.instructorId ? { instructorId: i.instructorId } : { email: i.email, fullName: i.fullName }));

const sameMeetings = (rows, original) => rows.length === original.length && rows.every((r, i) => (
  r.day === original[i].day && r.startTime === original[i].startTime
  && r.endTime === original[i].endTime && r.room.trim() === original[i].room
));

/**
 * slot: edit it. template: a group to copy ("Duplicate"): same times, seats and study group, another teacher and room.
 * A new group starts with the seats and study group of the type's last group, and the type's only teacher.
 */
function initialState(offering, type, slot, template) {
  const source = slot || template;
  const siblings = offering.sections.filter((s) => s.type === type);
  const last = siblings[siblings.length - 1];
  const teachers = onOffering(offering, type);
  return {
    capacity: source ? String(source.capacity) : last ? String(last.capacity) : '',
    cohort: source ? cohortKey(source) : cohortKey(last),
    studyGroup: slot?.studyGroup ? String(slot.studyGroup) : '',
    instructor: slot ? initialInstructor(slot, offering) : template ? '' : teachers.length === 1 ? idOf(teachers[0]) : '',
    meetings: source
      ? source.meetings.map((m) => ({ ...meetingRow(m), room: template ? '' : m.room }))
      : blankMeetings(requiredMeetings(offering.course, type)),
  };
}

function FieldError({ children }) {
  return children ? <p className="mt-1 text-sm font-semibold text-maroon">{children}</p> : null;
}

export default function ClassForm({
  ref, offering, type, slot, template, onSaved, onClose, onError,
}) {
  const editing = Boolean(slot);
  const { course } = offering;
  const accounts = useInstructorAccounts();
  const [start] = useState(() => initialState(offering, type, slot, template));

  const [groupNumber, setGroupNumber] = useState(slot ? String(slot.groupNumber) : '');
  const [label, setLabel] = useState(slot?.label ?? '');
  const [capacity, setCapacity] = useState(start.capacity);
  const [cohort, setCohort] = useState(start.cohort);
  const [studyGroup, setStudyGroup] = useState(start.studyGroup);
  const [originalInstructor] = useState(() => (editing ? start.instructor : ''));
  const [instructor, setInstructor] = useState(start.instructor);
  const [meetings, setMeetings] = useState(start.meetings);
  const [moreOpen, setMoreOpen] = useState(Boolean(slot?.label));
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState(null);
  const [added, setAdded] = useState('');

  const typeLabel = SLOT_TYPE_LABELS[type];
  const required = requiredMeetings(course, type);
  const cohorts = offering.taggableCohorts || [];
  const kind = kindFor(type);
  const kindWord = kind === 'doctor' ? 'doctor' : 'TA';
  const assigned = slot?.assignedCount ?? 0;
  // Numbers count per type, and within the major + semester for tagged groups (CS 5 and DMET 5 both have Tutorial 1).
  const nextGroup = 1 + Math.max(0, ...offering.sections
    .filter((s) => s.type === type && cohortKey(s) === cohort && s._id !== slot?._id).map((s) => s.groupNumber));

  const teaching = onOffering(offering, type);
  const teachingIds = new Set(teaching.map(idOf));
  const others = accounts.accounts.filter((a) => a.kind === kind && !teachingIds.has(idOf(a)));
  const pickedNew = instructor && instructor !== LEGACY && !teachingIds.has(instructor);

  // A field's error goes away as soon as it is changed; the rest stay until the next save.
  const clearError = (name, meetingKey) => setErrors((e) => {
    if (meetingKey ? !e.meetings?.[meetingKey] : !e[name]) return e;
    const next = { ...e };
    if (meetingKey) next.meetings = { ...e.meetings, [meetingKey]: undefined };
    else delete next[name];
    return next;
  });
  const change = (setter, name) => (event) => { setter(event.target.value); clearError(name); setTouched(true); setAdded(''); };
  const updateMeeting = (key, patch) => {
    setMeetings((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    clearError(null, key);
    setTouched(true);
    setAdded('');
  };

  const validate = () => {
    const e = { meetings: {} };
    const cap = Number(capacity);
    if (capacity === '' || !Number.isInteger(cap) || cap < 1) e.capacity = 'Enter 1 or more.';
    else if (cap < assigned) e.capacity = `${assigned} students are already in it.`;
    if (groupNumber !== '' && (!Number.isInteger(Number(groupNumber)) || Number(groupNumber) < 1)) e.groupNumber = 'Enter a whole number, 1 or more.';
    if (editing && groupNumber === '') e.groupNumber = 'Required.';
    if (cohort && (!/^\d+$/.test(studyGroup.trim()) || Number(studyGroup) < 1)) e.studyGroup = 'Enter the group number.';
    meetings.forEach((m) => {
      const missing = [!m.day && 'day', !(m.startTime && m.endTime) && 'time', !m.room.trim() && 'room'].filter(Boolean);
      if (missing.length) e.meetings[m.key] = `Missing ${missing.join(', ')}.`;
      else if (m.endTime <= m.startTime) e.meetings[m.key] = 'The end time must be after the start time.';
      else if (m.startTime < TEACHING_DAY.start || m.endTime > TEACHING_DAY.end) e.meetings[m.key] = `Classes run between ${TEACHING_DAY.start} and ${TEACHING_DAY.end}.`;
    });
    if (!instructor) e.instructor = `Choose a ${kindWord}.`;
    else if (instructor === LEGACY) e.instructor = `Choose a ${kindWord} from the list.`;
    if (required && meetings.length !== required) e.meetingCount = `${typeLabel}s meet ${required} time${required === 1 ? '' : 's'} a week.`;
    if (!Object.keys(e.meetings).length) delete e.meetings;
    if (e.groupNumber) setMoreOpen(true);
    return e;
  };

  const buildBody = () => {
    const meetingList = meetings.map(({
      day, startTime, endTime, room,
    }) => ({
      day, startTime, endTime, room: room.trim(),
    }));
    if (!editing) {
      return {
        type,
        capacity: Number(capacity),
        meetings: meetingList,
        ...(groupNumber !== '' ? { groupNumber: Number(groupNumber) } : {}),
        ...(label.trim() ? { label: label.trim() } : {}),
        ...(cohort ? { ...parseCohortKey(cohort), studyGroup: Number(studyGroup) } : {}),
        instructor: { instructorId: instructor },
      };
    }
    // Only what changed, so untouched meetings are not re-checked against students' timetables.
    const body = {};
    if (Number(groupNumber) !== slot.groupNumber) body.groupNumber = Number(groupNumber);
    if (label.trim() !== (slot.label ?? '')) body.label = label.trim();
    if (Number(capacity) !== slot.capacity) body.capacity = Number(capacity);
    if (instructor !== originalInstructor) body.instructor = { instructorId: instructor };
    if (!sameMeetings(meetings, slot.meetings)) body.meetings = meetingList;
    // The tag is sent whole: all three fields, or all null to untag.
    if (cohort !== cohortKey(slot) || (cohort && Number(studyGroup) !== slot.studyGroup)) {
      Object.assign(body, cohort
        ? { ...parseCohortKey(cohort), studyGroup: Number(studyGroup) }
        : { major: null, semester: null, studyGroup: null });
    }
    return body;
  };

  /** Saves the group. Resolves true when saved (or nothing changed), false when it could not be. */
  const save = async ({ leaving = false } = {}) => {
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return false;
    const body = buildBody();
    if (editing && !Object.keys(body).length) { onClose(); return true; }

    setSaving(true);
    setProblem(null);
    const before = offering.instructors;
    let addedInstructor = false;
    try {
      if (pickedNew) {
        await courseOfferingApi.update(offering._id, { instructors: [...instructorRefs(before), { instructorId: instructor }] });
        addedInstructor = true;
      }
      const result = editing
        ? await courseOfferingApi.updateSlot(offering._id, slot._id, body)
        : await courseOfferingApi.addSlot(offering._id, body);
      const name = slotName(result.section || { ...body, type, groupNumber: body.groupNumber ?? nextGroup });
      await onSaved({ message: result.message, keepOpen: !editing && !leaving }); // resolves once the page shows the new data
      setSaving(false);
      if (!editing && !leaving) {
        // Ready for the next group: same teacher, seats and study group; a fresh number, times and rooms.
        setGroupNumber('');
        setLabel('');
        setStudyGroup('');
        setMeetings(blankMeetings(required));
        setErrors({});
        setTouched(false);
        setAdded(`${name} added. Add the next one, or close the form.`);
      }
      return true;
    } catch (err) {
      if (addedInstructor) {
        try { await courseOfferingApi.update(offering._id, { instructors: instructorRefs(before) }); } catch { /* the refresh below shows the real state */ }
      }
      setProblem(toProblem(err, 'Could not save the group.'));
      setSaving(false);
      onError?.(); // the page may be out of date (e.g. another admin changed it): refresh it
      return false;
    }
  };

  useImperativeHandle(ref, () => ({ isDirty: () => touched, save: () => save({ leaving: true }) }));

  const autoName = label.trim() || `${typeLabel} ${groupNumber || nextGroup}`;
  const legend = editing ? `Edit ${slotName(slot)}` : `New ${typeLabel.toLowerCase()}: ${autoName}`;

  return (
    <form
      noValidate
      onSubmit={(event) => { event.preventDefault(); save(); }}
      aria-labelledby="class-form-title"
      className="max-w-4xl space-y-6 border-l-2 border-indigo-600 pl-6"
    >
      <h3 id="class-form-title" className="text-lg font-semibold text-ink">{legend}</h3>
      {added && <p role="status" className="font-semibold text-emerald-800">{added}</p>}
      {problem && <div role="alert" className="max-w-prose text-maroon"><ProblemText problem={problem} /></div>}

      <div className="grid gap-4 sm:grid-cols-[minmax(0,22rem)_8rem]">
        <div>
          <label htmlFor="class-instructor" className={fieldLabelClass}>{kind === 'doctor' ? 'Doctor' : 'TA'}</label>
          <select id="class-instructor" value={instructor} onChange={change(setInstructor, 'instructor')} aria-invalid={Boolean(errors.instructor)} className={`${controlClass(Boolean(errors.instructor))} mt-1`}>
            <option value="" disabled>{accounts.loading && !teaching.length ? 'Loading…' : `Choose a ${kindWord}`}</option>
            {teaching.length > 0 && (
              <optgroup label={`Teaching ${offering.courseCode}`}>
                {teaching.map((ins) => <option key={idOf(ins)} value={idOf(ins)}>{ins.fullName}</option>)}
              </optgroup>
            )}
            {others.length > 0 && (
              <optgroup label={`Other ${INSTRUCTOR_KIND_PLURALS[kind].toLowerCase()}`}>
                {others.map((a) => <option key={idOf(a)} value={idOf(a)}>{a.fullName}{a.department ? ` · ${a.department}` : ''}</option>)}
              </optgroup>
            )}
            {originalInstructor === LEGACY && <option value={LEGACY}>{slot.instructor.fullName} (not on this course)</option>}
          </select>
          <FieldError>{errors.instructor}</FieldError>
          {!errors.instructor && pickedNew && <p className="mt-1 text-sm text-muted">Added to the teaching staff when you save.</p>}
          {!errors.instructor && accounts.error && <p className="mt-1 text-sm text-muted">Only current staff are listed. {accounts.error}</p>}
        </div>
        <div>
          <label htmlFor="class-capacity" className={fieldLabelClass}>Seats</label>
          <input
            id="class-capacity"
            type="number"
            min={Math.max(1, assigned)}
            inputMode="numeric"
            value={capacity}
            onChange={change(setCapacity, 'capacity')}
            aria-invalid={Boolean(errors.capacity)}
            className={`${controlClass(Boolean(errors.capacity))} mt-1 tabular-nums`}
          />
          <FieldError>{errors.capacity}</FieldError>
          {!errors.capacity && assigned > 0 && <p className="mt-1 text-sm text-muted">{assigned} taken</p>}
        </div>
      </div>

      <fieldset>
        <legend className={fieldLabelClass}>When and where</legend>
        <div className="mt-1 space-y-3">
          {meetings.map((m, i) => {
            const period = m.custom ? CUSTOM : periodOf(m);
            const err = errors.meetings?.[m.key];
            return (
              <div key={m.key}>
                <div className="flex flex-wrap items-center gap-2">
                  <select value={m.day} onChange={(e) => updateMeeting(m.key, { day: e.target.value })} aria-label={`Meeting ${i + 1} day`} className={`${controlClass(Boolean(err && !m.day))} !w-40`}>
                    <option value="">Day</option>
                    {WEEK_DAYS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                  </select>
                  <select
                    value={period}
                    onChange={(e) => {
                      const picked = PERIODS.find((p) => p.value === e.target.value);
                      if (picked) updateMeeting(m.key, { startTime: picked.startTime, endTime: picked.endTime, custom: false });
                      else updateMeeting(m.key, { custom: e.target.value === CUSTOM, ...(e.target.value ? {} : { startTime: '', endTime: '' }) });
                    }}
                    aria-label={`Meeting ${i + 1} time`}
                    className={`${controlClass(Boolean(err && !m.startTime))} !w-56`}
                  >
                    <option value="">Time</option>
                    {PERIODS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                    <option value={CUSTOM}>Another time…</option>
                  </select>
                  {period === CUSTOM && (
                    <span className="flex items-center gap-1">
                      <input type="time" min={TEACHING_DAY.start} max={TEACHING_DAY.end} value={m.startTime} onChange={(e) => updateMeeting(m.key, { startTime: e.target.value, custom: true })} aria-label={`Meeting ${i + 1} start time`} className={`${controlClass(Boolean(err && !m.startTime))} !w-32 tabular-nums`} />
                      <span aria-hidden="true" className="text-muted">–</span>
                      <input type="time" min={TEACHING_DAY.start} max={TEACHING_DAY.end} value={m.endTime} onChange={(e) => updateMeeting(m.key, { endTime: e.target.value, custom: true })} aria-label={`Meeting ${i + 1} end time`} className={`${controlClass(Boolean(err && !m.endTime))} !w-32 tabular-nums`} />
                    </span>
                  )}
                  <input value={m.room} onChange={(e) => updateMeeting(m.key, { room: e.target.value })} placeholder="Room" aria-label={`Meeting ${i + 1} room`} className={`${controlClass(Boolean(err && !m.room.trim()))} !w-36`} />
                  {meetings.length > Math.max(required, 1) && (
                    <button type="button" onClick={() => setMeetings((rows) => rows.filter((r) => r.key !== m.key))} aria-label={`Remove meeting ${i + 1}`} className="grid size-11 place-items-center rounded-sm text-muted hover:bg-indigo-50 hover:text-ink">
                      <X aria-hidden="true" className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <FieldError>{err}</FieldError>
              </div>
            );
          })}
        </div>
        <FieldError>{errors.meetingCount}</FieldError>
        {meetings.length < required && (
          <button type="button" onClick={() => setMeetings((rows) => [...rows, meetingRow()])} className={textLinkClass}>
            <Plus aria-hidden="true" className="h-4 w-4" />Add meeting
          </button>
        )}
      </fieldset>

      {(cohorts.length > 0 || cohort) && (
        <fieldset>
          <legend className={fieldLabelClass}>Study group <span className="font-normal text-muted">(optional, used by schedule templates)</span></legend>
          <div className="mt-1 flex flex-wrap items-start gap-2">
            <select
              value={cohort}
              onChange={(e) => { setCohort(e.target.value); clearError('studyGroup'); setTouched(true); if (!e.target.value) setStudyGroup(''); }}
              aria-label="Major and semester"
              className={`${controlClass()} !w-44`}
            >
              <option value="">None</option>
              {cohorts.map((c) => <option key={cohortKey(c)} value={cohortKey(c)}>{cohortKey(c)}</option>)}
              {cohort && !cohorts.some((c) => cohortKey(c) === cohort) && <option value={cohort}>{cohort}</option>}
            </select>
            {cohort && (
              <div>
                <input type="number" min="1" inputMode="numeric" value={studyGroup} onChange={change(setStudyGroup, 'studyGroup')} placeholder="Group no." aria-label="Study group number" aria-invalid={Boolean(errors.studyGroup)} className={`${controlClass(Boolean(errors.studyGroup))} !w-32`} />
                <FieldError>{errors.studyGroup}</FieldError>
              </div>
            )}
          </div>
        </fieldset>
      )}

      <div>
        <button type="button" onClick={() => setMoreOpen((o) => !o)} aria-expanded={moreOpen} aria-controls="class-naming" className={textLinkClass}>
          <ChevronDown aria-hidden="true" className={`h-4 w-4 transition-transform ${moreOpen ? 'rotate-180' : ''}`} />
          Number and label
        </button>
        <div id="class-naming" className={moreOpen ? 'mt-2 grid max-w-md gap-4 sm:grid-cols-2' : 'hidden'}>
          <div>
            <label htmlFor="class-group" className={fieldLabelClass}>{typeLabel} number</label>
            <input id="class-group" type="number" min="1" inputMode="numeric" value={groupNumber} onChange={change(setGroupNumber, 'groupNumber')} placeholder={editing ? '' : `${nextGroup} (next free)`} aria-invalid={Boolean(errors.groupNumber)} className={`${controlClass(Boolean(errors.groupNumber))} mt-1`} />
            <FieldError>{errors.groupNumber}</FieldError>
          </div>
          <div>
            <label htmlFor="class-label" className={fieldLabelClass}>Label <span className="font-normal text-muted">(optional)</span></label>
            <input id="class-label" value={label} onChange={change(setLabel, 'label')} placeholder="e.g. T07" className={`${controlClass()} mt-1`} />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={saving} className={primaryButtonClass}>{saving ? 'Saving…' : editing ? 'Save changes' : `Add ${autoName}`}</button>
        <button type="button" disabled={saving} onClick={onClose} className={secondaryButtonClass}>{added ? 'Done' : 'Cancel'}</button>
      </div>
    </form>
  );
}
