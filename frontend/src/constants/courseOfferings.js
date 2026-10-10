// Must match COMPONENT_TYPES, TEACHING_DAYS, PLACEMENT_MAJORS and PUBLICATION_STATUS in backend/src/constants/index.js.

export const SLOT_TYPES = Object.freeze(['lecture', 'tutorial', 'lab']);

export const SLOT_TYPE_LABELS = Object.freeze({ lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' });
export const SLOT_TYPE_PLURALS = Object.freeze({ lecture: 'Lectures', tutorial: 'Tutorials', lab: 'Labs' });

// Slot days: Saturday to Thursday. The backend rejects Friday slots.
export const WEEK_DAYS = Object.freeze([
  { value: 'SAT', label: 'Saturday', short: 'Sat' },
  { value: 'SUN', label: 'Sunday', short: 'Sun' },
  { value: 'MON', label: 'Monday', short: 'Mon' },
  { value: 'TUE', label: 'Tuesday', short: 'Tue' },
  { value: 'WED', label: 'Wednesday', short: 'Wed' },
  { value: 'THU', label: 'Thursday', short: 'Thu' },
]);
export const DAY_SHORT = Object.freeze({ ...Object.fromEntries(WEEK_DAYS.map((d) => [d.value, d.short])), FRI: 'Fri' });

export const ELIGIBLE_MAJORS = Object.freeze([
  { value: 'CS', label: 'CS' },
  { value: 'DMET', label: 'DMET' },
  { value: 'UNDECLARED', label: 'Undeclared' },
  { value: 'ALL', label: 'All majors' },
]);
export const MAJOR_LABELS = Object.freeze(Object.fromEntries(ELIGIBLE_MAJORS.map((m) => [m.value, m.label])));

export const SEMESTERS = Object.freeze(Array.from({ length: 12 }, (_, i) => i + 1));

export const OFFERING_STATUS = Object.freeze({ DRAFT: 'draft', PUBLISHED: 'published' });

/** Weekly meetings one group needs: 2 contact hours = 1 meeting, rounded up (same rule as the backend). */
export const requiredMeetings = (course, type) => Math.ceil((course?.contactHours?.[type] || 0) / 2);

/** English and German courses are taught in tutorials only (TUTORIAL_ONLY_DISCIPLINES in the backend). */
export const isTutorialOnly = (course) => ['english', 'german'].includes(course?.discipline);

/** Slot types the course has hours for (only tutorials for English / German courses). */
export const courseSlotTypes = (course) => SLOT_TYPES.filter((t) => (course?.contactHours?.[t] || 0) > 0
  && (!isTutorialOnly(course) || t === 'tutorial'));

// Must match INSTRUCTOR_KINDS / INSTRUCTOR_KIND_FOR_SLOT in the backend.
// Doctors teach lectures; TAs teach tutorials and labs.
export const INSTRUCTOR_KIND_FOR_SLOT = Object.freeze({ lecture: 'doctor', tutorial: 'ta', lab: 'ta' });
export const INSTRUCTOR_KIND_LABELS = Object.freeze({ doctor: 'Doctor', ta: 'TA' });
export const INSTRUCTOR_KIND_PLURALS = Object.freeze({ doctor: 'Doctors', ta: 'Teaching assistants' });

/** "Lecture 1", or the slot's own label such as "T07". */
export const slotName = (slot) => slot.label || `${SLOT_TYPE_LABELS[slot.type]} ${slot.groupNumber}`;

/** True when a custom label hides the slot's number (e.g. "T07" for Tutorial 7 shows it, "Morning group" does not). */
export const labelHidesNumber = (slot) => Boolean(slot.label) && Number(slot.label.match(/(\d+)\s*$/)?.[1]) !== slot.groupNumber;

/** Reqs 28-30: "CS 5 · Group 1" for a slot tagged with its study group, '' when untagged. */
export const studyGroupName = (slot) => (slot?.major ? `${slot.major} ${slot.semester} · Group ${slot.studyGroup}` : '');

/** "CS 5" -> { major, semester } and back, for the slot form's major + semester picker. */
export const cohortKey = (c) => (c?.major ? `${c.major} ${c.semester}` : '');
export const parseCohortKey = (key) => {
  const [major, semester] = String(key || '').split(' ');
  return major ? { major, semester: Number(semester) } : null;
};

export const groupLabel = (g) => (g.major === 'ALL' ? `All majors, sem ${g.semester}` : `${MAJOR_LABELS[g.major] || g.major} sem ${g.semester}`);

/** "1 hour" / "2 hours". */
export const hoursText = (n) => `${n} hour${n === 1 ? '' : 's'}`;
