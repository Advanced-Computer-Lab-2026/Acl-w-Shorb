// Reqs 28, 29: the coordinator's section choices for a template, and the checks shown while choosing.
// The backend runs the same checks on save (services/scheduleGroupService.js); these only give
// feedback before anything is sent.
//   courses   = builder `courses`: [{ course: { id, code, name, creditHours }, requiredComponents, sections: { lecture: [..], tutorial: [..], lab: [..] } }]
//   selection = { [courseId]: { lecture: sectionId | '', tutorial: ..., lab: ... } }

export const COMPONENTS = Object.freeze(['lecture', 'tutorial', 'lab']);
const DAY_SHORT = {
  SAT: 'Sat', SUN: 'Sun', MON: 'Mon', TUE: 'Tue', WED: 'Wed', THU: 'Thu', FRI: 'Fri',
};

const blankPick = () => ({ lecture: '', tutorial: '', lab: '' });

/** No sections chosen yet, one row per course. */
export function emptySelection(courses) {
  return Object.fromEntries(courses.map((c) => [c.course.id, blankPick()]));
}

/** The choices already saved in a template (Req 29), for courses still in the builder's list. */
export function selectionFromTemplate(courses, template) {
  const selection = emptySelection(courses);
  (template?.entries || []).forEach((entry) => {
    if (!selection[entry.course.id]) return; // course no longer offered: the backend reports it
    COMPONENTS.forEach((type) => { selection[entry.course.id][type] = entry.sections?.[type]?.id || ''; });
  });
  return selection;
}

/** Every chosen section with its course: [{ course, type, section }]. */
export function chosenSections(courses, selection) {
  return courses.flatMap(({ course, sections }) => COMPONENTS
    .map((type) => {
      const id = selection[course.id]?.[type];
      const section = id && (sections[type] || []).find((s) => s.id === id);
      return section ? { course, type, section } : null;
    })
    .filter(Boolean));
}

/** The API's `entries`: one per course that has at least one section chosen. */
export function toEntries(courses, selection) {
  return courses
    .filter(({ course }) => COMPONENTS.some((type) => selection[course.id]?.[type]))
    .map(({ course }) => ({
      course: course.id,
      sections: Object.fromEntries(COMPONENTS.map((type) => [type, selection[course.id][type] || null])),
    }));
}

/** Required lecture / tutorial / lab slots not chosen yet: [{ course, type }]. Allowed in a draft only. */
export function missingPicks(courses, selection) {
  return courses.flatMap(({ course, requiredComponents }) => requiredComponents
    .filter((type) => !selection[course.id]?.[type])
    .map((type) => ({ course, type })));
}

const overlap = (a, b) => a.day === b.day && a.startMinute < b.endMinute && b.startMinute < a.endMinute;
const describe = (m) => `${DAY_SHORT[m.day] || m.day} ${m.startTime}-${m.endTime}`;
const name = ({ course, section }) => `${course.code} ${section.label}`;

/** Chosen sections that meet at the same time: [{ message, sectionIds }]. A template must have none. */
export function findClashes(chosen) {
  const clashes = [];
  for (let i = 0; i < chosen.length; i += 1) {
    for (let j = i + 1; j < chosen.length; j += 1) {
      const meeting = chosen[i].section.meetings.find((a) => chosen[j].section.meetings.some((b) => overlap(a, b)));
      if (meeting) {
        clashes.push({
          message: `${name(chosen[i])} clashes with ${name(chosen[j])} (${describe(meeting)})`,
          sectionIds: [chosen[i].section.id, chosen[j].section.id],
        });
      }
    }
  }
  return clashes;
}

/** Events for the shared ScheduleGrid (same shape as the student schedule's `events`). */
export function toGridEvents(chosen) {
  return chosen.flatMap(({ course, type, section }) => section.meetings.map((m) => ({
    courseCode: course.code,
    courseName: course.name,
    type,
    slotLabel: section.label,
    day: m.day,
    startTime: m.startTime,
    endTime: m.endTime,
    room: m.room,
    creditHours: course.creditHours,
    instructors: [],
    sectionInstructor: section.instructor ? { fullName: section.instructor } : null,
  })));
}

/** Template timetable (saved `entries`) as builder-shaped rows, so a template can be shown without the builder. */
export function entriesAsChosen(entries) {
  return (entries || []).flatMap((entry) => COMPONENTS
    .filter((type) => entry.sections?.[type])
    .map((type) => ({ course: entry.course, type, section: entry.sections[type] })));
}

/** "Sun 08:15-09:45 · H3" for every meeting of a section. */
export const meetingsText = (section) => section.meetings.map((m) => `${describe(m)}${m.room ? ` · ${m.room}` : ''}`).join(', ');
