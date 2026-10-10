// Reqs 28-30: helpers for showing a template's timetables. A template is one study group; it has one
// timetable per tutorial (the group's lectures + that tutorial number in every course). The backend
// builds and checks them (services/scheduleGroupService.js); these only shape them for the pages.
//   tutorial = { number, seatsLeft, courses: [{ course, sections: { lecture, tutorial, lab } }] }

export const COMPONENTS = Object.freeze(['lecture', 'tutorial', 'lab']);
const DAY_SHORT = {
  SAT: 'Sat', SUN: 'Sun', MON: 'Mon', TUE: 'Tue', WED: 'Wed', THU: 'Thu', FRI: 'Fri',
};

/** "Tutorial 3", or "Timetable" for a template made before tutorials existed. */
export const tutorialName = (number) => (number ? `Tutorial ${number}` : 'Timetable');

/** "Tutorials 1-3", "Tutorials 1, 3, 4", "Tutorial 7" or "No tutorials yet". */
export function tutorialRange(numbers = []) {
  const list = [...numbers].sort((a, b) => a - b);
  if (!list.length) return 'No tutorials yet';
  if (list.length === 1) return `Tutorial ${list[0]}`;
  const consecutive = list.every((n, i) => i === 0 || n === list[i - 1] + 1);
  return `Tutorials ${consecutive ? `${list[0]}–${list[list.length - 1]}` : list.join(', ')}`;
}

/** One tutorial's slots as rows [{ course, type, section }] (what toGridEvents takes). */
export function tutorialAsChosen(tutorial) {
  return (tutorial?.courses || []).flatMap(({ course, sections }) => COMPONENTS
    .filter((type) => sections?.[type])
    .map((type) => ({ course, type, section: sections[type] })));
}

const describe = (m) => `${DAY_SHORT[m.day] || m.day} ${m.startTime}-${m.endTime}`;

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

/** "Sun 08:15-09:45 · H3" for every meeting of a section. */
export const meetingsText = (section) => section.meetings.map((m) => `${describe(m)}${m.room ? ` · ${m.room}` : ''}`).join(', ');
