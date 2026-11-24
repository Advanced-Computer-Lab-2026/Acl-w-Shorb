// Req 22: add a lecture / tutorial / lab slot (group) to an offering. Req 25: update one.
// A group meets as often as its course needs (2 contact hours = 1 meeting a week), so exactly that many
// meeting rows are shown. The backend re-checks everything, including room and instructor clashes.
// Any active doctor (lectures) or TA (tutorials, labs) can be picked: someone who is not yet one of the
// offering's instructors is added to it first, and removed again if the slot then cannot be saved.
// Reqs 28-30: a slot can be tagged with the major + semester and study group it is for.
import { useState } from 'react';
import { Plus, X, ChevronDown } from 'lucide-react';
import Dialog from '../ui/Dialog';
import Button from '../ui/Button';
import ProblemAlert from '../ui/ProblemAlert';
import { courseOfferingApi } from '../../api/courseOfferingApi';
import useInstructorAccounts from '../../hooks/useInstructorAccounts';
import { toProblem } from '../../utils/errorMessage';
import {
  SLOT_TYPE_LABELS, WEEK_DAYS, requiredMeetings, slotName, hoursText,
  INSTRUCTOR_KIND_FOR_SLOT, INSTRUCTOR_KIND_PLURALS, cohortKey, parseCohortKey,
} from '../../constants/courseOfferings';
import { inputClass, labelClass, linkButtonClass } from './fieldStyles';
import { MAJOR_PERIOD_CONFIGS } from '../ScheduleGrid';

// Must match TEACHING_HOURS in the backend: the timetable grid only draws 08:15-17:15.
const TEACHING_DAY = Object.freeze({ start: '08:15', end: '17:15' });

// The periods the timetable grid draws; picking one fills both times.
const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th'];
const PERIODS = MAJOR_PERIOD_CONFIGS.engineering.periods.map((p, i) => ({
  value: p.id, label: `${ORDINALS[i] ?? `${i + 1}th`}  ${p.startTime}–${p.endTime}`, startTime: p.startTime, endTime: p.endTime,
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
 * mode: slot (edit it) | template (a slot to copy, for "Duplicate") | neither (blank).
 * A new slot starts with the capacity and study group of the type's last slot, and the type's only teacher.
 * A copy keeps the times, capacity and study group of its template.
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
    instructor: slot ? initialInstructor(slot, offering)
      : template ? '' // a copy usually runs in parallel: same time, another teacher and room
        : teachers.length === 1 ? idOf(teachers[0]) : '',
    meetings: source
      ? source.meetings.map((m) => ({ ...meetingRow(m), room: template ? '' : m.room }))
      : blankMeetings(requiredMeetings(offering.course, type)),
  };
}

export default function SlotFormDialog({
  offering, type: givenType, slot, template, onClose, onSaved, onError,
}) {
  const editing = Boolean(slot);
  const type = slot?.type ?? givenType;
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
  const [saving, setSaving] = useState(null); // 'save' | 'again'
  const [problem, setProblem] = useState(null);
  const [savedCount, setSavedCount] = useState(0);

  const typeLabel = SLOT_TYPE_LABELS[type];
  const required = requiredMeetings(course, type);
  const cohorts = offering.taggableCohorts || [];
  const kind = kindFor(type);
  const kindWord = kind === 'doctor' ? 'doctor' : 'TA';
  const assigned = slot?.assignedCount ?? 0;
  // Numbers count per type, and within the major + semester for tagged slots (CS 5 and DMET 5 both have Tutorial 1).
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
  const edit = (setter, name) => (event) => { setter(event.target.value); clearError(name); };
  const updateMeeting = (key, patch) => {
    setMeetings((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    clearError(null, key);
  };

  const validate = () => {
    const e = { meetings: {} };
    const cap = Number(capacity);
    if (capacity === '' || !Number.isInteger(cap) || cap < 1) e.capacity = 'Must be 1 or more.';
    else if (cap < assigned) e.capacity = `${assigned} students are already in it.`;
    if (groupNumber !== '' && (!Number.isInteger(Number(groupNumber)) || Number(groupNumber) < 1)) e.groupNumber = 'Enter a whole number, 1 or more.';
    if (editing && groupNumber === '') e.groupNumber = 'Required.';
    if (cohort && (!/^\d+$/.test(studyGroup.trim()) || Number(studyGroup) < 1)) e.studyGroup = 'Enter the group number.';
    meetings.forEach((m) => {
      const missing = [!m.day && 'day', !(m.startTime && m.endTime) && 'time', !m.room.trim() && 'room'].filter(Boolean);
      if (missing.length) e.meetings[m.key] = `Missing ${missing.join(', ')}.`;
      else if (m.endTime <= m.startTime) e.meetings[m.key] = 'End time must be after the start time.';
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

  const submit = async (again = false) => {
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;
    const body = buildBody();
    if (editing && !Object.keys(body).length) { onClose(); return; }

    setSaving(again ? 'again' : 'save');
    setProblem(null);
    const before = offering.instructors;
    let addedInstructor = false;
    try {
      if (pickedNew) {
        await courseOfferingApi.update(offering._id, { instructors: [...instructorRefs(before), { instructorId: instructor }] });
        addedInstructor = true;
      }
      const { message } = editing
        ? await courseOfferingApi.updateSlot(offering._id, slot._id, body)
        : await courseOfferingApi.addSlot(offering._id, body);
      await onSaved(message, { keepOpen: again }); // resolves once the page shows the saved data
      if (again) {
        // Same teacher, capacity and study group; a fresh number, times and rooms.
        setGroupNumber('');
        setLabel('');
        setStudyGroup('');
        setMeetings(blankMeetings(required));
        setErrors({});
        setSavedCount((n) => n + 1);
      }
      setSaving(null);
    } catch (err) {
      if (addedInstructor) {
        try { await courseOfferingApi.update(offering._id, { instructors: instructorRefs(before) }); } catch { /* the page refresh below shows the real state */ }
      }
      setProblem(toProblem(err, 'Could not save the slot.'));
      setSaving(null);
      onError?.(); // the page may be out of date (e.g. another admin changed it): refresh it
    }
  };

  const title = editing ? `Edit ${slotName(slot)}` : `Add ${typeLabel.toLowerCase()}`;
  const autoName = label.trim() || `${typeLabel} ${groupNumber || nextGroup}`;

  return (
    <Dialog
      open
      title={title}
      description={`${offering.courseCode} · ${hoursText(course.contactHours?.[type] || 0)} a week`}
      size="xl"
      busy={Boolean(saving)}
      onClose={onClose}
      onSubmit={() => submit(false)}
      footer={(
        <>
          {savedCount > 0 && (
            <p role="status" className="mr-auto self-center text-sm font-medium text-green-700">
              {savedCount} added
            </p>
          )}
          <Button variant="secondary" onClick={onClose} disabled={Boolean(saving)}>{savedCount ? 'Done' : 'Cancel'}</Button>
          {!editing && (
            <Button variant="secondary" icon={Plus} onClick={() => submit(true)} loading={saving === 'again'} disabled={Boolean(saving)}>
              Save &amp; add another
            </Button>
          )}
          <Button type="submit" loading={saving === 'save'} loadingText="Saving…" disabled={Boolean(saving)}>
            {editing ? 'Save' : `Add ${autoName}`}
          </Button>
        </>
      )}
    >
      <ProblemAlert problem={problem} />

      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
        <div className="space-y-1.5">
          <label htmlFor="slot-instructor" className={labelClass}>{kind === 'doctor' ? 'Doctor' : 'TA'}</label>
          <select
            id="slot-instructor"
            value={instructor}
            onChange={edit(setInstructor, 'instructor')}
            aria-invalid={Boolean(errors.instructor)}
            className={inputClass(errors.instructor)}
          >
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
          {errors.instructor && <p className="text-sm text-red-600">{errors.instructor}</p>}
          {!errors.instructor && pickedNew && <p className="text-sm text-gray-500">Will be added to {offering.courseCode}&apos;s staff.</p>}
          {!errors.instructor && accounts.error && <p className="text-sm text-gray-500">Only {offering.courseCode}&apos;s staff are listed: {accounts.error}</p>}
        </div>
        <div className="space-y-1.5">
          <label htmlFor="slot-capacity" className={labelClass}>Seats</label>
          <input
            id="slot-capacity"
            type="number"
            min={Math.max(1, assigned)}
            inputMode="numeric"
            value={capacity}
            onChange={edit(setCapacity, 'capacity')}
            placeholder="e.g. 30"
            aria-invalid={Boolean(errors.capacity)}
            className={inputClass(errors.capacity)}
          />
          {(errors.capacity || assigned > 0) && (
            <p className={`text-sm ${errors.capacity ? 'text-red-600' : 'text-gray-500'}`}>{errors.capacity || `${assigned} taken`}</p>
          )}
        </div>
      </div>

      <fieldset className="space-y-2">
        <legend className={labelClass}>When and where</legend>
        <div className="mt-1.5 space-y-2">
          {meetings.map((m, i) => {
            const period = m.custom ? CUSTOM : periodOf(m);
            const err = errors.meetings?.[m.key];
            return (
              <div key={m.key}>
                <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                  <select value={m.day} onChange={(e) => updateMeeting(m.key, { day: e.target.value })} aria-label={`Meeting ${i + 1} day`} className={`${inputClass(err && !m.day)} sm:!w-36`}>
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
                    className={`${inputClass(err && !m.startTime)} sm:!w-48`}
                  >
                    <option value="">Time</option>
                    {PERIODS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                    <option value={CUSTOM}>Custom time…</option>
                  </select>
                  {period === CUSTOM && (
                    <span className="flex items-center gap-1">
                      <input type="time" min={TEACHING_DAY.start} max={TEACHING_DAY.end} value={m.startTime} onChange={(e) => updateMeeting(m.key, { startTime: e.target.value, custom: true })} aria-label={`Meeting ${i + 1} start time`} className={`${inputClass(err && !m.startTime)} !w-28`} />
                      <span className="text-gray-400" aria-hidden="true">–</span>
                      <input type="time" min={TEACHING_DAY.start} max={TEACHING_DAY.end} value={m.endTime} onChange={(e) => updateMeeting(m.key, { endTime: e.target.value, custom: true })} aria-label={`Meeting ${i + 1} end time`} className={`${inputClass(err && !m.endTime)} !w-28`} />
                    </span>
                  )}
                  <input value={m.room} onChange={(e) => updateMeeting(m.key, { room: e.target.value })} placeholder="Room" aria-label={`Meeting ${i + 1} room`} className={`${inputClass(err && !m.room.trim())} min-w-[6rem] flex-1`} />
                  {meetings.length > Math.max(required, 1) && (
                    <button type="button" onClick={() => setMeetings((rows) => rows.filter((r) => r.key !== m.key))} aria-label={`Remove meeting ${i + 1}`} className="rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                {err && <p className="mt-1 text-sm text-red-600">{err}</p>}
              </div>
            );
          })}
        </div>
        {errors.meetingCount && <p className="text-sm text-red-600">{errors.meetingCount}</p>}
        {meetings.length < required && (
          <button type="button" onClick={() => setMeetings((rows) => [...rows, meetingRow()])} className={linkButtonClass}>
            <Plus className="h-4 w-4" /> Add meeting
          </button>
        )}
      </fieldset>

      {(cohorts.length > 0 || cohort) && (
        <fieldset>
          <legend className={labelClass}>Study group <span className="font-normal text-gray-400">(optional, used by schedule templates)</span></legend>
          <div className="mt-1.5 flex flex-wrap items-start gap-2">
            <select
              value={cohort}
              onChange={(e) => { setCohort(e.target.value); clearError('studyGroup'); if (!e.target.value) setStudyGroup(''); }}
              aria-label="Major and semester"
              className={`${inputClass()} sm:!w-44`}
            >
              <option value="">None</option>
              {cohorts.map((c) => <option key={cohortKey(c)} value={cohortKey(c)}>{cohortKey(c)}</option>)}
              {cohort && !cohorts.some((c) => cohortKey(c) === cohort) && <option value={cohort}>{cohort}</option>}
            </select>
            {cohort && (
              <div>
                <input
                  type="number"
                  min="1"
                  inputMode="numeric"
                  value={studyGroup}
                  onChange={edit(setStudyGroup, 'studyGroup')}
                  placeholder="Group no."
                  aria-label="Study group number"
                  aria-invalid={Boolean(errors.studyGroup)}
                  className={`${inputClass(errors.studyGroup)} !w-32`}
                />
                {errors.studyGroup && <p className="mt-1 text-sm text-red-600">{errors.studyGroup}</p>}
              </div>
            )}
          </div>
        </fieldset>
      )}

      <div>
        <button
          type="button"
          onClick={() => setMoreOpen((o) => !o)}
          aria-expanded={moreOpen}
          aria-controls="slot-naming"
          className="inline-flex items-center gap-1 rounded text-sm font-semibold text-gray-600 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <ChevronDown className={`h-4 w-4 transition-transform ${moreOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
          Name: {autoName}
        </button>
        <div id="slot-naming" className={moreOpen ? 'mt-3 grid gap-4 sm:grid-cols-2' : 'hidden'}>
          <div className="space-y-1.5">
            <label htmlFor="slot-group" className={labelClass}>{typeLabel} number</label>
            <input
              id="slot-group"
              type="number"
              min="1"
              inputMode="numeric"
              value={groupNumber}
              onChange={edit(setGroupNumber, 'groupNumber')}
              placeholder={editing ? '' : `${nextGroup} (next free)`}
              aria-invalid={Boolean(errors.groupNumber)}
              className={inputClass(errors.groupNumber)}
            />
            {errors.groupNumber && <p className="text-sm text-red-600">{errors.groupNumber}</p>}
          </div>
          <div className="space-y-1.5">
            <label htmlFor="slot-label" className={labelClass}>Label <span className="font-normal text-gray-400">(optional)</span></label>
            <input id="slot-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. T07" className={inputClass()} />
          </div>
        </div>
      </div>
    </Dialog>
  );
}
