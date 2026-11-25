/**
 * Pure rules for course offerings and their lecture / tutorial / lab slots (Reqs 22–27).
 * No database access here, so the rules are unit-tested and reusable by duplication (Req 24),
 * slot assignment (Req 75–78) and schedule validation (Req 79).
 * A "slot" is a Section document; a section can meet more than once a week (meetings[]).
 */
import * as E from '../constants/index.js';
import httpError from '../utils/httpError.js';
import { meetingsOverlap, describeMeeting } from '../utils/timetable.js';

const TYPE_LABELS = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
const TYPE_ORDER = E.values(E.COMPONENT_TYPES); // lecture, tutorial, lab

/**
 * An ended term is history: its offerings and slots are what past schedules (Req 31) show, so they
 * are frozen. Same convention as AcademicTerm's deadline methods: open while now <= termEnd.
 */
export function isTermEnded(term, now = new Date()) {
  return Boolean(term?.termEnd) && now > new Date(term.termEnd);
}

/** "08:15" or 495 -> 495 (minutes since midnight). Returns NaN when invalid. */
export function parseTime(value) {
  if (typeof value === 'number') return Number.isInteger(value) ? value : NaN;
  const m = String(value ?? '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return NaN;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 24 || min > 59 || (h === 24 && min > 0)) return NaN;
  return h * 60 + min;
}

/** "sat", "Saturday", "SAT" -> "SAT". Returns null when not a teaching day (Friday included). */
export function normalizeDay(value) {
  const day = String(value ?? '').trim().slice(0, 3).toUpperCase();
  return E.TEACHING_DAYS.includes(day) ? day : null;
}

/** Room key used for clash checks: "c7.201 " and "C7.201" are the same room. */
export function roomKey(room) {
  return String(room ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
}

// Academic / courtesy titles ignored when comparing names: "Dr Karim Ahmed" = "Karim Ahmed".
// A title must end in "." or a space, so names like "Drake" are left alone.
const NAME_TITLES = /^(?:(?:dr|prof|professor|assoc|associate|asst|assistant|eng|mr|mrs|ms|miss)(?:\.\s*|\s+))+/i;

/** "  Dr.  Karim   AHMED " -> "karim ahmed": the form used to compare instructor names (Req 22, 25). */
export function personNameKey(name) {
  const clean = String(name ?? '').trim().replace(/\s+/g, ' ');
  return (clean.replace(NAME_TITLES, '') || clean).toLowerCase();
}

export const normalizeEmail = (email) => String(email ?? '').trim().toLowerCase();

/**
 * Same instructor = same email (every doctor / TA has a unique one). Records without an email fall back
 * to the instructor record, then the legacy user account, then the name without titles.
 * Returns null when there is no instructor.
 */
export function instructorKey(instructor) {
  const email = normalizeEmail(instructor?.email);
  if (email) return `email:${email}`;
  if (instructor?.instructorId) return `instructor:${String(instructor.instructorId)}`;
  if (instructor?.user) return `user:${String(instructor.user)}`;
  const name = personNameKey(instructor?.fullName);
  return name ? `name:${name}` : null;
}

/**
 * The offering instructor a slot instructor refers to (Req 25: only the offering's instructors teach its slots).
 * Matches by instructor record, else email, else legacy account, else name without titles
 * (only when exactly one instructor has that name).
 */
export function matchInstructor(offeringInstructors, ref) {
  const list = offeringInstructors || [];
  if (ref?.instructorId) return list.find((i) => i.instructorId && String(i.instructorId) === String(ref.instructorId)) || null;
  const email = normalizeEmail(ref?.email);
  if (email) return list.find((i) => normalizeEmail(i.email) === email) || null;
  if (ref?.user) return list.find((i) => i.user && String(i.user) === String(ref.user)) || null;
  const name = personNameKey(ref?.fullName);
  if (!name) return null;
  const hits = list.filter((i) => personNameKey(i.fullName) === name);
  return hits.length === 1 ? hits[0] : null;
}

/**
 * Req 25: the slots whose instructor is one of the offering's instructors now (`before`) but not in the new list
 * (`after`), i.e. the slots that would be left with someone who no longer teaches the offering.
 */
export function slotsLosingTheirInstructor(sections, before, after) {
  return (sections || []).filter((s) => instructorKey(s.instructor)
    && matchInstructor(before, s.instructor) && !matchInstructor(after, s.instructor));
}

const KIND_LABELS = { doctor: 'a doctor', ta: 'a TA' };
const TYPE_PLURALS = { lecture: 'lectures', tutorial: 'tutorials', lab: 'labs' };

/** Req 22, 25: the instructor kind a slot type needs: lectures -> doctor, tutorials and labs -> TA. */
export function instructorKindFor(type) {
  return E.INSTRUCTOR_KIND_FOR_SLOT[type];
}

/** Why `instructor` cannot teach a slot of `type` (wrong kind), or null. */
export function instructorKindProblem(type, instructor) {
  const needed = instructorKindFor(type);
  if (!needed || instructor?.kind === needed) return null;
  return `${instructor?.fullName || 'This instructor'} is not ${KIND_LABELS[needed]}; `
    + `${TYPE_PLURALS[type] || type} must be taught by ${KIND_LABELS[needed]}`;
}

/**
 * Req 22, 25, 27: instructor rules an offering must meet before it is published. At least one instructor,
 * each a doctor or TA (older records named staff accounts or free text), and every slot taught by one of
 * them of the right kind: a doctor for lectures, a TA for tutorials and labs. Returns the problems (empty = fine).
 */
export function instructorProblems(courseCode, offeringInstructors, sections) {
  const list = offeringInstructors || [];
  const problems = [];
  if (!list.length) problems.push(`${courseCode} has no instructors; add at least one`);
  list.filter((i) => !i.instructorId).forEach((i) => problems.push(`Instructor ${i.fullName} is not a doctor or TA; replace them with one`));
  (sections || []).forEach((s) => {
    const label = sectionLabel(s, courseCode);
    if (!instructorKey(s.instructor)) {
      problems.push(`${label} has no instructor`);
      return;
    }
    const match = matchInstructor(list, s.instructor);
    if (!match) {
      problems.push(`${label} is taught by ${s.instructor.fullName || 'an instructor'}, who is not one of the offering's instructors`);
      return;
    }
    // Legacy instructors are already reported above; only doctors / TAs have a kind to check.
    const kindProblem = match.instructorId ? instructorKindProblem(s.type, match) : null;
    if (kindProblem) problems.push(`${label}: ${kindProblem}`);
  });
  return problems;
}

/**
 * Who teaches a slot, for instructor clash checks (Req 22, 24, 25). The slot's own instructor wins.
 * Otherwise (older slots without one) an offering with exactly ONE doctor is taken to be the lecturer of
 * its lecture groups. Tutorials and labs (TAs, often in parallel) are only checked when they name one.
 */
export function effectiveInstructor(section, offeringInstructors) {
  if (instructorKey(section.instructor)) return section.instructor;
  if (section.type !== E.COMPONENT_TYPES.LECTURE) return undefined;
  const list = offeringInstructors || [];
  const doctors = list.filter((i) => i.kind === E.INSTRUCTOR_KINDS.DOCTOR);
  if (doctors.length === 1) return doctors[0];
  // Legacy offerings (instructors without a kind) keep the old rule: a sole instructor lectures.
  if (!doctors.length && list.length === 1 && !list[0].kind) return list[0];
  return undefined;
}

/** Weekly meetings one group of `type` needs: 2 contact hours = 1 meeting, rounded up (same as Course.requiredMeetings). */
export function requiredMeetingCount(course, type) {
  return Math.ceil((course?.contactHours?.[type] || 0) / 2);
}

/** English and German courses are taught in tutorials only (no lectures or labs). */
export function isTutorialOnlyCourse(course) {
  return E.TUTORIAL_ONLY_DISCIPLINES.includes(course?.discipline);
}

/** Catalogue problem for an English / German course that still lists lecture or lab hours, or null. */
export function tutorialOnlyProblem(course) {
  if (!isTutorialOnlyCourse(course)) return null;
  const c = course.contactHours || {};
  if (!(c.lecture || 0) && !(c.lab || 0)) return null;
  return `${course.code} is an English / German course, which is taught in tutorials only; `
    + 'move its lecture and lab hours to tutorial hours in the course catalogue';
}

/**
 * Req 22 + curriculum "2 hours = 1 session": a group must meet exactly as often as its course needs,
 * and a course cannot have groups of a type it has no hours for. English and German courses only
 * have tutorial groups. Returns the problem, or null.
 */
export function meetingCountProblem(course, section) {
  if (isTutorialOnlyCourse(course) && section.type !== E.COMPONENT_TYPES.TUTORIAL) {
    return `${course.code} is an English / German course, which only has tutorial groups (no ${TYPE_PLURALS[section.type] || section.type})`;
  }
  const required = requiredMeetingCount(course, section.type);
  const count = section.meetings?.length || 0;
  if (!required) return `${course.code} has no ${section.type} hours, so it cannot have ${section.type} groups`;
  if (count !== required) {
    return `${sectionLabel(section, course.code)} needs exactly ${required} meeting${required === 1 ? '' : 's'} a week `
      + `(${course.contactHours[section.type]} ${section.type} hours) but has ${count}`;
  }
  return null;
}

/**
 * "CSEN 301 Lecture 1", or "CSEN 301 T07" when the slot has a display label. A slot tagged with a
 * study group names its cohort, since CS 5 and DMET 5 can both have a Tutorial 1: "Tutorial 1 (CS 5)".
 */
export function sectionLabel(section, courseCode) {
  const cohort = section.label ? '' : slotCohortName(section);
  const name = section.label || `${TYPE_LABELS[section.type] || section.type} ${section.groupNumber}${cohort ? ` (${cohort})` : ''}`;
  return courseCode ? `${courseCode} ${name}` : name;
}

/** Sorts slots lecture -> tutorial -> lab, then by cohort and group number (a copy; input untouched). */
export function sortSections(sections) {
  return [...sections].sort((a, b) => (TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type))
    || slotCohortName(a).localeCompare(slotCohortName(b))
    || (a.groupNumber - b.groupNumber));
}

const hhmm = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const TEACHING_DAY_TEXT = { start: hhmm(E.TEACHING_HOURS.START), end: hhmm(E.TEACHING_HOURS.END) };

/**
 * Validates and normalizes a slot's weekly meetings. Throws 400 with every problem listed.
 * Accepts { day, startTime: "08:15", endTime: "09:45", room } or startMinute / endMinute numbers.
 * Meetings must fall inside the teaching day, 08:15-17:15 (E.TEACHING_HOURS).
 */
export function parseMeetings(raw) {
  if (!Array.isArray(raw) || raw.length === 0) throw httpError(400, 'A slot needs at least one meeting (day, start time, end time and room)');
  const problems = [];
  const meetings = raw.map((m, i) => {
    const n = i + 1;
    const day = normalizeDay(m?.day);
    const startMinute = parseTime(m?.startTime ?? m?.startMinute);
    const endMinute = parseTime(m?.endTime ?? m?.endMinute);
    const room = String(m?.room ?? '').trim().replace(/\s+/g, ' ');
    if (!day) problems.push(`Meeting ${n}: day must be one of ${E.TEACHING_DAYS.join(', ')}`);
    if (Number.isNaN(startMinute) || startMinute < 0 || startMinute > 1439) problems.push(`Meeting ${n}: start time must look like 08:15`);
    if (Number.isNaN(endMinute) || endMinute < 1 || endMinute > 1440) problems.push(`Meeting ${n}: end time must look like 09:45`);
    else if (!Number.isNaN(startMinute) && endMinute <= startMinute) problems.push(`Meeting ${n}: end time must be after the start time`);
    else if (!Number.isNaN(startMinute) && (startMinute < E.TEACHING_HOURS.START || endMinute > E.TEACHING_HOURS.END)) {
      // Outside the teaching day the class would not appear on any timetable (e.g. a 17:30 start).
      problems.push(`Meeting ${n}: classes must start at ${TEACHING_DAY_TEXT.start} or later and end by ${TEACHING_DAY_TEXT.end}`);
    }
    if (!room) problems.push(`Meeting ${n}: room is required`);
    return { day, startMinute, endMinute, room };
  });
  if (problems.length) throw httpError(400, problems.join('; '), problems);

  // A slot's own meetings must not overlap each other.
  for (let i = 0; i < meetings.length; i += 1) {
    for (let j = i + 1; j < meetings.length; j += 1) {
      if (meetingsOverlap(meetings[i], meetings[j])) {
        problems.push(`Meetings ${i + 1} and ${j + 1} overlap (${describeMeeting(meetings[i])})`);
      }
    }
  }
  if (problems.length) throw httpError(400, problems.join('; '), problems);
  return meetings;
}

/** Validates the slot capacity: a whole number of at least 1. */
export function parseCapacity(value) {
  const capacity = Number(value);
  if (value === null || value === '' || !Number.isInteger(capacity) || capacity < 1) {
    throw httpError(400, 'Maximum capacity must be a whole number of at least 1');
  }
  return capacity;
}

/** Validates a slot type (lecture / tutorial / lab). */
export function parseSectionType(value) {
  const type = String(value ?? '').trim().toLowerCase();
  if (!TYPE_ORDER.includes(type)) throw httpError(400, `Slot type must be one of ${TYPE_ORDER.join(', ')}`);
  return type;
}

/** Validates an optional group number; undefined means "pick the next free number". */
export function parseGroupNumber(value) {
  if (value === undefined || value === null || value === '') return undefined;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw httpError(400, 'Group number must be a whole number of at least 1');
  return n;
}

/**
 * Validates eligible major/semester groups (Req 22) and removes duplicates.
 * Accepts [{ major: 'CS' | 'DMET' | 'UNDECLARED' | 'ALL', semester: 1–12 }].
 */
export function normalizeEligibleGroups(raw) {
  if (!Array.isArray(raw)) throw httpError(400, 'Eligible groups must be a list of { major, semester }');
  const seen = new Map();
  raw.forEach((g, i) => {
    const major = String(g?.major ?? '').trim().toUpperCase();
    const semester = Number(g?.semester);
    if (!E.PLACEMENT_MAJORS.includes(major)) {
      throw httpError(400, `Eligible group ${i + 1}: major must be one of ${E.PLACEMENT_MAJORS.join(', ')}`);
    }
    if (!Number.isInteger(semester) || semester < 1 || semester > 12) {
      throw httpError(400, `Eligible group ${i + 1}: semester must be a whole number from 1 to 12`);
    }
    seen.set(`${major}:${semester}`, { major, semester });
  });
  return [...seen.values()].sort((a, b) => a.major.localeCompare(b.major) || a.semester - b.semester);
}

/** Component types the course needs (from its contact hours) that have no slot yet (Req 27, 79). */
export function missingComponents(course, sections) {
  const c = course?.contactHours || {};
  const present = new Set((sections || []).map((s) => s.type));
  return TYPE_ORDER.filter((t) => (c[t] || 0) > 0 && !present.has(t));
}

/** Next free group number per type, e.g. { lecture: 2, tutorial: 5 }, given the existing slots. */
export function nextGroupNumbers(sections) {
  const next = {};
  TYPE_ORDER.forEach((t) => { next[t] = 1; });
  (sections || []).forEach((s) => { next[s.type] = Math.max(next[s.type] || 1, (s.groupNumber || 0) + 1); });
  return next;
}

/* ------------------------------------------------------------------ */
/* Study-group tags (Reqs 28-30)                                       */
/* ------------------------------------------------------------------ */
// A slot can be tagged with { major, semester, studyGroup }: the cohort and study group it is for.
// A study group (e.g. CS 5 Group 1) has its own lectures and several tutorials. Tutorial numbers
// run on across the cohort's groups (Group 1 = Tut 1-4, Group 2 = Tut 5-8), and Lab N belongs to
// the same group as Tut N. Schedule templates are built only from tagged slots.

const TAG_MAJORS = [E.MAJORS.CS, E.MAJORS.DMET];
export const STUDY_GROUP_FIELDS = ['major', 'semester', 'studyGroup'];

/** "CS 5" for a tagged slot, '' for an untagged one. */
export const slotCohortName = (s) => (s?.major ? `${s.major} ${s.semester}` : '');

/** "CS 5 Group 1" for a tagged slot, '' for an untagged one. */
export const slotStudyGroupName = (s) => (s?.major ? `${s.major} ${s.semester} Group ${s.studyGroup}` : '');

/** Slots with the same key share one number sequence: per type, per cohort (untagged slots share one). */
export const slotNumberKey = (s) => `${s.type}|${s.major || ''}|${s.semester || ''}`;

/** True when the offering's eligible groups include this major + semester ('ALL' covers CS and DMET). */
export const isEligibleCohort = (eligibleGroups, major, semester) => (eligibleGroups || [])
  .some((g) => g.semester === semester && (g.major === major || g.major === 'ALL'));

/** The cohorts an offering's slots may be tagged with, e.g. [{ major: 'CS', semester: 5 }], 'ALL' expanded. */
export function taggableCohorts(eligibleGroups) {
  const seen = new Map();
  (eligibleGroups || []).forEach((g) => {
    const majors = g.major === 'ALL' ? TAG_MAJORS : [g.major].filter((m) => TAG_MAJORS.includes(m));
    majors.forEach((major) => seen.set(`${major} ${g.semester}`, { major, semester: g.semester }));
  });
  return [...seen.values()].sort((a, b) => a.major.localeCompare(b.major) || a.semester - b.semester);
}

const isBlank = (v) => v === undefined || v === null || v === '';

/**
 * Reads a slot's study-group tag from { major, semester, studyGroup }: all three, or none (untagged).
 * Returns { major, semester, studyGroup } or null. The cohort must be one of the offering's eligible groups.
 */
export function parseStudyGroupTag(raw, eligibleGroups) {
  const given = STUDY_GROUP_FIELDS.filter((k) => !isBlank(raw?.[k]));
  if (!given.length) return null;
  if (given.length < STUDY_GROUP_FIELDS.length) {
    throw httpError(400, 'Choose the major, semester and study group together, or leave all three empty');
  }
  const major = String(raw.major).trim().toUpperCase();
  if (!TAG_MAJORS.includes(major)) throw httpError(400, `Major must be one of ${TAG_MAJORS.join(', ')}`);
  const semester = Number(raw.semester);
  if (!Number.isInteger(semester) || semester < 1 || semester > 12) throw httpError(400, 'Semester must be a whole number from 1 to 12');
  const studyGroup = Number(raw.studyGroup);
  if (!Number.isInteger(studyGroup) || studyGroup < 1) throw httpError(400, 'Study group must be a whole number of at least 1');
  if (!isEligibleCohort(eligibleGroups, major, semester)) {
    throw httpError(400, `${major} ${semester} is not one of this offering's eligible groups; add it to the offering first`);
  }
  return { major, semester, studyGroup };
}

/**
 * Tutorial / lab N must belong to one study group across the whole cohort (every course's Tut 3 of
 * CS 5 is in the same group), and Lab N goes with Tut N. `others`: tagged tutorial / lab slots of the
 * same term and cohort, each with `courseCode`. Returns a message, or null when consistent.
 */
export function tutorialGroupProblem(slot, others) {
  if (!slot.major || slot.type === E.COMPONENT_TYPES.LECTURE) return null;
  const clash = (others || []).find((o) => o.type !== E.COMPONENT_TYPES.LECTURE
    && String(o._id) !== String(slot._id)
    && o.major === slot.major && o.semester === slot.semester
    && o.groupNumber === slot.groupNumber && o.studyGroup !== slot.studyGroup);
  if (!clash) return null;
  const what = slot.type === E.COMPONENT_TYPES.LAB ? 'Lab' : 'Tutorial';
  return `${slot.major} ${slot.semester} ${what} ${slot.groupNumber} must be in Group ${clash.studyGroup}: `
    + `${clash.courseCode || 'another course'} ${TYPE_LABELS[clash.type]} ${clash.groupNumber} is in Group ${clash.studyGroup}`;
}

/**
 * Room and instructor double-bookings (Reqs 22, 24, 25).
 *   candidates: slots being created or changed
 *   existing:   other slots in the same term (a candidate's own old version is skipped by id)
 * Each slot: { id?, label, meetings, instructor? }. Candidates are also compared with each other.
 * Returns [{ type: 'room' | 'instructor', section, conflictingSection, message }].
 */
export function findResourceConflicts(candidates, existing) {
  const conflicts = [];
  const candidateIds = new Set(candidates.map((c) => c.id && String(c.id)).filter(Boolean));
  const others = existing.filter((s) => !candidateIds.has(String(s.id)));

  const compare = (a, b) => {
    const aInstructor = instructorKey(a.instructor);
    const sameInstructor = aInstructor && aInstructor === instructorKey(b.instructor);
    let roomHit = null;
    let instructorHit = null;
    a.meetings.forEach((ma) => b.meetings.forEach((mb) => {
      if (!meetingsOverlap(ma, mb)) return;
      if (!roomHit && roomKey(ma.room) === roomKey(mb.room)) roomHit = ma;
      if (!instructorHit && sameInstructor) instructorHit = ma;
    }));
    if (roomHit) {
      conflicts.push({
        type: 'room',
        section: a.id,
        conflictingSection: b.id,
        message: `Room ${roomHit.room} is already used by ${b.label} on ${describeMeeting(roomHit)} (${a.label})`,
      });
    }
    if (instructorHit) {
      conflicts.push({
        type: 'instructor',
        section: a.id,
        conflictingSection: b.id,
        message: `${a.instructor.fullName || 'The instructor'} already teaches ${b.label} on ${describeMeeting(instructorHit)} (${a.label})`,
      });
    }
  };

  candidates.forEach((a, i) => {
    others.forEach((b) => compare(a, b));
    candidates.slice(i + 1).forEach((b) => compare(a, b));
  });
  return conflicts;
}

/**
 * Clashes between a slot's (new) meetings and the other slots of one timetable
 * (a student's schedule or a standard schedule template). Returns the clashing slots' labels.
 */
export function findTimetableClashes(meetings, otherSections) {
  return otherSections
    .filter((s) => s.meetings.some((mb) => meetings.some((ma) => meetingsOverlap(ma, mb))))
    .map((s) => s.label);
}
