// Req 22: add a lecture / tutorial / lab slot (group) to an offering. Req 25: update one.
// A group meets as often as its course needs (2 contact hours = 1 meeting a week), so the meeting rows
// start at that count. The backend re-checks everything, including room and instructor clashes.
// Reqs 28-30: a slot can be tagged with the major + semester and study group it is for; schedule
// templates are built from those tags. Tutorial / lab numbers then count within that major + semester.
import { useState } from 'react';
import { Plus, Trash2, Info } from 'lucide-react';
import Dialog from '../ui/Dialog';
import Button from '../ui/Button';
import ProblemAlert from '../ui/ProblemAlert';
import { courseOfferingApi } from '../../api/courseOfferingApi';
import { toProblem } from '../../utils/errorMessage';
import {
  SLOT_TYPES, SLOT_TYPE_LABELS, WEEK_DAYS, requiredMeetings, slotName, hoursText, courseSlotTypes,
  INSTRUCTOR_KIND_FOR_SLOT, INSTRUCTOR_KIND_LABELS, INSTRUCTOR_KIND_PLURALS, cohortKey, parseCohortKey,
} from '../../constants/courseOfferings';
import { inputClass, labelClass, iconButtonClass, linkButtonClass } from './fieldStyles';
import { DEFAULT_SCHEDULE_CONFIG } from '../../constants/schedulePeriods';

// Must match TEACHING_HOURS in the backend: the timetable grid only draws 08:15-17:15.
const TEACHING_DAY = Object.freeze({ start: '08:15', end: '17:15' });

// Shortcut for the times: picking "2nd Slot" fills 10:00-11:30. Same periods the timetable grid draws.
const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th'];
const TIME_SLOTS = DEFAULT_SCHEDULE_CONFIG.periods
  .map((p, i) => ({ value: p.id, label: `${ORDINALS[i] ?? `${i + 1}th`} Slot (${p.startTime}–${p.endTime})`, startTime: p.startTime, endTime: p.endTime }));
/** The slot whose times the meeting uses exactly, or '' for a custom time. */
const timeSlotOf = (m) => TIME_SLOTS.find((s) => s.startTime === m.startTime && s.endTime === m.endTime)?.value ?? '';

let nextKey = 0;
const meetingRow = (m = {}) => ({
  key: `m${nextKey++}`, day: m.day || '', startTime: m.startTime || '', endTime: m.endTime || '', room: m.room || '',
});
const resize = (rows, count) => (count > rows.length
  ? [...rows, ...Array.from({ length: count - rows.length }, () => meetingRow())]
  : rows.slice(0, Math.max(count, 1)));

// Req 22, 25: a slot is taught by one of the offering's instructors of the right kind:
// a doctor for a lecture, a TA for a tutorial or lab. Older slots may name someone else (LEGACY).
const LEGACY = 'legacy';
const instructorValue = (ins) => String(ins.instructorId);
const instructorRef = (value) => ({ instructorId: value });
const eligibleInstructors = (offeringInstructors, type) => offeringInstructors
  .filter((i) => i.instructorId && i.kind === INSTRUCTOR_KIND_FOR_SLOT[type]);
function initialInstructor(slot, offeringInstructors) {
  const ref = slot?.instructor;
  if (!ref?.fullName && !ref?.email && !ref?.instructorId) return '';
  const match = ref.instructorId
    && eligibleInstructors(offeringInstructors, slot.type).find((i) => String(i.instructorId) === String(ref.instructorId));
  return match ? instructorValue(match) : LEGACY;
}
/** A new slot starts with the only eligible instructor chosen, if there is exactly one. */
function defaultInstructor(offeringInstructors, type) {
  const eligible = eligibleInstructors(offeringInstructors, type);
  return eligible.length === 1 ? instructorValue(eligible[0]) : '';
}

const sameMeetings = (rows, original) => rows.length === original.length && rows.every((r, i) => (
  r.day === original[i].day && r.startTime === original[i].startTime
  && r.endTime === original[i].endTime && r.room.trim() === original[i].room
));

export default function SlotFormDialog({
  offering, slot, initialType, onClose, onSaved, onError,
}) {
  const editing = Boolean(slot);
  const { course } = offering;
  const [type, setType] = useState(slot?.type ?? initialType);
  const [groupNumber, setGroupNumber] = useState(slot ? String(slot.groupNumber) : '');
  const [label, setLabel] = useState(slot?.label ?? '');
  const [capacity, setCapacity] = useState(slot ? String(slot.capacity) : '');
  // Study-group tag (Reqs 28-30): cohort = 'CS 5' or '' (untagged), plus the study group number.
  const [cohort, setCohort] = useState(cohortKey(slot));
  const [studyGroup, setStudyGroup] = useState(slot?.studyGroup ? String(slot.studyGroup) : '');
  const [originalInstructor] = useState(() => initialInstructor(slot, offering.instructors));
  const [instructor, setInstructor] = useState(() => originalInstructor
    || (!slot ? defaultInstructor(offering.instructors, initialType) : ''));
  const [meetings, setMeetings] = useState(() => (slot
    ? slot.meetings.map(meetingRow)
    : resize([], requiredMeetings(course, initialType))));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState(null);

  const required = requiredMeetings(course, type);
  const cohorts = offering.taggableCohorts || [];
  // Numbers count per type, and within the major + semester for tagged slots (CS 5 and DMET 5 both have Tutorial 1).
  const nextGroup = 1 + Math.max(0, ...offering.sections
    .filter((s) => s.type === type && cohortKey(s) === cohort && s._id !== slot?._id).map((s) => s.groupNumber));
  const assigned = slot?.assignedCount ?? 0;
  const allowedTypes = courseSlotTypes(course);
  const neededKind = INSTRUCTOR_KIND_FOR_SLOT[type];
  const neededLabel = neededKind === 'doctor' ? 'doctor' : INSTRUCTOR_KIND_LABELS[neededKind]; // "doctor" / "TA" mid-sentence
  const eligible = eligibleInstructors(offering.instructors, type);

  const changeType = (t) => {
    setType(t);
    setMeetings((rows) => resize(rows, requiredMeetings(course, t)));
    // Doctors teach lectures and TAs teach tutorials / labs, so the choice may no longer fit.
    setInstructor((current) => (eligibleInstructors(offering.instructors, t).some((i) => instructorValue(i) === current)
      ? current : defaultInstructor(offering.instructors, t)));
    setErrors({});
  };
  const updateMeeting = (key, patch) => setMeetings((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const validate = () => {
    const e = { meetings: {} };
    const cap = Number(capacity);
    if (capacity === '' || !Number.isInteger(cap) || cap < 1) e.capacity = 'Enter a whole number of at least 1';
    else if (cap < assigned) e.capacity = `Cannot be lower than the ${assigned} students already assigned`;
    if (groupNumber !== '' && (!Number.isInteger(Number(groupNumber)) || Number(groupNumber) < 1)) e.groupNumber = 'Enter a whole number of at least 1';
    if (editing && groupNumber === '') e.groupNumber = `${SLOT_TYPE_LABELS[type]} number is required`;
    if (cohort && (!/^\d+$/.test(studyGroup.trim()) || Number(studyGroup) < 1)) e.studyGroup = 'Enter the study group number (1 or more)';
    meetings.forEach((m) => {
      const problems = [];
      if (!m.day) problems.push('Choose a day.');
      if (!m.startTime || !m.endTime) problems.push('Set the start and end time.');
      else if (m.endTime <= m.startTime) problems.push('End time must be after the start time.');
      else if (m.startTime < TEACHING_DAY.start || m.endTime > TEACHING_DAY.end) {
        problems.push(`Classes must start at ${TEACHING_DAY.start} or later and end by ${TEACHING_DAY.end}.`);
      }
      if (!m.room.trim()) problems.push('Enter a room.');
      if (problems.length) e.meetings[m.key] = problems.join(' ');
    });
    if (!instructor) {
      e.instructor = eligible.length
        ? `Choose the ${neededLabel} who teaches this group.`
        : `Add a ${neededLabel} to the offering with Edit offering first.`;
    } else if (instructor === LEGACY) e.instructor = `Choose one of the offering's ${INSTRUCTOR_KIND_PLURALS[neededKind].toLowerCase()}.`;
    if (required && meetings.length !== required) {
      e.meetingCount = `${SLOT_TYPE_LABELS[type]} groups of ${course.code} meet exactly ${required} time${required === 1 ? '' : 's'} a week.`;
    }
    if (!Object.keys(e.meetings).length) delete e.meetings;
    return e;
  };

  const buildBody = () => {
    const meetingList = meetings.map(({ day, startTime, endTime, room }) => ({ day, startTime, endTime, room: room.trim() }));
    if (!editing) {
      return {
        type,
        capacity: Number(capacity),
        meetings: meetingList,
        ...(groupNumber !== '' ? { groupNumber: Number(groupNumber) } : {}),
        ...(label.trim() ? { label: label.trim() } : {}),
        ...(cohort ? { ...parseCohortKey(cohort), studyGroup: Number(studyGroup) } : {}),
        instructor: instructorRef(instructor),
      };
    }
    // Only what changed, so untouched meetings are not re-checked against students' timetables.
    const body = {};
    if (Number(groupNumber) !== slot.groupNumber) body.groupNumber = Number(groupNumber);
    if (label.trim() !== (slot.label ?? '')) body.label = label.trim();
    if (Number(capacity) !== slot.capacity) body.capacity = Number(capacity);
    if (instructor !== originalInstructor) body.instructor = instructorRef(instructor);
    if (!sameMeetings(meetings, slot.meetings)) body.meetings = meetingList;
    // The tag is sent whole: all three fields, or all null to untag.
    if (cohort !== cohortKey(slot) || (cohort && Number(studyGroup) !== slot.studyGroup)) {
      Object.assign(body, cohort
        ? { ...parseCohortKey(cohort), studyGroup: Number(studyGroup) }
        : { major: null, semester: null, studyGroup: null });
    }
    return body;
  };

  const submit = async () => {
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;
    const body = buildBody();
    if (editing && !Object.keys(body).length) { onClose(); return; }

    setSaving(true);
    setProblem(null);
    try {
      const { message } = editing
        ? await courseOfferingApi.updateSlot(offering._id, slot._id, body)
        : await courseOfferingApi.addSlot(offering._id, body);
      await onSaved(message); // resolves once the page shows the saved data
    } catch (err) {
      setProblem(toProblem(err, 'Could not save the slot.'));
      setSaving(false);
      onError?.(); // the page may be out of date (e.g. another admin changed it): refresh it
    }
  };

  return (
    <Dialog
      open
      title={editing ? `Edit ${slotName(slot)}` : `Add a slot to ${offering.courseCode}`}
      description={editing
        ? 'Changes are checked against room and instructor bookings, and against the timetables of students assigned to this group.'
        : 'A new group starts with no assigned students. Its room and instructor must be free at every meeting time.'}
      size="xl"
      busy={saving}
      onClose={onClose}
      onSubmit={submit}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" loading={saving} loadingText="Saving...">{editing ? 'Save changes' : 'Add slot'}</Button>
        </>
      )}
    >
      <ProblemAlert problem={problem} />

      <fieldset>
        <legend className={labelClass}>Slot type</legend>
        {editing ? (
          <p className="mt-2 text-sm text-gray-500">
            {SLOT_TYPE_LABELS[type]} (a slot&apos;s type cannot change; delete it and add a new one instead)
          </p>
        ) : (
          <div className="mt-2 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Slot type">
            {SLOT_TYPES.map((t) => {
              const hours = course.contactHours?.[t] || 0;
              const allowed = allowedTypes.includes(t); // English / German courses: tutorials only
              const active = type === t;
              return (
                <label
                  key={t}
                  className={`flex flex-col items-center rounded-xl border px-3 py-2.5 text-center transition-colors focus-within:ring-2 focus-within:ring-indigo-500 ${
                    !allowed ? 'cursor-not-allowed border-gray-100 bg-gray-50 text-gray-400'
                      : active ? 'cursor-pointer border-indigo-600 bg-indigo-50 text-indigo-700' : 'cursor-pointer border-gray-200 text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  <input type="radio" name="slot-type" value={t} checked={active} disabled={!allowed} onChange={() => changeType(t)} className="sr-only" />
                  <span className="text-sm font-semibold">{SLOT_TYPE_LABELS[t]}</span>
                  <span className="text-xs">{!hours ? 'No hours' : allowed ? `${hours} h / week` : 'Tutorials only'}</span>
                </label>
              );
            })}
          </div>
        )}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <label htmlFor="slot-group" className={labelClass}>{SLOT_TYPE_LABELS[type]} number</label>
          <input
            id="slot-group"
            type="number"
            min="1"
            inputMode="numeric"
            value={groupNumber}
            onChange={(e) => setGroupNumber(e.target.value)}
            placeholder={editing ? '' : `Next free: ${nextGroup}`}
            aria-invalid={Boolean(errors.groupNumber)}
            className={inputClass(errors.groupNumber)}
          />
          <p className={`text-sm ${errors.groupNumber ? 'text-red-600' : 'text-gray-500'}`}>
            {errors.groupNumber || (editing
              ? `Must be unique among this course's ${type}s${cohort ? ` for ${cohort}` : ''}.`
              : 'Leave empty to use the next free number.')}
          </p>
        </div>
        <div className="space-y-2">
          <label htmlFor="slot-label" className={labelClass}>Display label <span className="font-normal text-gray-400">(optional)</span></label>
          <input id="slot-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. T07" className={inputClass()} />
          <p className="text-sm text-gray-500">Shown instead of &quot;{SLOT_TYPE_LABELS[type]} {groupNumber || nextGroup}&quot;.</p>
        </div>
        <div className="space-y-2">
          <label htmlFor="slot-capacity" className={labelClass}>Maximum capacity</label>
          <input
            id="slot-capacity"
            type="number"
            min={Math.max(1, assigned)}
            inputMode="numeric"
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
            placeholder="e.g. 30"
            aria-invalid={Boolean(errors.capacity)}
            className={inputClass(errors.capacity)}
          />
          <p className={`text-sm ${errors.capacity ? 'text-red-600' : 'text-gray-500'}`}>
            {errors.capacity || (editing ? `${assigned} student${assigned === 1 ? ' is' : 's are'} assigned to this group.` : 'Remaining capacity is calculated from this.')}
          </p>
        </div>
        <div className="space-y-2">
          <label htmlFor="slot-instructor" className={labelClass}>
            Instructor <span className="font-normal text-gray-400">({neededLabel})</span>
          </label>
          <select
            id="slot-instructor"
            value={instructor}
            onChange={(e) => setInstructor(e.target.value)}
            aria-invalid={Boolean(errors.instructor)}
            className={inputClass(errors.instructor)}
          >
            <option value="" disabled>{`Choose a ${neededLabel}`}</option>
            {eligible.map((ins) => (
              <option key={instructorValue(ins)} value={instructorValue(ins)}>
                {ins.fullName}{ins.email ? ` (${ins.email})` : ''}
              </option>
            ))}
            {originalInstructor === LEGACY && (
              <option value={LEGACY}>{slot.instructor.fullName} (not one of this offering&apos;s {INSTRUCTOR_KIND_PLURALS[neededKind].toLowerCase()})</option>
            )}
          </select>
          <p className={`text-sm ${errors.instructor ? 'text-red-600' : 'text-gray-500'}`}>
            {errors.instructor
              || (!eligible.length && `Add a ${neededLabel} with Edit offering first; ${SLOT_TYPE_LABELS[type].toLowerCase()}s are taught by ${neededKind === 'doctor' ? 'doctors' : 'TAs'} only.`)
              || `${SLOT_TYPE_LABELS[type]}s are taught by the offering's ${neededKind === 'doctor' ? 'doctors' : 'TAs'}. Used to check for double-bookings.`}
          </p>
        </div>
      </div>

      <fieldset className="space-y-3 rounded-xl border border-gray-200 p-4">
        <legend className={`${labelClass} px-1`}>Study group <span className="font-normal text-gray-400">(for schedule templates)</span></legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <label htmlFor="slot-cohort" className={labelClass}>Major and semester</label>
            <select
              id="slot-cohort"
              value={cohort}
              onChange={(e) => { setCohort(e.target.value); if (!e.target.value) setStudyGroup(''); }}
              className={inputClass()}
            >
              <option value="">No study group</option>
              {cohorts.map((c) => <option key={cohortKey(c)} value={cohortKey(c)}>{cohortKey(c)}</option>)}
            </select>
            <p className="text-sm text-gray-500">
              {cohorts.length ? 'From the offering\'s eligible groups.' : 'Add a CS or DMET eligible group to the offering first.'}
            </p>
          </div>
          <div className="space-y-2">
            <label htmlFor="slot-study-group" className={labelClass}>Study group number</label>
            <input
              id="slot-study-group"
              type="number"
              min="1"
              inputMode="numeric"
              value={studyGroup}
              onChange={(e) => setStudyGroup(e.target.value)}
              disabled={!cohort}
              placeholder={cohort ? 'e.g. 1' : 'Choose a major and semester first'}
              aria-invalid={Boolean(errors.studyGroup)}
              className={inputClass(errors.studyGroup)}
            />
            <p className={`text-sm ${errors.studyGroup ? 'text-red-600' : 'text-gray-500'}`}>
              {errors.studyGroup || (type === 'lecture'
                ? 'The study group whose students attend this lecture.'
                : `${SLOT_TYPE_LABELS[type]} numbers run on across ${cohort || 'the major and semester'}'s groups; ${SLOT_TYPE_LABELS[type]} N must be in the same group in every course${type === 'lab' ? ' (and as Tutorial N)' : ''}.`)}
            </p>
          </div>
        </div>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className={labelClass}>Weekly meetings</legend>
        {required > 0 && (
          <p className="-mt-1 flex items-start gap-2 text-sm text-gray-500">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
            {course.code} has {hoursText(course.contactHours[type])} of {type} a week, so each group meets {required} time{required === 1 ? '' : 's'}.
          </p>
        )}

        {meetings.map((m, i) => (
          <div key={m.key} className="rounded-xl border border-gray-200 bg-gray-50/60 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-gray-500">Meeting {i + 1}</span>
              <button
                type="button"
                onClick={() => setMeetings((rows) => rows.filter((r) => r.key !== m.key))}
                disabled={meetings.length === 1}
                aria-label={`Remove meeting ${i + 1}`}
                className={iconButtonClass('red')}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-1 grid gap-2 sm:grid-cols-2 lg:grid-cols-[1.1fr_1.5fr_1fr_1fr_1.2fr]">
              <select value={m.day} onChange={(e) => updateMeeting(m.key, { day: e.target.value })} aria-label={`Meeting ${i + 1} day`} className={inputClass(errors.meetings?.[m.key] && !m.day)}>
                <option value="">Day</option>
                {WEEK_DAYS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
              </select>
              {/* Picking a slot fills both times; editing a time by hand switches this back to "Custom time". */}
              <select
                value={timeSlotOf(m)}
                onChange={(e) => {
                  const picked = TIME_SLOTS.find((s) => s.value === e.target.value);
                  updateMeeting(m.key, picked
                    ? { startTime: picked.startTime, endTime: picked.endTime }
                    : { startTime: '', endTime: '' });
                }}
                aria-label={`Meeting ${i + 1} time slot`}
                className={inputClass()}
              >
                <option value="">Custom time</option>
                {TIME_SLOTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
              <input type="time" min={TEACHING_DAY.start} max={TEACHING_DAY.end} value={m.startTime} onChange={(e) => updateMeeting(m.key, { startTime: e.target.value })} aria-label={`Meeting ${i + 1} start time`} className={inputClass(errors.meetings?.[m.key] && !m.startTime)} />
              <input type="time" min={TEACHING_DAY.start} max={TEACHING_DAY.end} value={m.endTime} onChange={(e) => updateMeeting(m.key, { endTime: e.target.value })} aria-label={`Meeting ${i + 1} end time`} className={inputClass(errors.meetings?.[m.key] && !m.endTime)} />
              <input value={m.room} onChange={(e) => updateMeeting(m.key, { room: e.target.value })} placeholder="Room" aria-label={`Meeting ${i + 1} room`} className={inputClass(errors.meetings?.[m.key] && !m.room.trim())} />
            </div>
            {errors.meetings?.[m.key] && <p className="mt-2 text-sm text-red-600">{errors.meetings[m.key]}</p>}
          </div>
        ))}

        {errors.meetingCount && <p className="text-sm text-red-600">{errors.meetingCount}</p>}
        <button type="button" onClick={() => setMeetings((rows) => [...rows, meetingRow()])} className={linkButtonClass}>
          <Plus className="h-4 w-4" />
          Add meeting
        </button>
      </fieldset>
    </Dialog>
  );
}
