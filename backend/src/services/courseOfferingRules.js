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

/** "sat", "Saturday", "SAT" -> "SAT". Returns null when not a week day. */
export function normalizeDay(value) {
  const day = String(value ?? '').trim().slice(0, 3).toUpperCase();
  return E.WEEK_DAYS.includes(day) ? day : null;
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
 * Same instructor = same email (every offering instructor has one). Older records without an email
 * fall back to the user account, then to the name without titles. Returns null when there is no instructor.
 */
export function instructorKey(instructor) {
  const email = normalizeEmail(instructor?.email);
  if (email) return `email:${email}`;
  if (instructor?.user) return `user:${String(instructor.user)}`;
  const name = personNameKey(instructor?.fullName);
  return name ? `name:${name}` : null;
}

/**
 * The offering instructor a slot instructor refers to (Req 25: only the offering's instructors teach its slots).
 * Matches by email, else account, else name without titles (only when exactly one instructor has that name).
 */
export function matchInstructor(offeringInstructors, ref) {
  const list = offeringInstructors || [];
  const email = normalizeEmail(ref?.email);
  if (email) return list.find((i) => normalizeEmail(i.email) === email) || null;
  if (ref?.user) return list.find((i) => i.user && String(i.user) === String(ref.user)) || null;
  const name = personNameKey(ref?.fullName);
  if (!name) return null;
  const hits = list.filter((i) => personNameKey(i.fullName) === name);
  return hits.length === 1 ? hits[0] : null;
}

/**
 * Req 22, 25: the email identifies an instructor across all offerings.
 *   entries: this offering's instructors [{ fullName, email, user?, differentPerson? }]
 *   known:   instructors of the other offerings [{ fullName, email }], most recently updated first
 * - A known email keeps its known name ("Dr Karim ahmed" becomes the stored "Karim Ahmed"); a different
 *   name with that email is refused.
 * - A new email whose name already belongs to someone else needs differentPerson: true, so a typo in the
 *   email does not silently create a second "Karim Ahmed".
 * Returns { instructors (without differentPerson), problems: [{ type, email, fullName, existing, message }] }.
 */
export function reconcileInstructors(entries, known) {
  const byEmail = new Map();
  const byName = new Map();
  (known || []).forEach((k) => {
    const email = normalizeEmail(k.email);
    if (!email || byEmail.has(email)) return;
    byEmail.set(email, k);
    const name = personNameKey(k.fullName);
    byName.set(name, [...(byName.get(name) || []), k]);
  });

  const problems = [];
  const instructors = entries.map(({ differentPerson, ...entry }) => {
    const email = normalizeEmail(entry.email);
    const existing = byEmail.get(email);
    if (existing) {
      if (personNameKey(existing.fullName) !== personNameKey(entry.fullName)) {
        problems.push({
          type: 'email_taken',
          email,
          fullName: entry.fullName,
          existing: [{ fullName: existing.fullName, email }],
          message: `${email} already belongs to ${existing.fullName}; use that name, or a different email for ${entry.fullName}`,
        });
      }
      return { ...entry, fullName: existing.fullName };
    }
    const sameName = byName.get(personNameKey(entry.fullName)) || [];
    if (sameName.length && !differentPerson) {
      const who = sameName.map((k) => `${k.fullName} (${normalizeEmail(k.email)})`).join(', ');
      problems.push({
        type: 'same_name',
        email,
        fullName: entry.fullName,
        existing: sameName.map((k) => ({ fullName: k.fullName, email: normalizeEmail(k.email) })),
        message: `${entry.fullName} <${email}> has the same name as ${who}; use their email if it is the same person, or confirm it is a different person`,
      });
    }
    return entry;
  });
  return { instructors, problems };
}

/**
 * Req 22, 25, 27: instructor rules an offering must meet before it is published. At least one instructor,
 * each with an email, and every slot taught by one of them. Returns the problems (empty = fine).
 */
export function instructorProblems(courseCode, offeringInstructors, sections) {
  const list = offeringInstructors || [];
  const problems = [];
  if (!list.length) problems.push(`${courseCode} has no instructors; add at least one`);
  list.filter((i) => !normalizeEmail(i.email)).forEach((i) => problems.push(`Instructor ${i.fullName} has no email`));
  (sections || []).forEach((s) => {
    if (instructorKey(s.instructor) && !matchInstructor(list, s.instructor)) {
      problems.push(`${sectionLabel(s, courseCode)} is taught by ${s.instructor.fullName || 'an instructor'}, who is not one of the offering's instructors`);
    }
  });
  return problems;
}

/**
 * Who teaches a slot, for instructor clash checks (Req 22, 24, 25). The slot's own instructor wins.
 * Otherwise an offering with exactly ONE instructor is taken to be the lecturer of its lecture groups.
 * Tutorials and labs (usually TAs, often in parallel) are only checked when they name an instructor.
 */
export function effectiveInstructor(section, offeringInstructors) {
  if (instructorKey(section.instructor)) return section.instructor;
  if (section.type === E.COMPONENT_TYPES.LECTURE && offeringInstructors?.length === 1) return offeringInstructors[0];
  return undefined;
}

/** Weekly meetings one group of `type` needs: 2 contact hours = 1 meeting, rounded up (same as Course.requiredMeetings). */
export function requiredMeetingCount(course, type) {
  return Math.ceil((course?.contactHours?.[type] || 0) / 2);
}

/**
 * Req 22 + curriculum "2 hours = 1 session": a group must meet exactly as often as its course needs,
 * and a course cannot have groups of a type it has no hours for. Returns the problem, or null.
 */
export function meetingCountProblem(course, section) {
  const required = requiredMeetingCount(course, section.type);
  const count = section.meetings?.length || 0;
  if (!required) return `${course.code} has no ${section.type} hours, so it cannot have ${section.type} groups`;
  if (count !== required) {
    return `${sectionLabel(section, course.code)} needs exactly ${required} meeting${required === 1 ? '' : 's'} a week `
      + `(${course.contactHours[section.type]} ${section.type} hours) but has ${count}`;
  }
  return null;
}

/** "CSEN 301 Lecture 1", or "CSEN 301 T07" when the slot has a display label. */
export function sectionLabel(section, courseCode) {
  const name = section.label || `${TYPE_LABELS[section.type] || section.type} ${section.groupNumber}`;
  return courseCode ? `${courseCode} ${name}` : name;
}

/** Sorts slots lecture -> tutorial -> lab, then by group number (a copy; input untouched). */
export function sortSections(sections) {
  return [...sections].sort((a, b) => (TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type))
    || (a.groupNumber - b.groupNumber));
}

/**
 * Validates and normalizes a slot's weekly meetings. Throws 400 with every problem listed.
 * Accepts { day, startTime: "08:15", endTime: "09:45", room } or startMinute / endMinute numbers.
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
    if (!day) problems.push(`Meeting ${n}: day must be one of ${E.WEEK_DAYS.join(', ')}`);
    if (Number.isNaN(startMinute) || startMinute < 0 || startMinute > 1439) problems.push(`Meeting ${n}: start time must look like 08:15`);
    if (Number.isNaN(endMinute) || endMinute < 1 || endMinute > 1440) problems.push(`Meeting ${n}: end time must look like 09:45`);
    else if (!Number.isNaN(startMinute) && endMinute <= startMinute) problems.push(`Meeting ${n}: end time must be after the start time`);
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
