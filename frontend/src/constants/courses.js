// Course catalogue values. Must match backend/src/constants/index.js (COURSE_TYPES, DISCIPLINES, SEASONS,
// FACULTIES) and the majors accepted by courseController.js (CS, DMET, ALL).
export const COURSE_TYPE_LABELS = Object.freeze({ core: 'Core', elective: 'Elective', huma: 'Humanities' });
export const COURSE_TYPE_COLORS = Object.freeze({ core: 'indigo', elective: 'violet', huma: 'amber' }); // Badge colours

export const MAJOR_LABELS = Object.freeze({ CS: 'CS', DMET: 'DMET', ALL: 'All majors' }); // ALL = common to both

export const SEASON_LABELS = Object.freeze({ winter: 'Winter', spring: 'Spring', summer: 'Summer' });

export const DISCIPLINE_LABELS = Object.freeze({
  cs: 'Computer Science', media: 'Media', math: 'Mathematics', physics: 'Physics', chemistry: 'Chemistry',
  electronics: 'Electronics', communication: 'Communication', engineering: 'Engineering', english: 'English',
  german: 'German', management: 'Management', seminar: 'Seminar', project: 'Project', other: 'Other',
});

export const FACULTY_LABELS = Object.freeze({ MET: 'MET' });

export const SEMESTERS = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]); // the programme has 10 semesters; backend allows 1-10

// { core: 'Core', ... } -> [{ value: 'core', label: 'Core' }, ...] for SelectField.
export const toOptions = (labels) => Object.entries(labels).map(([value, label]) => ({ value, label }));

// Same rule as the backend: "csen301" / " CSEN  301 " -> "CSEN 301".
export function normalizeCourseCode(code) {
  const collapsed = code.trim().replace(/\s+/g, ' ');
  const m = collapsed.match(/^([A-Za-z]+)\s*(\d+[A-Za-z]?)$/);
  return m ? `${m[1]} ${m[2]}` : collapsed;
}
