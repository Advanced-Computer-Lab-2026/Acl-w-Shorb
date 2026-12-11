/**
 * Mock data for `npm run seed`, the team's one shared test database. Follows the "Evaluation DB" sheet:
 *   11 advising students, all CS + DMET courses, 10 electives,
 *   5 advisors in the advising system (+1 outside it), 1 coordinator, 1 administrator.
 * Courses come from the "MET and DMET Curriculum" sheet. People are fictional.
 *
 * Every document follows the app's rules (seed.js checks the offerings, templates and schedules
 * with the same rule functions the API uses), so nothing here should be rejected by the app.
 * Invalid input for "is it rejected?" tests belongs in the test itself, not in the seed.
 */
import { disciplineForCode } from '../constants/index.js';

/* ------------------------------------------------------------------ */
/* Academic term                                                       */
/* ------------------------------------------------------------------ */
export const currentTerm = {
  academicYear: '2026/2027',
  season: 'winter',
  termStart: new Date('2026-09-19'),
  termEnd: new Date('2027-01-31'),
  // Teaching starts as late as September allows and both deadlines are as late as the rules allow
  // (end of the 2nd teaching week, Req 16), so swaps (Req 35-39) and advising actions (Req 40, 57)
  // stay open for testing until 14 Oct 2026. To test "blocked after the deadline", move the deadline
  // earlier (it must stay on or after teaching start) on the admin terms page.
  teachingStart: new Date('2026-09-30'),
  teachingEnd: new Date('2027-01-07'),
  advisingDeadline: new Date('2026-10-14T23:59:59'),
  swapDeadline: new Date('2026-10-14T23:59:59'),
  installment: { label: 'Spring 2027 installment', dueDate: new Date('2027-02-01') },
  isCurrent: true,
};

/* ------------------------------------------------------------------ */
/* Courses                                                             */
/* Row: [code, name, lecture, tutorial, lab, creditHours, placements, prerequisites]
/* placements: 'ALL' = both majors, or 'CS' / 'DMET', each with its semester.
/* ------------------------------------------------------------------ */
const ALL = (semester) => [{ major: 'ALL', semester }];
const CS = (semester) => [{ major: 'CS', semester }];
const DMET = (semester) => [{ major: 'DMET', semester }];

const coreRows = [
  // 1st semester
  ['CSEN 102', 'Introduction to Computer Science', 2, 2, 2, 6, ALL(1), []],
  ['MATH 103', 'Maths', 4, 4, 0, 8, ALL(1), []],
  ['CHEMp 102', 'Chemistry (p)', 0, 0, 2, 2, ALL(1), []],
  ['CHEMt 102', 'Chemistry (t)', 2, 2, 0, 4, ALL(1), []],
  ['PHYS 101', 'Physics', 3, 2, 0, 5, ALL(1), []],
  ['EDPT 201', 'Production Technology', 1, 2, 0, 3, ALL(1), []],
  // 2nd semester
  ['MATH 203', 'Mathematics I', 4, 4, 0, 8, ALL(2), ['MATH 103']],
  ['PHYS 202', 'Physics II', 3, 2, 0, 5, ALL(2), ['PHYS 101']],
  ['CSEN 202', 'Introduction to Computer Programming', 2, 2, 2, 6, ALL(2), ['CSEN 102']],
  ['ENGD 301', 'Engineering Drawing & Design', 1, 2, 0, 3, ALL(2), []],
  ['ELCT 201', 'Digital Logic Design', 2, 2, 0, 4, ALL(2), []],
  // 3rd semester
  ['MATH 301', 'Mathematics III', 4, 4, 0, 8, ALL(3), ['MATH 103', 'MATH 203']],
  ['PHYSp 301', 'Physics III (p)', 0, 0, 2, 2, ALL(3), []],
  ['PHYSt 301', 'Physics III (t)', 3, 2, 0, 5, ALL(3), ['PHYS 101', 'PHYS 202']],
  ['ELCT 301', 'Electric Circuits I', 2, 2, 2, 6, ALL(3), []],
  ['CSEN 301', 'Data Structures and Algorithms', 2, 2, 2, 6, ALL(3), ['CSEN 102', 'CSEN 202']],
  // 4th semester
  ['MATH 401', 'Mathematics IV Probability and Statistics', 2, 2, 0, 4, ALL(4), ['MATH 103', 'MATH 203', 'MATH 301']],
  ['CSEN 403', 'Concepts of Programming Languages', 2, 2, 0, 4, ALL(4), ['CSEN 202']],
  ['CSIS 402', 'Computer Organization and System Programming', 2, 2, 0, 4, ALL(4), ['ELCT 201']],
  ['CSEN 401', 'Computer Programming Lab', 2, 0, 2, 4, ALL(4), ['CSEN 202', 'CSEN 301']],
  ['ELCT 401', 'Electric Circuits II', 2, 2, 2, 6, ALL(4), ['ELCT 301']],
  ['COMM 401', 'Signal and System Theory', 2, 2, 2, 6, ALL(4), ['MATH 103']],
  // 5th semester
  ['MATH 501', 'Mathematics V (Discrete Math)', 2, 2, 0, 4, ALL(5), []],
  ['DMET 501', 'Introduction to Media Engineering', 2, 2, 0, 4, ALL(5), ['CSEN 202']],
  ['CSEN 501', 'Data Base I', 2, 2, 2, 6, ALL(5), []],
  ['CSEN 503', 'Introduction to Communication Networks', 2, 2, 0, 4, ALL(5), ['CSEN 301']],
  ['CSEN 605', 'Digital System Design', 2, 2, 0, 4, ALL(5), []],
  ['CSEN 502', 'Theory of Computation', 4, 2, 0, 6, CS(5), ['CSEN 202']],
  // Sheet lists DMET 502 twice: semester 5 for DMET (Total Hours 0 — likely a typo) and
  // semester 7 for CS (Total Hours 6). Seeded once with both placements and 6 hours.
  ['DMET 502', 'Computer Graphics', 2, 2, 2, 6, [...DMET(5), ...CS(7)], ['CSEN 202', 'CSEN 301']],
  // 6th semester
  ['CSEN 601', 'Computer System Architecture', 2, 2, 2, 6, ALL(6), ['ELCT 201', 'CSIS 402']],
  ['CSEN 602', 'Operating Systems', 2, 2, 0, 4, ALL(6), ['CSEN 301']],
  ['DMET 602', 'Network and Media Lab', 2, 0, 2, 4, ALL(6), ['CSEN 503']],
  ['CSEN 603', 'Software Engineering', 2, 0, 2, 4, CS(6), []],
  ['CSEN 604', 'Data Bases II', 2, 0, 2, 4, CS(6), ['CSEN 501']],
  ['DMET 601', 'Web Technologies and Usability', 2, 0, 2, 4, DMET(6), ['CSEN 202']],
  ['DMET 603', 'Digital Signal Processing', 2, 2, 0, 4, DMET(6), ['COMM 401']],
  // 7th semester
  ['CSEN 701', 'Embedded System Architecture', 3, 2, 0, 5, ALL(7), []],
  ['CSEN 703', 'Analysis and Design of Algorithms', 2, 2, 0, 4, CS(7), []],
  ['CSEN 702', 'Microprocessors', 3, 2, 0, 5, CS(7), ['CSEN 601']],
  ['CSEN 704', 'Advanced Computer Lab', 0, 0, 4, 4, CS(7), []],
  ['DMET 702', 'Visualization and Animation', 3, 2, 2, 7, DMET(7), ['CSEN 202', 'CSEN 301', 'DMET 502']],
  ['DMET 703', 'Video and Audio Technology', 2, 2, 0, 4, DMET(7), ['DMET 603']],
  ['DMET 704', 'Multimedia & Networking', 2, 2, 0, 4, DMET(7), ['CSEN 503']],
  ['DMET 706', 'Advanced Media Lab', 0, 0, 4, 4, DMET(7), []],
  // 9th semester (8th = bachelor project)
  ['DMET 901', 'Computer Vision', 2, 2, 0, 4, ALL(9), ['DMET 502']],
  ['CSEN 901', 'Artificial Intelligence', 2, 2, 0, 4, CS(9), ['CSEN 301']],
  ['CSEN 903', 'Advanced Computer Lab', 0, 0, 4, 4, CS(9), []],
  ['DMET 902', 'Advanced Video Processing', 2, 2, 0, 4, DMET(9), ['DMET 603', 'DMET 703']],
  ['DMET 904', 'Advanced Media Lab', 0, 0, 4, 4, DMET(9), []],
  // 10th semester
  ['CSEN 1001', 'Computer and Network Security', 2, 2, 0, 4, CS(10), []],
  ['CSEN 1002', 'Advanced Computer Lab', 0, 0, 4, 4, CS(10), []],
  ['CSEN 1003', 'Compiler', 2, 2, 0, 4, CS(10), ['CSEN 502']],
  ['DMET 1001', 'Image Processing', 2, 2, 0, 4, DMET(10), ['DMET 603']],
  ['DMET 1002', 'Advanced Media Lab', 0, 0, 4, 4, DMET(10), []],
  ['DMET 1003', 'Audio and Acoustics', 2, 2, 0, 4, DMET(10), ['DMET 603', 'COMM 401']],
  // English — sheet gives total hours only and "usually semesters 1–4"; semesters are a guess.
  // English and German courses are taught in tutorials only, so all their hours are tutorial hours.
  ['AS 102', 'English for Academic Purposes', 0, 2, 0, 2, ALL(1), []],
  ['SM 101', 'Scientific Methods', 0, 2, 0, 2, ALL(2), []],
  ['RPW 401', 'Research Paper Writing', 0, 2, 0, 2, ALL(3), []],
  ['CPS 402', 'Communication and Presentation Skills', 0, 2, 0, 2, ALL(4), []],
];

// Humanities per Req 60: German courses, Introduction to Management, Project Management.
const humaRows = [
  ['MNGT 601', 'Introduction to Management', 2, 0, 0, 2, ALL(6), []],
  ['HUMA 1001', 'Project Management', 2, 2, 0, 4, ALL(10), []],
  ['DE 101', 'German 1', 0, 4, 0, 4, ALL(1), []],
  ['DE 202', 'German 2', 0, 4, 0, 4, ALL(2), ['DE 101']],
  ['DE 303', 'German 3', 0, 4, 0, 4, ALL(3), ['DE 202']],
  ['DE 404', 'German 4', 0, 4, 0, 4, ALL(4), ['DE 303']],
];

// 10 mock electives (curriculum sheet only has "Elective I / II" placeholders in semesters 9–10).
const ELECTIVE_PLACEMENT = [
  { major: 'ALL', semester: 9 },
  { major: 'ALL', semester: 10 },
];
const electiveRows = [
  ['CSEN 905', 'Machine Learning', 2, 2, 0, 4, ELECTIVE_PLACEMENT, ['CSEN 301', 'MATH 401']],
  ['CSEN 907', 'Deep Learning', 2, 2, 0, 4, ELECTIVE_PLACEMENT, ['CSEN 905']],
  ['CSEN 909', 'Natural Language Processing', 2, 2, 0, 4, ELECTIVE_PLACEMENT, ['CSEN 301']],
  ['CSEN 911', 'Cloud Computing', 2, 2, 0, 4, ELECTIVE_PLACEMENT, ['CSEN 602']],
  ['CSEN 913', 'Blockchain Technologies', 2, 2, 0, 4, ELECTIVE_PLACEMENT, ['CSEN 503']],
  ['CSEN 915', 'Mobile Application Development', 2, 2, 0, 4, ELECTIVE_PLACEMENT, ['CSEN 202']],
  ['DMET 905', 'Game Development', 2, 2, 0, 4, ELECTIVE_PLACEMENT, ['DMET 502']],
  ['DMET 907', 'Augmented and Virtual Reality', 2, 2, 0, 4, ELECTIVE_PLACEMENT, ['DMET 502']],
  ['DMET 909', '3D Modeling', 2, 2, 0, 4, ELECTIVE_PLACEMENT, []],
  ['DMET 911', 'Human-Computer Interaction', 2, 2, 0, 4, ELECTIVE_PLACEMENT, ['DMET 601']],
];

// Semesters 1, 3, 5 … run in Winter; 2, 4, 6 … in Spring. Electives run in both.
// Summer course registration (Sprint 3): these courses can also run in summer (common repeats and two electives).
export const SUMMER_COURSE_CODES = new Set(['CSEN 501', 'CSEN 601', 'CSEN 602', 'CSEN 703', 'DMET 502', 'HUMA 1001', 'CSEN 905', 'CSEN 909']);
function seasonsFor(placements, courseType, code) {
  const seasons = courseType === 'elective'
    ? ['winter', 'spring']
    : [...new Set(placements.map((p) => (p.semester % 2 ? 'winter' : 'spring')))];
  return SUMMER_COURSE_CODES.has(code) ? [...seasons, 'summer'] : seasons;
}

const toCourse = (courseType) => ([code, name, lecture, tutorial, lab, creditHours, placements, prerequisites]) => ({
  code,
  name,
  creditHours,
  contactHours: { lecture, tutorial, lab },
  courseType,
  discipline: disciplineForCode(code),
  placements,
  offeringSeasons: seasonsFor(placements, courseType, code),
  prerequisiteCodes: prerequisites, // resolved to ObjectIds by seed.js
});

// Semester 8 bachelor project (Req 59, 60). Not in the curriculum sheet. It is the whole semester-8 load
// (24 hours); in a schedule it always takes the student's full allowance, so every course taken with it is
// extra hours (Req 60, advisingDraftService). No lectures, tutorials or labs, so its offering has no slots, and it can be taken
// in Winter or Spring (Req 60). Generated transcripts never include it (history.js), so no seeded
// student has passed it.
const bachelorProject = {
  ...toCourse('core')(['CSEN 800', 'Bachelor Project', 0, 0, 0, 24, [...CS(8), ...DMET(8)], []]),
  offeringSeasons: ['winter', 'spring'],
  isBachelorProject: true,
};

export const courses = [
  ...coreRows.map(toCourse('core')),
  ...humaRows.map(toCourse('huma')),
  ...electiveRows.map(toCourse('elective')),
  bachelorProject,
];

/* ------------------------------------------------------------------ */
/* Programs                                                            */
/* ------------------------------------------------------------------ */
const electiveSlots = [9, 10].flatMap((semester) => [
  { semester, label: 'Elective I', creditHours: 4, allowedCourseTypes: ['elective'] },
  { semester, label: 'Elective II', creditHours: 4, allowedCourseTypes: ['elective'] },
]);

export const programs = [
  { major: 'CS', name: 'Computer Science and Engineering', electiveSlots },
  { major: 'DMET', name: 'Digital Media Engineering and Technology', electiveSlots },
];

/* ------------------------------------------------------------------ */
/* Staff                                                               */
/* ------------------------------------------------------------------ */
export const advisors = [
  { fullName: 'Dr. Mona Hassan', email: 'mona.hassan@guc.edu.eg', department: 'CSEN' },
  { fullName: 'Dr. Karim Adel', email: 'karim.adel@guc.edu.eg', department: 'CSEN' },
  { fullName: 'Dr. Salma Farouk', email: 'salma.farouk@guc.edu.eg', department: 'DMET' },
  { fullName: 'Dr. Omar Nabil', email: 'omar.nabil@guc.edu.eg', department: 'DMET' },
  { fullName: 'Dr. Heba Mostafa', email: 'heba.mostafa@guc.edu.eg', department: 'CSEN' },
  { fullName: 'Hadwa Pasha', email: 'hadwa.hassan@guc.edu.eg', department: 'CSEN' },
];

// Advisor accounts that are NOT in the advising system yet, so a Coordinator can add them (Req 11).
export const advisorsOutsideAdvising = [
  { fullName: 'Dr. Ayman Shawky', email: 'ayman.shawky@guc.edu.eg', department: 'DMET' },
];

export const coordinator = { fullName: 'Dr. Tarek Samir', email: 'coordinator@guc.edu.eg', department: 'MET' };
export const administrator = { fullName: 'Nour Ibrahim', email: 'admin@guc.edu.eg', department: 'MET' };

/* ------------------------------------------------------------------ */
/* Instructors (Req 22, 25): doctors teach lectures, TAs teach         */
/* tutorials and labs. Not user accounts: they cannot log in.          */
/* ------------------------------------------------------------------ */
export const doctors = [
  { fullName: 'Dr. Ahmed Fathy', email: 'ahmed.fathy@guc.edu.eg', department: 'CSEN' },
  { fullName: 'Dr. Rania Abdelaziz', email: 'rania.abdelaziz@guc.edu.eg', department: 'CSEN' },
  { fullName: 'Dr. Hossam Eldin', email: 'hossam.eldin@guc.edu.eg', department: 'CSEN' },
  { fullName: 'Dr. Yasmine Kamal', email: 'yasmine.kamal@guc.edu.eg', department: 'DMET' },
  { fullName: 'Dr. Sherif Galal', email: 'sherif.galal@guc.edu.eg', department: 'DMET' },
  { fullName: 'Dr. Nadia Saleh', email: 'nadia.saleh@guc.edu.eg', department: 'MATH' },
  { fullName: 'Dr. Waleed Ragab', email: 'waleed.ragab@guc.edu.eg', department: 'PHYS' },
  { fullName: 'Dr. Mai Lotfy', email: 'mai.lotfy@guc.edu.eg', department: 'MNGT' },
  { fullName: 'Dr. Tamer Elshazly', email: 'tamer.elshazly@guc.edu.eg', department: 'CSEN' },
  { fullName: 'Dr. Dina Kamel', email: 'dina.kamel@guc.edu.eg', department: 'CSEN' },
  { fullName: 'Dr. Sherif Nagy', email: 'sherif.nagy@guc.edu.eg', department: 'CSEN' },
  { fullName: 'Dr. Hany Saad', email: 'hany.saad@guc.edu.eg', department: 'DMET' },
  { fullName: 'Dr. Laila Fouad', email: 'laila.fouad@guc.edu.eg', department: 'DMET' },
];

export const tas = [
  { fullName: 'Eng. Mostafa Adly', email: 'mostafa.adly@guc.edu.eg', department: 'CSEN' },
  { fullName: 'Eng. Hana Tarek', email: 'hana.tarek@guc.edu.eg', department: 'CSEN' },
  { fullName: 'Eng. Khaled Mansour', email: 'khaled.mansour@guc.edu.eg', department: 'CSEN' },
  { fullName: 'Eng. Dina Fawzy', email: 'dina.fawzy@guc.edu.eg', department: 'CSEN' },
  { fullName: 'Eng. Amr Zaki', email: 'amr.zaki@guc.edu.eg', department: 'DMET' },
  { fullName: 'Eng. Nourhan Essam', email: 'nourhan.essam@guc.edu.eg', department: 'DMET' },
  { fullName: 'Eng. Ziad Hamdy', email: 'ziad.hamdy@guc.edu.eg', department: 'MATH' },
  { fullName: 'Eng. Salma Reda', email: 'salma.reda@guc.edu.eg', department: 'CSEN' },
  { fullName: 'Eng. Kareem Lotfy', email: 'kareem.lotfy@guc.edu.eg', department: 'CSEN' },
  { fullName: 'Eng. Youssef Nabil', email: 'youssef.nabil@guc.edu.eg', department: 'CSEN' },
  { fullName: 'Eng. Ali Mansour', email: 'ali.mansour@guc.edu.eg', department: 'CSEN' },
  { fullName: 'Eng. Hana Magdy', email: 'hana.magdy@guc.edu.eg', department: 'DMET' },
  { fullName: 'Eng. Farida Samir', email: 'farida.samir@guc.edu.eg', department: 'DMET' },
  { fullName: 'Ms. Sara Weber', email: 'sara.weber@guc.edu.eg', department: 'German' },
  { fullName: 'Ms. Laura Klein', email: 'laura.klein@guc.edu.eg', department: 'German' },
  { fullName: 'Ms. Reem Shawky', email: 'reem.shawky@guc.edu.eg', department: 'English' },
  { fullName: 'Mr. Tamer Hosny', email: 'tamer.hosny@guc.edu.eg', department: 'English' },
];

// Staff who taught in Winter 2025/2026 but have no classes in the current term (Req 24 test data):
// the past term's semester 1 classes use them and their own rooms, so copying those offerings into
// the current term raises no room or instructor clash. They are never picked for the current timetable.
export const visitingStaff = {
  doctors: [
    { fullName: 'Dr. Omar Lashin', email: 'omar.lashin@guc.edu.eg', department: 'CSEN' },
    { fullName: 'Dr. Heba Mounir', email: 'heba.mounir@guc.edu.eg', department: 'MATH' },
    { fullName: 'Dr. Waleed Sabry', email: 'waleed.sabry@guc.edu.eg', department: 'PHYS' },
  ],
  tas: [
    { fullName: 'Eng. Mai Hesham', email: 'mai.hesham@guc.edu.eg', department: 'CSEN' },
    { fullName: 'Eng. Tarek Wahba', email: 'tarek.wahba@guc.edu.eg', department: 'MATH' },
    { fullName: 'Eng. Nada Fouad', email: 'nada.fouad@guc.edu.eg', department: 'PHYS' },
    { fullName: 'Eng. Hesham Ragab', email: 'hesham.ragab@guc.edu.eg', department: 'CSEN' },
  ],
};

/* ------------------------------------------------------------------ */
/* Advising students                                                   */
/* targetGpa: grades are generated around it (GUC scale: 0.7 best,     */
/*   5.0 worst). The real GPA, completed hours and probation status    */
/*   are CALCULATED from the generated transcript (see history.js).    */
/* advisor = index into `advisors` (null = not assigned yet).          */
/* email (optional) overrides the generated first.last@ address;       */
/* password (optional) overrides the shared seed password.             */
/* historyCases (optional) replace generated transcript lines with     */
/*   exact attempts (makeups, unattended, current in-progress courses).*/
/* walletBalance must equal the last balanceAfter in walletTransactions*/
/*   (seed.js checks it).                                              */
/* ------------------------------------------------------------------ */
export const advisingStudents = [
  { studentId: '58-1234', fullName: 'Ahmed Khaled', major: 'CS', currentSemester: 7, targetGpa: 3.85, advisingReasons: ['probation'], advisor: 0 },
  {
    studentId: '58-2210', fullName: 'Mariam Youssef', major: 'DMET', currentSemester: 7, targetGpa: 2.9, advisingReasons: ['more_than_two_failed_in_season'], advisor: 2,
    // Extra-hours courses that stayed active (extraHoursHistory) appear on her transcript.
    historyCases: [
      { courseCode: 'CSEN 915', semester: 5, attempts: [{ attemptType: 'regular', result: 'passed', grade: { numeric: 2.0, letter: 'B' } }] },
      { courseCode: 'DMET 909', semester: 6, attempts: [{ attemptType: 'regular', result: 'passed', grade: { numeric: 1.3, letter: 'A-' } }] },
    ],
  },
  { studentId: '59-4432', fullName: 'Youssef Tamer', major: 'CS', currentSemester: 5, targetGpa: 3.92, advisingReasons: ['probation', 'unattended_courses'], advisor: 1 },
  { studentId: '59-10877', fullName: 'Farida Ashraf', major: 'DMET', currentSemester: 5, targetGpa: 2.45, advisingReasons: ['transfer'], advisor: 3, transfer: { fromMajor: 'Engineering', fromUniversity: 'Cairo University' } },
  { studentId: '60-3321', fullName: 'Omar Hesham', major: 'UNDECLARED', currentSemester: 3, targetGpa: 2.1, advisingReasons: ['undeclared_major'], advisor: 4 },
  { studentId: '60-5566', fullName: 'Laila Sherif', major: 'CS', currentSemester: 3, targetGpa: 4.1, advisingReasons: ['probation'], advisor: 0 },
  // Probation warning email (Req 118), team account with a real inbox: same case as Laila Sherif, so his last two
  // semesters are his first two on probation and the backend's probation check emails him once it starts. The email
  // is only sent when SMTP_* is set and the address is in NOTIFICATION_EMAIL_ALLOWLIST (or the mode is all).
  { studentId: '60-5570', fullName: 'Mohamed Elewainy', email: 'mohamed.elewainy@student.guc.edu.eg', major: 'CS', currentSemester: 3, targetGpa: 4.1, advisingReasons: ['probation'], advisor: 0 },
  { studentId: '61-7788', fullName: 'Hassan Walid', major: 'DMET', currentSemester: 2, targetGpa: 3.2, advisingReasons: ['unattended_courses'], advisor: 2 },
  { studentId: '61-12345', fullName: 'Nada Mahmoud', major: 'CS', currentSemester: 1, targetGpa: 1.8, advisingReasons: ['transfer'], advisor: null, transfer: { fromMajor: 'Pharmacy', fromUniversity: 'GUC' } },
  { studentId: '57-0593', fullName: 'Seif Amr', major: 'CS', currentSemester: 9, targetGpa: 3.85, advisingReasons: ['probation', 'more_than_two_failed_in_season'], advisor: 1 },
  { studentId: '57-8890', fullName: 'Rana Mostafa', major: 'DMET', currentSemester: 8, targetGpa: 2.7, advisingReasons: ['more_than_two_failed_in_season'], advisor: 3, enrollmentStatus: 'inactive' },
  // Bachelor-project case (Req 59, 60, 63, 64): CS 8, good standing (24 hours). Every semester 1-6 course
  // and all English is passed except CSEN 501, failed in its regular exam and first makeup. One failed
  // course keeps her eligible (Req 59); CSEN 501 is mandatory and offered this Winter (Req 61, 63), and
  // with one failed course she qualifies for a second makeup (Req 64 removal reason).
  // Build order: CSEN 501 (6 h, mandatory) first, then CSEN 800, which takes all 24 hours, so CSEN 501
  // becomes 6 extra hours that need an approved extra-hours request (Req 60, 63, 83).
  {
    studentId: '58-3456',
    fullName: 'Malak Hossam',
    major: 'CS',
    currentSemester: 8,
    targetGpa: 2.3,
    advisingReasons: ['transfer'],
    transfer: { fromMajor: 'DMET', fromUniversity: 'GUC' },
    advisor: 1, // Dr. Karim Adel
    historyCases: [
      { courseCode: 'CSEN 501', semester: 5, attempts: [
        { attemptType: 'regular', result: 'failed', grade: { numeric: 5, letter: 'F' } },
        { attemptType: 'first_makeup', result: 'failed', grade: { numeric: 5, letter: 'F' } },
      ] },
    ],
  },
  // Removal-approval cases (Req 64, 69): a mandatory course that is already in an UNPROCESSED schedule
  // while its removal waits for the Coordinator, so approving it takes the course out of that schedule
  // and frees its seats. Everything else on their transcripts is passed (good standing, 'transfer' adds
  // no generated failures), so the listed course is their only mandatory course.
  // Habiba Adel, CS 8: CSEN 703 failed in the regular exam, so she is waiting for the first makeup.
  {
    studentId: '58-4417',
    fullName: 'Habiba Adel',
    major: 'CS',
    currentSemester: 8,
    targetGpa: 2.2,
    advisingReasons: ['transfer'],
    transfer: { fromMajor: 'Computer Engineering', fromUniversity: 'Ain Shams University' },
    advisor: 1, // Dr. Karim Adel
    historyCases: [
      { courseCode: 'CSEN 703', semester: 7, attempts: [{ attemptType: 'regular', result: 'failed', grade: { numeric: 5, letter: 'F' } }] },
    ],
  },
  // Marwan Ehab, CS 7: MATH 501 failed in the regular exam and the first makeup, his only failed course
  // that season, so he qualifies for the second makeup.
  {
    studentId: '59-5021',
    fullName: 'Marwan Ehab',
    major: 'CS',
    currentSemester: 7,
    targetGpa: 2.4,
    advisingReasons: ['transfer'],
    transfer: { fromMajor: 'Mechatronics', fromUniversity: 'GUC' },
    advisor: 0, // Dr. Mona Hassan
    historyCases: [
      { courseCode: 'MATH 501', semester: 5, attempts: [
        { attemptType: 'regular', result: 'failed', grade: { numeric: 5, letter: 'F' } },
        { attemptType: 'first_makeup', result: 'failed', grade: { numeric: 5, letter: 'F' } },
      ] },
    ],
  },
  // Transcript edge cases (Req 54, 55, 61) and wallet history (Req 89). Advising, not normal: his latest
  // CSEN 602 is unattended, so he has a mandatory course (Req 59, 61),
  // and only advising students have an advisor and a wallet.
  {
    studentId: '62-41925',
    fullName: 'Mohamed Baron',
    email: 'mohamed.baron@student.guc.edu.eg',
    password: 'Baron123@',
    major: 'CS',
    currentSemester: 7,
    targetGpa: 2.7,
    advisingReasons: ['unattended_courses'],
    advisor: 0, // Dr. Mona Hassan
    // Reassigned (Req 14): Dr. Heba Mostafa advised him until 200 hours ago; the history keeps both.
    previousAdvisor: { advisor: 4, assignedAt: new Date('2025-09-01'), unassignedHoursAgo: 200 },
    walletBalance: 3200, // from extraHoursHistory below
    historyCases: [
      { courseCode: 'CSEN 800', semester: 6, attempts: [{ attemptType: 'regular', result: 'passed', grade: { numeric: 2.0, letter: 'B' } }] },
      // Repeated course: failed regular + first makeup, then passed second makeup.
      { courseCode: 'CSEN 601', semester: 6, attempts: [
        { attemptType: 'regular', result: 'failed', grade: { numeric: 5, letter: 'F' } },
        { attemptType: 'first_makeup', result: 'failed', grade: { numeric: 5, letter: 'F' } },
        { attemptType: 'second_makeup', result: 'passed', grade: { numeric: 3.7, letter: 'D+' } },
      ] },
      // Failed course recovered in the first makeup.
      { courseCode: 'CSEN 501', semester: 5, attempts: [
        { attemptType: 'regular', result: 'failed', grade: { numeric: 5, letter: 'F' } },
        { attemptType: 'first_makeup', result: 'passed', grade: { numeric: 3.3, letter: 'C-' } },
      ] },
      // Latest outcome remains failed, so it should stay in the repeat list (he repeats it this term).
      { courseCode: 'MATH 501', semester: 5, attempts: [
        { attemptType: 'regular', result: 'failed', grade: { numeric: 5, letter: 'F' } },
      ] },
      // Unattended has its own result and U grade (no numeric grade, never counts in the GPA).
      { courseCode: 'CSEN 602', semester: 6, attempts: [
        { attemptType: 'regular', result: 'unattended', grade: { letter: 'U' } },
      ] },
      // Summer result on the transcript (Req 55): failed in Spring, passed in that year's Summer.
      { courseCode: 'CSEN 403', semester: 4, attempts: [
        { attemptType: 'regular', result: 'failed', grade: { numeric: 5, letter: 'F' } },
        { attemptType: 'regular', season: 'summer', result: 'passed', grade: { numeric: 2.7, letter: 'C+' } },
      ] },
      // His current courses (Req 54) come from his processed schedule (advisingSchedules below).
    ],
  },
  // Extra-hours settlement test students (Req 88, 90-94, 97, 117). CS 7, good standing ('transfer' adds no
  // generated failures). CSEN 501 failed in the regular exam and first makeup, so it is their mandatory repeat.
  // Their schedule (CSEN 501 + CSEN 701, 702, 703 + DMET 502) is 26 of 28 hours, so the approved CSEN 704
  // (4 h, EGP 3,200) makes 30: extra hours within the +3 limit (Req 83). See currentExtraHoursRequests.
  // Nour Fathy: EGP 3,200 in her wallet (a refunded payment last year), request awaiting her choice.
  {
    studentId: '58-6612',
    fullName: 'Nour Fathy',
    major: 'CS',
    currentSemester: 7,
    targetGpa: 2.4,
    advisingReasons: ['transfer'],
    transfer: { fromMajor: 'Mechatronics', fromUniversity: 'GUC' },
    advisor: 0, // Dr. Mona Hassan
    walletBalance: 3200, // the CSEN 915 refund in extraHoursHistory
    historyCases: [
      { courseCode: 'CSEN 501', semester: 5, attempts: [
        { attemptType: 'regular', result: 'failed', grade: { numeric: 5, letter: 'F' } },
        { attemptType: 'first_makeup', result: 'failed', grade: { numeric: 5, letter: 'F' } },
      ] },
    ],
  },
  // Youssef Ramy: empty wallet; his sandbox gateway payment was declined, so he can retry or switch (Req 93, 90).
  {
    studentId: '58-6613',
    fullName: 'Youssef Ramy',
    major: 'CS',
    currentSemester: 7,
    targetGpa: 2.4,
    advisingReasons: ['transfer'],
    transfer: { fromMajor: 'Computer Engineering', fromUniversity: 'Ain Shams University' },
    advisor: 1, // Dr. Karim Adel
    historyCases: [
      { courseCode: 'CSEN 501', semester: 5, attempts: [
        { attemptType: 'regular', result: 'failed', grade: { numeric: 5, letter: 'F' } },
        { attemptType: 'first_makeup', result: 'failed', grade: { numeric: 5, letter: 'F' } },
      ] },
    ],
  },
  // Salma Nabil: same case as Nour Fathy, but her CSEN 704 extra-hours request still waits for the
  // Coordinator (Req 85-87), so the Coordinator's Requests page has a pending extra-hours request to decide.
  {
    studentId: '58-6614',
    fullName: 'Salma Nabil',
    major: 'CS',
    currentSemester: 7,
    targetGpa: 2.4,
    advisingReasons: ['transfer'],
    transfer: { fromMajor: 'Mechatronics', fromUniversity: 'GUC' },
    advisor: 0, // Dr. Mona Hassan
    historyCases: [
      { courseCode: 'CSEN 501', semester: 5, attempts: [
        { attemptType: 'regular', result: 'failed', grade: { numeric: 5, letter: 'F' } },
        { attemptType: 'first_makeup', result: 'failed', grade: { numeric: 5, letter: 'F' } },
      ] },
    ],
  },
  // Omar Zaki: CS 9, good standing, bachelor project (CSEN 800) passed last Spring. His remaining courses are
  // the four semester-10 Spring courses and the three semester-9 Winter courses (28 hours), so he can graduate
  // within one year. His Advisor submitted a graduation plan for the Coordinator (Req 107, 110-113).
  {
    studentId: '57-2468',
    fullName: 'Omar Zaki',
    major: 'CS',
    currentSemester: 9,
    targetGpa: 2.2,
    advisingReasons: ['transfer'],
    transfer: { fromMajor: 'DMET', fromUniversity: 'GUC' },
    advisor: 1, // Dr. Karim Adel
    historyCases: [
      { courseCode: 'CSEN 800', semester: 8, attempts: [{ attemptType: 'regular', result: 'passed', grade: { numeric: 2.0, letter: 'B' } }] },
    ],
  },
  // Ziad Samir: test case for selecting mandatory courses (Req 61, 63). CS 7, good standing (28 hours), no
  // schedule yet. He failed three semester-5 courses that are offered this Winter (CSEN 501, CSEN 503, CSEN 605:
  // 14 hours), so after "Create draft" the Advisor ticks them in "Add courses" and adds them before anything else.
  {
    studentId: '58-7531',
    fullName: 'Ziad Samir',
    major: 'CS',
    currentSemester: 7,
    targetGpa: 2.3,
    advisingReasons: ['more_than_two_failed_in_season'],
    advisor: 1, // Dr. Karim Adel
    historyCases: ['CSEN 501', 'CSEN 503', 'CSEN 605'].map((courseCode) => ({
      courseCode, semester: 5, attempts: [
        { attemptType: 'regular', result: 'failed', grade: { numeric: 5, letter: 'F' } },
        { attemptType: 'first_makeup', result: 'failed', grade: { numeric: 5, letter: 'F' } },
      ],
    })),
  },
  // Tarek Mansour: test case for submitting a graduation plan (Req 103-107). Same position as Omar Zaki
  // (CS 9, good standing, CSEN 800 passed) but with no plan yet, so a valid plan exists:
  // Spring 2026/2027 = CSEN 1001, CSEN 1002, CSEN 1003, HUMA 1001 (16 h); Winter 2027/2028 = DMET 901, CSEN 901,
  // CSEN 903 (12 h). Both stay within his limit, so the Advisor can save the draft and submit it.
  {
    studentId: '57-3579',
    fullName: 'Tarek Mansour',
    major: 'CS',
    currentSemester: 9,
    targetGpa: 2.1,
    advisingReasons: ['transfer'],
    transfer: { fromMajor: 'DMET', fromUniversity: 'GUC' },
    advisor: 1, // Dr. Karim Adel
    historyCases: [
      { courseCode: 'CSEN 800', semester: 8, attempts: [{ attemptType: 'regular', result: 'passed', grade: { numeric: 1.7, letter: 'B+' } }] },
    ],
  },

  // ---- More requests for the Coordinator's Requests page (one student per request) ----------------------
  // Every one is good standing ('transfer' adds no generated failures), so the historyCases below are the
  // whole story of their transcript.
  // Extra hours (Req 85-87): same case as Salma Nabil (CSEN 501 mandatory, 26 of 28 hours + CSEN 704 = 30).
  // Omar Ragab's request is already approved and awaits his payment choice; the other two wait for the Coordinator.
  ...[
    ['58-6617', 'Omar Ragab', 0, 'Mechatronics'],
    ['58-6615', 'Hana Mostafa', 1, 'Electrical Engineering'],
    ['58-6616', 'Karim Fawzy', 4, 'Mechatronics'],
  ].map(([studentId, fullName, advisor, fromMajor]) => ({
    studentId, fullName, major: 'CS', currentSemester: 7, targetGpa: 2.4, advisingReasons: ['transfer'],
    transfer: { fromMajor, fromUniversity: 'GUC' }, advisor,
    historyCases: [{ courseCode: 'CSEN 501', semester: 5, attempts: [
      { attemptType: 'regular', result: 'failed', grade: { numeric: 5, letter: 'F' } },
      { attemptType: 'first_makeup', result: 'failed', grade: { numeric: 5, letter: 'F' } },
    ] }],
  })),
  // Slot changes (Req 40-48): CS 7 with nothing failed; their schedules are Ready for Student Review.
  { studentId: '59-6301', fullName: 'Rawan Tarek', major: 'CS', currentSemester: 7, targetGpa: 2.3, advisingReasons: ['transfer'], transfer: { fromMajor: 'Pharmacy', fromUniversity: 'GUC' }, advisor: 0 },
  { studentId: '59-6302', fullName: 'Adham Nasser', major: 'CS', currentSemester: 7, targetGpa: 2.5, advisingReasons: ['transfer'], transfer: { fromMajor: 'Architecture', fromUniversity: 'Cairo University' }, advisor: 2 },
  // Mandatory-course removals (Req 64-69): each has one failed course that fits the request's reason.
  {
    studentId: '59-6201', fullName: 'Yara Adel', major: 'CS', currentSemester: 7, targetGpa: 2.3, advisingReasons: ['transfer'],
    transfer: { fromMajor: 'Mechatronics', fromUniversity: 'GUC' }, advisor: 4,
    historyCases: [{ courseCode: 'CSEN 605', semester: 5, attempts: [{ attemptType: 'regular', result: 'failed', grade: { numeric: 5, letter: 'F' } }] }],
  },
  {
    studentId: '59-6202', fullName: 'Ali Hamdy', major: 'DMET', currentSemester: 7, targetGpa: 2.6, advisingReasons: ['transfer'],
    transfer: { fromMajor: 'Applied Arts', fromUniversity: 'Helwan University' }, advisor: 2,
    historyCases: [{ courseCode: 'DMET 501', semester: 5, attempts: [
      { attemptType: 'regular', result: 'failed', grade: { numeric: 5, letter: 'F' } },
      { attemptType: 'first_makeup', result: 'failed', grade: { numeric: 5, letter: 'F' } },
    ] }],
  },
  {
    studentId: '59-6203', fullName: 'Nadine Kamal', major: 'CS', currentSemester: 7, targetGpa: 2.4, advisingReasons: ['transfer'],
    transfer: { fromMajor: 'Computer Engineering', fromUniversity: 'GUC' }, advisor: 0,
    historyCases: [{ courseCode: 'MATH 501', semester: 5, attempts: [{ attemptType: 'regular', result: 'failed', grade: { numeric: 5, letter: 'F' } }] }],
  },
  {
    studentId: '59-6204', fullName: 'Sherif Magdy', major: 'CS', currentSemester: 7, targetGpa: 2.5, advisingReasons: ['transfer'],
    transfer: { fromMajor: 'Mechatronics', fromUniversity: 'GUC' }, advisor: 1,
    historyCases: [{ courseCode: 'CSEN 503', semester: 5, attempts: [
      { attemptType: 'regular', result: 'failed', grade: { numeric: 5, letter: 'F' } },
      { attemptType: 'first_makeup', result: 'failed', grade: { numeric: 5, letter: 'F' } },
    ] }],
  },
  // Exit exams (Req 108-109): exactly one remaining failed course each.
  {
    studentId: '57-4101', fullName: 'Mostafa Gamal', major: 'CS', currentSemester: 9, targetGpa: 2.4, advisingReasons: ['transfer'],
    transfer: { fromMajor: 'DMET', fromUniversity: 'GUC' }, advisor: 1,
    historyCases: [{ courseCode: 'CSEN 703', semester: 7, attempts: [
      { attemptType: 'regular', result: 'failed', grade: { numeric: 5, letter: 'F' } },
      { attemptType: 'first_makeup', result: 'failed', grade: { numeric: 5, letter: 'F' } },
    ] }],
  },
  {
    studentId: '57-4102', fullName: 'Dalia Hesham', major: 'DMET', currentSemester: 9, targetGpa: 2.6, advisingReasons: ['transfer'],
    transfer: { fromMajor: 'CS', fromUniversity: 'GUC' }, advisor: 3,
    historyCases: [{ courseCode: 'DMET 704', semester: 7, attempts: [{ attemptType: 'regular', result: 'failed', grade: { numeric: 5, letter: 'F' } }] }],
  },
  {
    studentId: '57-4103', fullName: 'Amr Lotfy', major: 'CS', currentSemester: 9, targetGpa: 2.3, advisingReasons: ['transfer'],
    transfer: { fromMajor: 'Mechatronics', fromUniversity: 'GUC' }, advisor: 0,
    historyCases: [{ courseCode: 'CSEN 602', semester: 6, attempts: [{ attemptType: 'regular', result: 'failed', grade: { numeric: 5, letter: 'F' } }] }],
  },
  // Graduation plans (Req 107, 110-113): same position as Omar Zaki (CS 9, CSEN 800 passed, 28 hours left).
  ...[
    ['57-4201', 'Mai Ashraf', 0],
    ['57-4202', 'Khaled Samy', 4],
    ['57-4203', 'Nourhan Said', 1],
    ['57-4204', 'Hazem Lotfy', 0],
  ].map(([studentId, fullName, advisor]) => ({
    studentId, fullName, major: 'CS', currentSemester: 9, targetGpa: 2.2, advisingReasons: ['transfer'],
    transfer: { fromMajor: 'DMET', fromUniversity: 'GUC' }, advisor,
    historyCases: [{ courseCode: 'CSEN 800', semester: 8, attempts: [{ attemptType: 'regular', result: 'passed', grade: { numeric: 2.0, letter: 'B' } }] }],
  })),
];

/* ------------------------------------------------------------------ */
/* Normal students (standard schedule groups, no advisor)              */
/* email is written out in full here (not generated from the name).    */
/* password (optional) overrides the shared seed password.             */
/* targetGpa (optional) generates a transcript like advising students; */
/*   uniformGrades: true gives every course exactly that grade.        */
/* ------------------------------------------------------------------ */
export const normalStudents = [
  // Team test account with a real inbox, used to test the password-reset email (Req 2).
  // 0.7 = A+ on the GUC scale, so every past course is an A+.
  { studentId: '61-11184', fullName: 'Yahia Hosny', email: 'yahia.hosny@student.guc.edu.eg', password: 'Yahiaahmed2@', major: 'CS', currentSemester: 7, targetGpa: 0.7, uniformGrades: true },
  // Deactivated account (Req 1, 10): login must be refused. Not in any schedule group.
  { studentId: '62-1107', fullName: 'Mostafa Ayman', email: 'mostafa.ayman@student.guc.edu.eg', major: 'CS', currentSemester: 5, targetGpa: 2.0, accountStatus: 'inactive' },
];

/* ------------------------------------------------------------------ */
/* Extra-hours history and wallet (Req 83-102, 89)                     */
/* Includes payment attempts and deferred charges for list filters.   */
/* Only refunds credit a wallet, and each refund belongs to exactly    */
/* one payment (Req 102), so the wallet history is built from real     */
/* extra-hours requests: advisor request -> coordinator approval ->    */
/* payment (gateway or wallet) -> optional reversal (refund to wallet, */
/* hours revoked). Deferred charges are confirmed or voided.           */
/* seed.js creates the ExtraHoursRequest, FinancialRecord and          */
/* WalletTransaction documents, computes each balance, and checks the  */
/* final balance equals the student's walletBalance and the Req 83     */
/* rules (no probation, at most +3 hours, EGP 800 new / 1,000 repeated */
/* per hour).                                                          */
/* term = an academic term from testTerms; semester = the student's    */
/* semester in that term; advisor = index into `advisors`.             */
/* ------------------------------------------------------------------ */
export const extraHoursHistory = [
  {
    studentId: '62-41925',
    term: { academicYear: '2025/2026', season: 'winter' },
    semester: 5,
    advisor: 4, // Dr. Heba Mostafa, his advisor at the time
    course: 'CSEN 915',
    scheduledHours: 28, // regular hours already in that term's schedule
    requestedAt: new Date('2025-10-01T10:00:00Z'),
    approvedAt: new Date('2025-10-03T09:00:00Z'),
    payment: { method: 'gateway', at: new Date('2025-10-05T12:30:00Z'), reference: 'TXN-2025-000101', gatewayTransactionId: 'pi_3QA7fK2eZvKYlo2C1nX7F3K2' },
    reversal: { at: new Date('2025-10-09T11:00:00Z'), reason: 'The faculty cancelled the elective section.' },
  },
  {
    studentId: '62-41925',
    term: { academicYear: '2025/2026', season: 'winter' },
    semester: 5,
    advisor: 4,
    course: 'DMET 909',
    scheduledHours: 28,
    requestedAt: new Date('2025-10-11T10:00:00Z'),
    approvedAt: new Date('2025-10-12T09:00:00Z'),
    payment: { method: 'wallet', at: new Date('2025-10-13T14:00:00Z'), reference: 'TXN-2025-000117' },
    reversal: { at: new Date('2025-11-02T10:00:00Z'), reason: 'Student dropped the course; refund approved by the coordinator.' },
  },
  // Financial-record search/filter examples (R98-R100): one per record status. Gateway attempts do
  // not change wallets. A student never has two active charges in one term, and a charge that stays
  // active in a finished term has the course on the transcript (seed.js checks both).
  {
    // Paid and active: the course is on Mariam's transcript (semester 6).
    studentId: '58-2210',
    term: { academicYear: '2025/2026', season: 'spring' },
    semester: 6, advisor: 2, course: 'DMET 909', scheduledHours: 28,
    requestedAt: new Date('2026-02-15T08:00:00Z'),
    approvedAt: new Date('2026-02-17T08:00:00Z'),
    payment: { method: 'gateway', status: 'succeeded', at: new Date('2026-02-18T12:00:00Z'), reference: 'TXN-2026-000201', gatewayTransactionId: 'pi_3QhPaid2eZvKYlo2C0Q2010' },
  },
  {
    // Failed card payment; the advisor re-requested DMET 909 and he paid by wallet (TXN-2025-000117).
    studentId: '62-41925',
    term: { academicYear: '2025/2026', season: 'winter' },
    semester: 5, advisor: 4, course: 'DMET 909', scheduledHours: 28,
    requestedAt: new Date('2025-10-01T08:00:00Z'),
    approvedAt: new Date('2025-10-03T08:00:00Z'),
    payment: { method: 'gateway', status: 'failed', at: new Date('2025-10-07T20:30:00Z'), reference: 'TXN-2025-000202', gatewayTransactionId: 'pi_3QBDecl2eZvKYlo2C0Q2020', failureReason: 'The card payment was declined: Your card was declined.' },
  },
  {
    studentId: '58-2210',
    term: { academicYear: '2025/2026', season: 'winter' },
    semester: 5, advisor: 2, course: 'CSEN 915', scheduledHours: 28,
    requestedAt: new Date('2025-10-01T08:00:00Z'),
    approvedAt: new Date('2025-10-03T08:00:00Z'),
    payment: { method: 'gateway', status: 'cancelled', at: new Date('2025-10-08T09:00:00Z'), reference: 'TXN-2025-000203', gatewayTransactionId: 'pi_3QBCanc2eZvKYlo2C0Q2030' },
  },
  {
    studentId: '58-2210',
    term: { academicYear: '2025/2026', season: 'winter' },
    semester: 5, advisor: 2, course: 'CSEN 915', scheduledHours: 28,
    requestedAt: new Date('2025-10-01T08:00:00Z'),
    approvedAt: new Date('2025-10-03T08:00:00Z'),
    deferral: { status: 'outstanding', at: new Date('2025-10-09T21:30:00Z'), reference: 'DEF-2025-000301' },
  },
  {
    studentId: '62-41925',
    term: { academicYear: '2025/2026', season: 'winter' },
    semester: 5, advisor: 4, course: 'DMET 909', scheduledHours: 28,
    requestedAt: new Date('2025-11-02T12:00:00Z'), // after the wallet payment was refunded
    approvedAt: new Date('2025-11-03T08:00:00Z'),
    deferral: { status: 'voided', at: new Date('2025-11-03T10:00:00Z'), reference: 'DEF-2025-000302' },
    reversal: { at: new Date('2025-11-05T10:00:00Z'), reason: 'Deferred extra-hours course was cancelled before the installment was paid.' },
  },
  {
    // Refunded gateway payment: Nour Fathy's EGP 3,200 wallet balance, enough to pay this term's CSEN 704 (Req 89, 91).
    studentId: '58-6612',
    term: { academicYear: '2025/2026', season: 'winter' },
    semester: 5, advisor: 0, course: 'CSEN 915', scheduledHours: 28,
    requestedAt: new Date('2025-10-02T09:00:00Z'),
    approvedAt: new Date('2025-10-03T10:00:00Z'),
    payment: { method: 'gateway', at: new Date('2025-10-04T15:00:00Z'), reference: 'TXN-2025-000105', gatewayTransactionId: 'pi_3QA9Rfnd2eZvKYlo2C01050' },
    reversal: { at: new Date('2025-10-12T09:00:00Z'), reason: 'The elective section was cancelled; refunded to the wallet.' },
  },
];

// ---- Current-term extra-hours requests (Req 85-93, 117) ----------------------
// Approved by the Coordinator and not settled yet, so the student can choose, pay, defer or retry;
// pending: true = still waiting for the Coordinator.
// seed.js applies the Req 83 rules to the student's current advising schedule (published offering for the
// cohort, prerequisites, total over the allowance and within +3). gatewayAttempt (optional) = a declined or
// cancelled sandbox payment already made (Req 93). hoursAgo values count back from now.
export const currentExtraHoursRequests = [
  {
    studentId: '62-41925', course: 'CSEN 909', requestedHoursAgo: 16, approvedHoursAgo: 12,
    note: 'Approved within the 34-credit-hour limit for students graduating within one year.',
  },
  {
    studentId: '58-6617', course: 'CSEN 704', requestedHoursAgo: 30, approvedHoursAgo: 20,
    note: 'Approved for payment testing.',
  },
  {
    studentId: '58-6612', course: 'CSEN 704', requestedHoursAgo: 30, approvedHoursAgo: 20,
    note: 'Approved: 30 of at most 31 hours, not on probation. EGP 800 per hour for a new course.',
  },
  {
    studentId: '58-6613', course: 'CSEN 704', requestedHoursAgo: 32, approvedHoursAgo: 22,
    note: 'Approved: 30 of at most 31 hours, not on probation. EGP 800 per hour for a new course.',
    gatewayAttempt: {
      status: 'failed', chosenHoursAgo: 8, hoursAgo: 6, reference: 'TXN-2026-000401',
      gatewayTransactionId: 'pi_3QXDecl2eZvKYlo2C0Q4010', failureReason: 'The card payment was declined: Your card was declined.',
    },
  },  // Pending: not decided yet (pending: true), so the Coordinator can approve or reject it (Req 85-87).
  { studentId: '58-6614', course: 'CSEN 704', requestedHoursAgo: 6, pending: true },
  { studentId: '58-6615', course: 'CSEN 704', requestedHoursAgo: 3, pending: true },
  { studentId: '58-6616', course: 'CSEN 704', requestedHoursAgo: 14, pending: true },
  // Resolved without settlement (status + decidedHoursAgo + note): Hana's first request was rejected and Karim's
  // first one withdrawn by his Advisor, before their current pending requests (Req 86, 87).
  {
    studentId: '58-6615', course: 'CSEN 704', requestedHoursAgo: 60, status: 'rejected', decidedHoursAgo: 50,
    note: 'Rejected: the request was sent before her mandatory CSEN 501 was in the schedule. Submit it again once it is added.',
  },
  {
    studentId: '58-6616', course: 'CSEN 704', requestedHoursAgo: 40, status: 'withdrawn', decidedHoursAgo: 36,
    note: 'Withdrawn by the requesting Advisor before approval.',
  },
];

// ---- Exit-exam requests (Req 108-109) ----------------------------------------
// Made by the student's Advisor for a student with exactly one remaining failed course; seed.js checks that
// rule against the transcript. No decision = still pending for the Coordinator.
export const exitExamRequests = [
  {
    studentId: '62-41925', courseCode: 'CSEN 602', justification: 'no_valid_placement', hoursAgo: 40,
    status: 'approved', decidedHoursAgo: 35,
    explanation: 'CSEN 602 is his only remaining failed course. An exit exam is requested to complete this remaining requirement within his graduation plan.',
  },
  {
    studentId: '57-4101', courseCode: 'CSEN 703', justification: 'other', hoursAgo: 5,
    explanation: 'CSEN 703 is his only failed course left. He works full time this year and cannot attend the weekly lectures again, so he asks to sit the exam instead.',
  },
  {
    studentId: '57-4102', courseCode: 'DMET 704', justification: 'no_valid_placement', hoursAgo: 26,
    explanation: 'DMET 704 is her only remaining failed course. Her last two terms are already at the credit-hour limit with the bachelor project and semester-10 courses, so it does not fit anywhere.',
  },
  {
    studentId: '57-4103', courseCode: 'CSEN 602', justification: 'not_offered', hoursAgo: 50,
    explanation: 'CSEN 602 is his only failed course. It is taught in Spring only, and his final term is a Winter term, so it is not offered before he graduates.',
  },
  // Rejected earlier (Req 109): the Advisor then asked again with a better justification (the pending one above).
  {
    studentId: '57-4103', courseCode: 'CSEN 602', justification: 'other', hoursAgo: 120,
    status: 'rejected', decidedHoursAgo: 100, note: 'Rejected: "other" needs a concrete reason. Explain why CSEN 602 cannot be placed in a term.',
    explanation: 'He would prefer to sit an exam for CSEN 602 instead of attending it again.',
  },
];

// ---- Graduation plans (Req 103-113) ------------------------------------------
// Built and submitted by the student's Advisor. term = position in the next three terms after the current one
// (0 = next Spring, 1 = Summer, 2 = next Winter). seed.js runs the same plan checks as the API
// (graduationPlanService.validatePlan): every remaining course placed once, offered that season, prerequisites
// earlier, within each term's credit-hour limit.
export const graduationPlans = [
  { studentId: '62-41925', status: 'accepted', exitExamCourse: 'CSEN 602', createdHoursAgo: 32, submittedHoursAgo: 28, decidedHoursAgo: 25, terms: [
    { term: 0, courses: ['CSEN 1001', 'CSEN 1002', 'CSEN 1003', 'HUMA 1001'] },
    { term: 2, courses: ['DMET 901', 'CSEN 901', 'CSEN 903'] },
  ] },
  {
    studentId: '57-2468', status: 'submitted', createdHoursAgo: 30, submittedHoursAgo: 12,
    terms: [
      { term: 0, courses: ['CSEN 1001', 'CSEN 1002', 'CSEN 1003', 'HUMA 1001'] },
      { term: 2, courses: ['DMET 901', 'CSEN 901', 'CSEN 903'] },
    ],
  },
  // Same plan as Omar Zaki's, submitted by other Advisors at other times.
  ...[['57-4201', 50, 20], ['57-4202', 20, 3]].map(([studentId, createdHoursAgo, submittedHoursAgo]) => ({
    studentId, status: 'submitted', createdHoursAgo, submittedHoursAgo,
    terms: [
      { term: 0, courses: ['CSEN 1001', 'CSEN 1002', 'CSEN 1003', 'HUMA 1001'] },
      { term: 2, courses: ['DMET 901', 'CSEN 901', 'CSEN 903'] },
    ],
  })),
  // Drafts (Req 103-106), private to their Advisor. Nourhan's was never submitted and still has courses to
  // place (a draft may be incomplete, like graduationPlanService's saveDraft). Hazem's was complete, submitted
  // and rejected (Req 113: back to a draft, the decision kept), so the Advisor can change it and submit it again.
  {
    studentId: '57-4203', status: 'draft', createdHoursAgo: 8,
    terms: [{ term: 0, courses: ['CSEN 1001', 'CSEN 1002', 'CSEN 1003', 'HUMA 1001'] }],
  },
  {
    studentId: '57-4204', status: 'draft', createdHoursAgo: 70, submittedHoursAgo: 60, rejectedHoursAgo: 40,
    rejectionNote: 'Rejected: the student asked to take CSEN 901 and CSEN 903 in Spring if possible. Discuss it with him and submit again.',
    terms: [
      { term: 0, courses: ['CSEN 1001', 'CSEN 1002', 'CSEN 1003', 'HUMA 1001'] },
      { term: 2, courses: ['DMET 901', 'CSEN 901', 'CSEN 903'] },
    ],
  },
];

/* ------------------------------------------------------------------ */
/* Notifications (inbox test data, Req 5)                              */
/* to = recipient email. hoursAgo sets createdAt so the inbox has a    */
/*   real newest-first order. read: true marks it as already read.     */
/* Every notification describes something that is true in this seed   */
/* (e.g. a "schedule ready" notice only goes to a student whose seeded */
/* schedule is in that state), so it never points at missing data.    */
/* ------------------------------------------------------------------ */
const dayMonthYear = (date) => date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Cairo' });

export const notifications = [
  // Extra-hours settlement students (Req 117): the approval, and Youssef's declined sandbox payment.
  { to: 'nour.fathy@student.guc.edu.eg', type: 'extra_hours_decided', title: 'Extra-hours request approved', message: 'Your request for CSEN 704 (4 credit hours, EGP 3,200) was approved. Choose how to settle it: pay now or add it to your next installment.', link: '/extra-hours', hoursAgo: 20 },
  { to: 'youssef.ramy@student.guc.edu.eg', type: 'extra_hours_decided', title: 'Extra-hours request approved', message: 'Your request for CSEN 704 (4 credit hours, EGP 3,200) was approved. Choose how to settle it: pay now or add it to your next installment.', link: '/extra-hours', hoursAgo: 22, read: true },
  { to: 'youssef.ramy@student.guc.edu.eg', type: 'payment_failed', title: 'Extra-hours payment declined', message: 'Your payment of EGP 3,200 for your Winter 2026/2027 extra hours was declined (TXN-2026-000401). Nothing was charged and the courses are not active yet. You can retry, pay from your wallet or add the amount to your next installment.', link: '/extra-hours', hoursAgo: 6 },
  // Yahia Hosny (team test account, normal student in CS 7 group 1): mix of read and unread.
  { to: 'yahia.hosny@student.guc.edu.eg', type: 'system', title: 'Welcome to the advising portal', message: 'Your account is ready. Check this inbox for updates about your schedule and requests.', hoursAgo: 240, read: true },
  { to: 'yahia.hosny@student.guc.edu.eg', type: 'password_reset', title: 'Your password was changed', message: 'Your password was reset successfully. If this was not you, contact the MET coordinator immediately.', hoursAgo: 72, read: true },
  { to: 'yahia.hosny@student.guc.edu.eg', type: 'schedule_processed', title: 'Your schedule is ready', message: 'You were placed in CS 7 - Group 1. Your weekly schedule for the current term is now available.', link: '/student/schedule', hoursAgo: 20 },
  { to: 'yahia.hosny@student.guc.edu.eg', type: 'system', title: 'Whole-schedule swap deadline', message: `Whole-schedule swap requests close on ${dayMonthYear(currentTerm.swapDeadline)}. After that, groups can no longer be swapped this term.`, link: '/student/schedule/swap', hoursAgo: 2, emailRequested: true },

  // Advising students
  { to: 'ahmed.khaled@student.guc.edu.eg', type: 'advisor_assigned_student', title: 'You have been assigned an advisor', message: 'Dr. Mona Hassan is now your academic advisor. Book a meeting to plan your next term.', hoursAgo: 96, read: true },
  { to: 'ahmed.khaled@student.guc.edu.eg', type: 'system', title: 'Submit your scheduling preferences', message: `Tell your advisor which days and times you prefer before the advising deadline (${dayMonthYear(currentTerm.advisingDeadline)}). Preferences are not guaranteed.`, link: '/student/scheduling-preferences', hoursAgo: 5 },
  { to: 'mariam.youssef@student.guc.edu.eg', type: 'system', title: 'Submit your scheduling preferences', message: `Tell your advisor which days and times you prefer before the advising deadline (${dayMonthYear(currentTerm.advisingDeadline)}). Preferences are not guaranteed.`, link: '/student/scheduling-preferences', hoursAgo: 30 },
  { to: 'youssef.tamer@student.guc.edu.eg', type: 'schedule_ready_for_review', title: 'Your schedule is ready for review', message: 'Dr. Karim Adel finished your schedule for the current term. Review it before the advising deadline.', link: '/student/schedule', hoursAgo: 12, read: true },
  { to: 'farida.ashraf@student.guc.edu.eg', type: 'schedule_processed', title: 'Your schedule was processed', message: 'Your schedule for the current term is final. You can download or print it from the schedule page.', link: '/student/schedule', hoursAgo: 10 },
  { to: 'omar.ragab@student.guc.edu.eg', type: 'extra_hours_decided', title: 'Extra-hours request approved', message: 'Your request for CSEN 704 was approved. Choose how to settle the extra hours.', link: '/extra-hours', hoursAgo: 20, read: true },
  { to: 'seif.amr@student.guc.edu.eg', type: 'schedule_reopened', title: 'Your schedule was reopened', message: 'The coordinator reopened your schedule so your advisor can review your tutorial times. It is hidden until it is ready again.', hoursAgo: 20 },

  // Normal students: a completed whole-schedule swap (both sides)
  { to: 'adham.raafat@student.guc.edu.eg', type: 'swap_completed', title: 'Your swap request was completed', message: 'Another student accepted your swap. You are now in DMET 5 - Group 1.', link: '/student/schedule', hoursAgo: 26 },
  { to: 'nour.elshamy@student.guc.edu.eg', type: 'swap_completed', title: 'Swap completed', message: 'You completed a swap. You are now in DMET 5 - Group 2.', link: '/student/schedule', hoursAgo: 26, read: true },

  // Staff
  { to: 'mona.hassan@guc.edu.eg', type: 'advisor_added', title: 'You were added to the advising team', message: 'The coordinator added you as an advisor for the current term.', hoursAgo: 200, read: true },
  { to: 'mona.hassan@guc.edu.eg', type: 'advisor_assigned_student', title: 'New advising student assigned', message: 'Mohamed Baron (62-41925) was reassigned to you from Dr. Heba Mostafa.', link: '/students', hoursAgo: 200, read: true },
  { to: 'karim.adel@guc.edu.eg', type: 'slot_change_submitted', title: 'New slot change request', message: 'Youssef Tamer (59-4432) asked to change his CSEN 501 tutorial.', link: '/students', hoursAgo: 4 },
  { to: 'coordinator@guc.edu.eg', type: 'system', title: 'Advising student without an advisor', message: 'Nada Mahmoud (61-12345) has no assigned advisor yet.', link: '/students?studentType=advising', hoursAgo: 48, read: true },
  { to: 'coordinator@guc.edu.eg', type: 'system', title: 'Advising season is open', message: `Advising schedules for the current term must be finished by ${dayMonthYear(currentTerm.advisingDeadline)}.`, link: '/students?studentType=advising', hoursAgo: 3 },
  { to: 'admin@guc.edu.eg', type: 'system', title: 'Course offerings published', message: 'Course offerings for the current term are published and ready for scheduling.', link: '/admin/offerings', hoursAgo: 6 },
];

/* ================================================================== */
/* Terms, timetable and schedules (Reqs 16, 17, 22-34, 49, 57, 58)    */
/*   1. testTerms: extra academic terms (past + upcoming).    Req 16/17 */
/*   2. Published course offerings with lecture, tutorial and lab      */
/*      slots for the current term (Winter 2026/2027), for CS 5,       */
/*      DMET 5, CS 7 and CS 9 plus all 10 electives, taught by the     */
/*      seeded doctors and TAs.                         Req 22, 23, 25 */
/*   3. One published schedule template per study group (3 per        */
/*      cohort).                                            Req 28, 29 */
/*   4. testNormalStudents + groupAssignments: processed standard      */
/*      schedules for most normal students; a few are left unassigned. */
/*                                                   Req 30-34, 49     */
/*   5. advisingSchedules: one review-ready and one processed advising */
/*      schedule.                                       Req 31-33, 49  */
/*   6. schedulingPreferences for some advising students.  Req 57, 58  */
/* ================================================================== */

// Extra terms around currentTerm (Winter 2026/2027), so term lists and
// "mark as current" can be tested. Neither is current.
export const testTerms = [
  // Holds Mohamed Baron's extra-hours payments and refunds (Req 89, 102).
  {
    academicYear: '2025/2026',
    season: 'winter',
    termStart: new Date('2025-09-20'),
    termEnd: new Date('2026-01-31'),
    teachingStart: new Date('2025-09-27'),
    teachingEnd: new Date('2026-01-08'),
    advisingDeadline: new Date('2025-10-04T23:59:59'),
    swapDeadline: new Date('2025-10-03T23:59:59'),
    installment: { label: 'Spring 2026 installment', dueDate: new Date('2026-02-01') },
  },
  {
    academicYear: '2025/2026',
    season: 'spring',
    termStart: new Date('2026-02-07'),
    termEnd: new Date('2026-06-30'),
    teachingStart: new Date('2026-02-14'),
    teachingEnd: new Date('2026-06-11'),
    advisingDeadline: new Date('2026-02-21T23:59:59'),
    swapDeadline: new Date('2026-02-20T23:59:59'),
  },
  // The summer that just ended (Sprint 3): its results are on the transcripts (finishedSummer below).
  {
    academicYear: '2025/2026',
    season: 'summer',
    termStart: new Date('2026-07-08'), // 1 week after Spring 2025/2026 ends
    termEnd: new Date('2026-08-22'),
    teachingStart: new Date('2026-07-11'),
    teachingEnd: new Date('2026-08-08'),
    advisingDeadline: new Date('2026-07-09T23:59:59'),
    swapDeadline: new Date('2026-07-16T23:59:59'),
  },
  {
    academicYear: '2026/2027',
    season: 'spring',
    termStart: new Date('2027-02-07'), // 1 week after Winter 2026/2027 ends
    termEnd: new Date('2027-06-30'),
    teachingStart: new Date('2027-02-13'),
    teachingEnd: new Date('2027-06-10'),
    advisingDeadline: new Date('2027-02-20T23:59:59'),
    swapDeadline: new Date('2027-02-19T23:59:59'),
    installment: { label: 'Summer 2027 installment', dueDate: new Date('2027-07-01') },
  },
  // Summer course registration (Sprint 3): the summer students register for, in Round 1 and Round 2.
  {
    academicYear: '2026/2027',
    season: 'summer',
    termStart: new Date('2027-07-07'), // 1 week after Spring 2026/2027 ends
    termEnd: new Date('2027-08-21'),
    teachingStart: new Date('2027-07-10'),
    teachingEnd: new Date('2027-08-07'), // summer teaching lasts exactly 4 weeks
    advisingDeadline: new Date('2027-07-08T23:59:59'),
    swapDeadline: new Date('2027-07-15T23:59:59'), // within the first 2 weeks of teaching
  },
  // A later summer with no courses yet: the Administrator can still set its price per credit hour.
  {
    academicYear: '2027/2028',
    season: 'summer',
    termStart: new Date('2028-07-05'),
    termEnd: new Date('2028-08-19'),
    teachingStart: new Date('2028-07-08'),
    teachingEnd: new Date('2028-08-05'),
    advisingDeadline: new Date('2028-07-06T23:59:59'),
    swapDeadline: new Date('2028-07-13T23:59:59'),
  },
];

// The two accounts to show summer registration with: they can take every course below and start with no registration.
// wallet: money already in their wallet, so the deposit and the second half can be paid without a card.
// summer.js checks this, so a change to their transcript that breaks it fails `npm run seed:check`.
export const summerDemoStudents = [
  { studentId: '58-7531', studentType: 'advising' }, // Ziad Samir
  { studentId: '62-1103', studentType: 'normal', wallet: 20000 }, // Omar Fekry
];

// Summer courses open for registration (Sprint 3 extra feature). `registered`: students who already paid their
// deposit; summer.js checks that the app would let them take the course.
// CSEN 601 is one seat short of full, so either demo student fills it.
export const summerCoursesPlan = [
  { code: 'CSEN 601', round: 1, maxStudents: 3, registered: ['62-1101', '62-2101'] },
  { code: 'CSEN 703', round: 1, maxStudents: 25, registered: ['60-5566'] },
  { code: 'DMET 502', round: 2, maxStudents: 20, registered: [] },
];

// Summer 2026, already over: Ali Hassan (61-3105) passed both courses. He is a normal CS 7 student with no schedule yet
// and both courses are in the CS 7 schedule template, so assigning him to a group shows them left out of his schedule
// (and that he cannot swap). Results come only from the database: the app has no page to enter them.
export const finishedSummer = {
  academicYear: '2025/2026',
  courses: [
    { code: 'DMET 502', round: 1, maxStudents: 20, results: { '61-3105': 'passed' } },
    { code: 'CSEN 703', round: 2, maxStudents: 25, results: { '61-3105': 'passed' } },
  ],
};

// ---- Course offerings + sections for the current term (Req 28-30) ----------
// Times use the GUC periods the student schedule grid draws (minutes since midnight).
const TEST_DAYS = ['SAT', 'SUN', 'MON', 'TUE', 'WED', 'THU'];
const TEST_PERIODS = {
  1: [495, 585], // 08:15-09:45
  2: [600, 690], // 10:00-11:30
  3: [705, 795], // 11:45-13:15
  4: [825, 915], // 13:45-15:15
  5: [945, 1035], // 15:45-17:15
};
const TEST_CAPACITY = { lecture: 200, tutorial: 25, lab: 25, elective: 30 };

// A timetable plan for one term (Reqs 22-30). Every slot is tagged with its major, semester and study
// group, like the Administrator does on the offerings page:
//   lectures: Group 1's lecture times of each course. 'MON2' = Monday, 2nd period; lectures only use
//     periods 1-2. Every study group has its own lectures: Group 2 meets 2 days later, Group 3 4 days later.
//   cohorts: one major + semester. groups[i] = how many tutorials study group i+1 has. Tutorial
//     numbers run on across the groups ([2, 2] = Group 1: Tut 1-2, Group 2: Tut 3-4), and every course
//     of the cohort has a Tut N (and Lab N when it has labs) for each of them. The first `templates`
//     groups become published schedule templates (Req 28); the rest are tagged but have no template,
//     so a Coordinator can create one (Req 28). status 'draft' = offerings not published yet (Req 27).
//   electiveBlocks: electives are not part of a cohort (students pick them separately), so they
//     never appear in a schedule template. Each elective has its own lecture + tutorial times in the
//     periods CS 9 keeps free (see the plan below), so a student can take several of them.
const CURRENT_TERM_PLAN = {
  lectures: {
    'MATH 501': ['SAT1'],
    'DMET 501': ['SAT2'],
    'CSEN 501': ['SUN1'],
    'CSEN 503': ['SUN2'],
    'CSEN 605': ['MON1'],
    'CSEN 502': ['MON2', 'TUE1'],
    'DMET 502': ['TUE2'],
    'CSEN 701': ['WED1', 'WED2'],
    'CSEN 703': ['THU1'],
    'CSEN 702': ['THU2', 'MON2'],
    'DMET 901': ['SAT1'],
    'CSEN 901': ['SUN1'],
    // DMET 7 drafts
    'DMET 702': ['SUN1', 'TUE1'],
    'DMET 703': ['MON1'],
    'DMET 704': ['SAT2'],
  },
  // Req 29: these study groups get a second lecture for one course, so their template's Edit page offers
  // a lecture choice (the template keeps its own lecture until the Coordinator picks the other one).
  alternativeLectures: [
    { major: 'CS', semester: 5, group: 1, code: 'CSEN 501' },
    { major: 'CS', semester: 7, group: 1, code: 'CSEN 702' },
  ],
  cohorts: [
    // CS 5 Group 3 (Tut 7-8) has slots but no template: "create template" (Req 28) can use it.
    { major: 'CS', semester: 5, courses: ['MATH 501', 'DMET 501', 'CSEN 501', 'CSEN 503', 'CSEN 605', 'CSEN 502'], groups: [3, 3, 2], templates: 2 },
    { major: 'DMET', semester: 5, courses: ['MATH 501', 'DMET 501', 'CSEN 501', 'CSEN 503', 'CSEN 605', 'DMET 502'], groups: [2, 2], templates: 2 },
    { major: 'CS', semester: 7, courses: ['DMET 502', 'CSEN 701', 'CSEN 703', 'CSEN 702', 'CSEN 704'], groups: [2, 2], templates: 2 },
    { major: 'CS', semester: 9, courses: ['DMET 901', 'CSEN 901', 'CSEN 903'], groups: [2, 2], templates: 2 },
    // Complete, publishable drafts: the Administrator can publish them (Req 27), then a
    // Coordinator can build the DMET 7 Group 1 template from them (Req 28).
    { major: 'DMET', semester: 7, courses: ['DMET 702', 'DMET 703', 'DMET 704', 'DMET 706'], groups: [2], templates: 0, status: 'draft' },
  ],
  // Bachelor project this Winter (Req 60): Malak Hossam (58-3456) is eligible for it.
  slotlessOfferings: [
    { code: 'CSEN 800', eligibleGroups: [{ major: 'CS', semester: 8 }, { major: 'DMET', semester: 8 }] },
  ],
  // One block per elective, in the periods the semester 9 core leaves free (SAT2-TUE2, all of WED and THU). The CS
  // electives never clash with each other, so any set of them fits a CS 9 week; the DMET electives never clash
  // with each other either, but share some times with CS ones (14 free periods, 20 classes).
  electiveBlocks: [
    { lecture: 'SAT2', tutorial: 'WED2', courses: ['CSEN 905'] },
    { lecture: 'SUN2', tutorial: 'WED3', courses: ['CSEN 907'] },
    { lecture: 'MON2', tutorial: 'WED4', courses: ['CSEN 909'] },
    { lecture: 'TUE2', tutorial: 'THU2', courses: ['CSEN 911'] },
    { lecture: 'WED1', tutorial: 'THU3', courses: ['CSEN 913'] },
    { lecture: 'THU1', tutorial: 'THU4', courses: ['CSEN 915'] },
    { lecture: 'SAT2', tutorial: 'WED5', courses: ['DMET 905'] },
    { lecture: 'SUN2', tutorial: 'THU5', courses: ['DMET 907'] },
    { lecture: 'MON2', tutorial: 'WED3', courses: ['DMET 909'] },
    { lecture: 'TUE2', tutorial: 'THU3', courses: ['DMET 911'] },
  ],
  additionalElectiveGroups: { 'CSEN 909': [{ major: 'CS', semester: 7 }] },
};

// The previous term (Spring 2025/2026, see testTerms): its offerings stay as history, so the
// offerings page (Req 23) shows another term. It has ended, so the app treats it as read-only.
export const PAST_TERM_PLAN = {
  academicYear: '2025/2026',
  season: 'spring',
  lectures: {
    'CSEN 601': ['SAT1'],
    'CSEN 602': ['SAT2'],
    'DMET 602': ['SUN1'],
    'CSEN 603': ['SUN2'],
    'CSEN 604': ['MON1'],
    'MNGT 601': ['MON2'],
  },
  cohorts: [
    { major: 'CS', semester: 6, courses: ['CSEN 601', 'CSEN 602', 'DMET 602', 'CSEN 603', 'CSEN 604', 'MNGT 601'], groups: [2], templates: 0 },
  ],
  electiveBlocks: [],
};

// Winter 2025/2026 (see testTerms): ended, read-only history, and the source the Administrator copies
// from into Winter 2026/2027 (Req 24). Copying it gives all three preview outcomes:
//   semester 1: visiting staff and building B rooms, free in the current term -> copied without clashes;
//   semester 3: the usual staff and rooms, busy in the current term -> copied, with clashes to fix;
//   CS 5: already offered in the current term -> skipped.
export const PAST_WINTER_TERM_PLAN = {
  academicYear: '2025/2026',
  season: 'winter',
  lectures: {
    'CSEN 102': ['SAT1'],
    'MATH 103': ['SAT2', 'SUN1'],
    'PHYS 101': ['SUN2', 'MON1'],
    'CHEMt 102': ['MON2'],
    'MATH 301': ['SAT1', 'TUE2'],
    'PHYSt 301': ['SAT2', 'TUE1'],
    'CSEN 301': ['SUN2'],
    'MATH 501': ['SAT1'],
    'CSEN 501': ['SAT2'],
    'CSEN 503': ['SUN1'],
  },
  cohorts: [
    {
      major: 'CS', semester: 1, courses: ['CSEN 102', 'MATH 103', 'PHYS 101', 'CHEMt 102', 'CHEMp 102'], groups: [2], templates: 0, staff: 'visiting', roomPrefix: 'B',
    },
    { major: 'CS', semester: 3, courses: ['MATH 301', 'PHYSt 301', 'CSEN 301'], groups: [2, 1], templates: 0 },
    { major: 'DMET', semester: 3, courses: ['MATH 301', 'PHYSt 301', 'CSEN 301'], groups: [1], templates: 0 },
    { major: 'CS', semester: 5, courses: ['MATH 501', 'CSEN 501', 'CSEN 503'], groups: [2], templates: 0 },
  ],
  electiveBlocks: [],
};

// Every ended term that keeps its offerings as history (Req 23).
export const PAST_TERM_PLANS = [PAST_WINTER_TERM_PLAN, PAST_TERM_PLAN];

// Who teaches (Req 22, 25): lectures go to the seeded doctors, tutorials and labs to the seeded TAs.
// The German / English TAs are kept for language courses, which are not offered in these terms.
const TEACHING_TAS = () => tas.filter((t) => !['German', 'English'].includes(t.department));
// Course prefix -> instructor department tried first (anyone free is used after that).
const DEPARTMENT_BY_PREFIX = { CSEN: 'CSEN', CSIS: 'CSEN', DMET: 'DMET', MATH: 'MATH', MNGT: 'MNGT' };

const toMeeting = (slot, room) => {
  const [, day, period] = slot.match(/^([A-Z]{3})(\d)$/);
  const [startMinute, endMinute] = TEST_PERIODS[period];
  return { day, startMinute, endMinute, room };
};
// Group 2's lectures meet 2 days after Group 1's, Group 3's 4 days after ('SAT1' -> 'MON1' -> 'WED1').
const shiftDays = (slot, by) => {
  const [, day, period] = slot.match(/^([A-Z]{3})(\d)$/);
  return `${TEST_DAYS[(TEST_DAYS.indexOf(day) + by) % TEST_DAYS.length]}${period}`;
};
const LECTURE_DAY_SHIFT = 2;
const LABELS = { lecture: 'Lec', tutorial: 'Tut', lab: 'Lab' };

/**
 * Builds plain offering/section data for one term from a plan (course codes and instructor
 * emails, not ids; seed.js resolves them to the Course and Instructor documents).
 * Every cohort slot is tagged { major, semester, studyGroup }. Each study group gets its own
 * lectures (periods 1-2); each tutorial set fills its own free afternoon slots (periods 3-5) in
 * order, starting with period 3+t, so no tutorial ever has two classes at the same time.
 * Also returns `studyGroups`: [{ major, semester, groupNumber, tutorialNumbers, isTemplate }].
 */
export function buildTestTimetable(plan = CURRENT_TERM_PLAN, courseList = courses) {
  const courseByCode = new Map(courseList.map((c) => [c.code, c]));
  const meetingsOf = (code, type) => Math.ceil((courseByCode.get(code).contactHours[type] || 0) / 2);
  const offerings = new Map(); // code -> { courseCode, eligibleGroups, instructors: [email], status }
  const sections = [];
  const studyGroups = [];
  const nextGroupNumber = {}; // `${code}|${type}` -> last used number (untagged slots: electives)
  const counters = { room: 0, staff: 0 };

  // Who teaches when ('MON2' = Monday, 2nd period), so nobody gets two classes at the same time
  // (Req 22/25 instructor clashes). Takes the next person in rotation who is free at every slot,
  // trying the course's own department first.
  const busy = new Map(); // email -> Set of slots
  const pickFree = (pool, slots, code) => {
    const department = DEPARTMENT_BY_PREFIX[code.split(' ')[0]];
    const rotated = pool.map((_, i) => pool[(counters.staff + i) % pool.length]);
    const ordered = [...rotated.filter((p) => p.department === department), ...rotated.filter((p) => p.department !== department)];
    const person = ordered.find((p) => slots.every((s) => !busy.get(p.email)?.has(s)));
    if (!person) throw new Error(`Seed: no instructor is free at ${slots.join(', ')} for ${code}; add a doctor or TA to data.js`);
    counters.staff += 1;
    const taken = busy.get(person.email) || new Set();
    slots.forEach((s) => taken.add(s));
    busy.set(person.email, taken);
    return person.email;
  };

  const offeringFor = (code, major, semester, status) => {
    if (!offerings.has(code)) offerings.set(code, { courseCode: code, eligibleGroups: [], instructors: [], status });
    const offering = offerings.get(code);
    if (offering.status !== status) throw new Error(`Seed: ${code} is both draft and published in one term`);
    if (!offering.eligibleGroups.some((g) => g.major === major && g.semester === semester)) {
      offering.eligibleGroups.push({ major, semester });
    }
    return offering;
  };
  // Every slot teacher must be one of the offering's instructors (Req 25).
  const addInstructor = (code, email) => {
    const list = offerings.get(code).instructors;
    if (!list.includes(email)) list.push(email);
  };
  // tag = { major, semester, studyGroup } and number = the slot's number in its cohort; untagged
  // slots (electives) are numbered per course.
  const addSection = (code, type, slots, capacity, instructorEmail, { tag = null, number, roomPrefix = '' } = {}) => {
    let groupNumber = number;
    if (groupNumber === undefined) {
      const key = `${code}|${type}`;
      nextGroupNumber[key] = (nextGroupNumber[key] || 0) + 1;
      groupNumber = nextGroupNumber[key];
    }
    counters.room += 1;
    // roomPrefix 'B' = a building the current timetable doesn't use (B1, B7.101, B6.102).
    const room = roomPrefix
      ? (type === 'lecture' ? `${roomPrefix}${counters.room}` : `${roomPrefix}${type === 'lab' ? '6' : '7'}.${100 + counters.room}`)
      : (type === 'lecture' ? `H${counters.room}` : `${type === 'lab' ? 'C6' : 'C7'}.${100 + counters.room}`);
    addInstructor(code, instructorEmail);
    sections.push({
      courseCode: code,
      type,
      groupNumber,
      label: `${LABELS[type]} ${groupNumber}`,
      meetings: slots.map((s) => toMeeting(s, room)),
      capacity,
      instructorEmail,
      ...(tag || {}),
    });
    return groupNumber;
  };

  plan.cohorts.forEach(({ major, semester, courses: codes, status = 'published' }) => codes
    .forEach((code) => offeringFor(code, major, semester, status)));
  // Courses taught without slots (the bachelor project, Req 60): a published offering, no sections.
  (plan.slotlessOfferings || []).forEach(({ code, eligibleGroups }) => eligibleGroups
    .forEach(({ major, semester }) => offeringFor(code, major, semester, 'published')));
  // Lab-only courses (e.g. CSEN 704) still get a responsible doctor (no slot to teach).
  offerings.forEach((o) => { if (!o.instructors.length && !codesWithLectures(plan).has(o.courseCode)) addInstructor(o.courseCode, pickFree(doctors, [], o.courseCode)); });

  // Cohort by cohort, group by group: the group's lectures, then each of its tutorials' tutorials and
  // labs. Tutorials go on the group's lecture days first, so the other days stay free (days off, Req 31).
  plan.cohorts.forEach(({
    major, semester, courses: codes, groups, templates, staff, roomPrefix,
  }) => {
    // staff 'visiting': taught by visitingStaff only (see there); otherwise by the seeded doctors and TAs.
    const lecturers = staff === 'visiting' ? visitingStaff.doctors : doctors;
    const assistants = staff === 'visiting' ? visitingStaff.tas : TEACHING_TAS();
    let tutorialNumber = 0;
    groups.forEach((tutorialCount, g) => {
      const studyGroup = g + 1;
      const tag = { major, semester, studyGroup };
      const lectureSlots = (code) => (plan.lectures[code] || []).map((slot) => shiftDays(slot, g * LECTURE_DAY_SHIFT));
      codes.forEach((code) => {
        if (!meetingsOf(code, 'lecture')) return;
        if (!plan.lectures[code]) throw new Error(`Seed: ${code} needs lecture times in the plan`);
        addSection(code, 'lecture', lectureSlots(code), TEST_CAPACITY.lecture, pickFree(lecturers, lectureSlots(code), code), { tag, number: studyGroup, roomPrefix });
      });
      const lectureDays = new Set(codes.flatMap((code) => lectureSlots(code).map((s) => s.slice(0, 3))));
      // A second lecture the group may attend instead (plan.alternativeLectures), so editing its template has a
      // real lecture choice (Req 29). Same number of meetings, in morning periods (1-2) the group leaves free,
      // on its lecture days first so its days off stay free. Numbered after the cohort's group lectures, so the
      // template keeps its own Lec N (seed.js picks the lecture numbered like the group).
      const usedMornings = new Set(codes.flatMap((code) => lectureSlots(code)));
      (plan.alternativeLectures || [])
        .filter((alt) => alt.major === major && alt.semester === semester && alt.group === studyGroup)
        .forEach(({ code }) => {
          if (!codes.includes(code) || !plan.lectures[code]) throw new Error(`Seed: alternative lecture ${code} is not a ${major} ${semester} lecture course`);
          const candidates = [...TEST_DAYS.filter((d) => lectureDays.has(d)), ...TEST_DAYS.filter((d) => !lectureDays.has(d))]
            .flatMap((day) => [1, 2].map((period) => `${day}${period}`))
            .filter((slot) => !usedMornings.has(slot));
          const slots = candidates.slice(0, lectureSlots(code).length);
          if (slots.length < lectureSlots(code).length) throw new Error(`Seed: no free morning for the alternative ${code} lecture of ${major} ${semester} group ${studyGroup}`);
          slots.forEach((slot) => usedMornings.add(slot));
          addSection(code, 'lecture', slots, TEST_CAPACITY.lecture, pickFree(lecturers, slots, code), { tag, number: groups.length + studyGroup, roomPrefix });
        });
      const tutorialNumbers = [];
      for (let t = 0; t < tutorialCount; t += 1) {
        tutorialNumber += 1;
        tutorialNumbers.push(tutorialNumber);
        const afternoon = (days) => [0, 1, 2].flatMap((shift) => days.map((day) => `${day}${3 + ((t + shift) % 3)}`));
        const freeSlots = [
          ...afternoon(TEST_DAYS.filter((d) => lectureDays.has(d))),
          ...afternoon(TEST_DAYS.filter((d) => !lectureDays.has(d))),
        ];
        const take = (n) => freeSlots.splice(0, n);
        ['tutorial', 'lab'].forEach((type) => codes.forEach((code) => {
          const n = meetingsOf(code, type);
          if (!n) return;
          const slots = take(n);
          addSection(code, type, slots, TEST_CAPACITY[type], pickFree(assistants, slots, code), { tag, number: tutorialNumber, roomPrefix });
        }));
      }
      studyGroups.push({
        major, semester, groupNumber: studyGroup, tutorialNumbers, isTemplate: g < templates,
      });
    });
  });

  // Electives: one lecture + one tutorial each, inside their block.
  plan.electiveBlocks.forEach(({ lecture, tutorial, courses: codes }) => codes.forEach((code) => {
    offerings.set(code, {
      courseCode: code,
      eligibleGroups: [
        ...courseByCode.get(code).placements.map(({ major, semester }) => ({ major, semester })),
        ...(plan.additionalElectiveGroups?.[code] || []),
      ],
      instructors: [],
      status: 'published',
    });
    addSection(code, 'lecture', [lecture], TEST_CAPACITY.elective, pickFree(doctors, [lecture], code));
    addSection(code, 'tutorial', [tutorial], TEST_CAPACITY.elective, pickFree(TEACHING_TAS(), [tutorial], code));
  }));

  return { offerings: [...offerings.values()], sections, studyGroups };
}

/** Courses of a plan that have lecture times (the others are lab-only and need a responsible doctor). */
function codesWithLectures(plan) {
  return new Set(Object.keys(plan.lectures));
}

// ---- Normal students to assign to schedule groups (Req 30) ------------------
// Same shape as normalStudents above; all use the shared seed password.
export const testNormalStudents = [
  { studentId: '62-1101', fullName: 'Karim Mostafa', email: 'karim.mostafa@student.guc.edu.eg', major: 'CS', currentSemester: 5, targetGpa: 1.7 },
  { studentId: '62-1102', fullName: 'Salma Hegazy', email: 'salma.hegazy@student.guc.edu.eg', major: 'CS', currentSemester: 5, targetGpa: 2.3 },
  { studentId: '62-2101', fullName: 'Nour Elshamy', email: 'nour.elshamy@student.guc.edu.eg', major: 'DMET', currentSemester: 5, targetGpa: 1.9 },
  { studentId: '62-2102', fullName: 'Adham Raafat', email: 'adham.raafat@student.guc.edu.eg', major: 'DMET', currentSemester: 5, targetGpa: 2.6 },
  { studentId: '61-1103', fullName: 'Malak Ezzat', email: 'malak.ezzat@student.guc.edu.eg', major: 'CS', currentSemester: 7, targetGpa: 1.5 },
  { studentId: '61-1104', fullName: 'Hazem Galal', email: 'hazem.galal@student.guc.edu.eg', major: 'CS', currentSemester: 7, targetGpa: 2.4 },
  { studentId: '60-1105', fullName: 'Jana Wagdy', email: 'jana.wagdy@student.guc.edu.eg', major: 'CS', currentSemester: 9, targetGpa: 1.8 },
  { studentId: '60-1106', fullName: 'Ziad Hamdy', email: 'ziad.hamdy@student.guc.edu.eg', major: 'CS', currentSemester: 9, targetGpa: 2.2 },
  // More students for the tutorial model (Reqs 30, 34-37): two tutorials of one group, two groups, one unassigned.
  { studentId: '62-1103', fullName: 'Omar Fekry', email: 'omar.fekry@student.guc.edu.eg', major: 'CS', currentSemester: 5, targetGpa: 2.0 },
  { studentId: '62-1104', fullName: 'Mariam Adel', email: 'mariam.adel@student.guc.edu.eg', major: 'CS', currentSemester: 5, targetGpa: 1.6 },
  { studentId: '62-2103', fullName: 'Hana Sobhy', email: 'hana.sobhy@student.guc.edu.eg', major: 'DMET', currentSemester: 5, targetGpa: 2.1 },
  { studentId: '61-1105', fullName: 'Nadine Hassan', email: 'nadine.hassan@student.guc.edu.eg', major: 'CS', currentSemester: 7, targetGpa: 1.9 },
  { studentId: '60-1107', fullName: 'Ali Badawy', email: 'ali.badawy@student.guc.edu.eg', major: 'CS', currentSemester: 9, targetGpa: 2.5 },
  { studentId: '62-1105', fullName: 'Mohamed Wissam', email: 'mohamed.wissam@student.guc.edu.eg', major: 'CS', currentSemester: 5, targetGpa: 2.2 },
];

// ---- Standard schedule group assignments (Req 30) ---------------------------
// studentId -> tutorial number in the student's own cohort (major + semester); the study group is
// the one that has that tutorial (CURRENT_TERM_PLAN: e.g. CS 5 Group 1 = Tut 1-3, Group 2 = Tut 4-6).
// Each gets a processed standard schedule copied from that tutorial's timetable, like the
// Coordinator's "assign" (completed swaps below then move students).
// Left unassigned on purpose, so Req 30 "assign" can be tested: Salma Hegazy (CS 5),
// Hazem Galal (CS 7), Hana Sobhy (DMET 5). Mostafa Ayman is deactivated, so he cannot be assigned.
export const groupAssignments = {
  '62-1101': 1, // Karim Mostafa, CS 5 Group 1 Tut 1
  '62-2101': 1, // Nour Elshamy, DMET 5 Group 1 Tut 1
  '62-2102': 3, // Adham Raafat, DMET 5 Group 2 Tut 3
  '61-11184': 1, // Yahia Hosny, CS 7 Group 1 Tut 1
  '61-1103': 3, // Malak Ezzat, CS 7 Group 2 Tut 3
  '60-1105': 1, // Jana Wagdy, CS 9 Group 1 Tut 1
  '60-1106': 3, // Ziad Hamdy, CS 9 Group 2 Tut 3
  '62-1103': 2, // Omar Fekry, CS 5 Group 1 Tut 2 (same group as Karim, other tutorial)
  '62-1104': 4, // Mariam Adel, CS 5 Group 2 Tut 4
  '61-1105': 2, // Nadine Hassan, CS 7 Group 1 Tut 2 (same group as Yahia Hosny)
  '60-1107': 2, // Ali Badawy, CS 9 Group 1 Tut 2 (can also complete Ziad's open request)
  '62-1105': 5, // Mohamed Wissam, CS 5 Group 2 Tut 5
};

// ---- Whole-schedule swap requests (Req 34-39) -------------------------------
// One per normal-student workflow status (Req 6): open, completed, withdrawn. Swaps are between
// tutorials of the requester's cohort, in any study group; fromTutorial = the requester's tutorial
// when they asked. A completed swap exchanges both students' group, tutorial and slots (Req 37).
// Swap activity is dated before the swap deadline (Req 16). Once the deadline has passed, the app blocks
// swaps and an open request expires, so seed.js stores the open examples as Expired; they are Open (and
// completable) only when seeding before the deadline, or with DEV_DEADLINES_OPEN=swap (or all) set when
// seeding and when running the API (open requests then expire at the term end, like swapRequestService).
export const swapRequests = [
  // Before the swap deadline, Jana Wagdy (CS 9 Tut 1) sees this request and can complete it (Req 36, 37).
  { requester: '60-1106', fromTutorial: 3, desiredTutorials: [1, 2], status: 'open', hoursAgo: 6 },
  // Matching and non-matching schedules: Omar Fekry (CS 5 Tut 2) asks for Tut 4 or 5, so Mariam Adel (Tut 4) and
  // Mohamed Wissam (Tut 5) can complete it, while Karim Mostafa (CS 5 Tut 1, same courses but not a desired
  // tutorial) and every other cohort (different courses, Req 34) cannot.
  { requester: '62-1103', fromTutorial: 2, desiredTutorials: [4, 5], status: 'open', hoursAgo: 3 },
  // Across groups: Adham moved to DMET 5 Group 1 Tut 1 and Nour to Group 2 Tut 3.
  { requester: '62-2102', fromTutorial: 3, desiredTutorials: [1], status: 'completed', completedBy: '62-2101', hoursAgo: 50, completedHoursAgo: 26 },
  { requester: '61-1103', fromTutorial: 3, desiredTutorials: [4], status: 'withdrawn', hoursAgo: 72, withdrawnHoursAgo: 40 },
];

// ---- Advising schedules (Req 31-33, 49, 62-82) ------------------------------
// Built by the student's assigned advisor from one study group's lectures and one of its tutorials
// (so they are clash-free): studyGroup = { major, semester, group, tutorial }. sectionsFrom takes a
// course's slots from another cohort's group and tutorial instead.
// seed.js checks prerequisites, mandatory courses, published offerings, clashes and the
// credit-hour allowance (Req 59, 63, 79). One schedule per advising workflow status (Req 6):
//   draft: being built, hidden from the student (Req 31).
//   ready_for_review: the student can see it but it is not final (Req 31, 40).
//   processed: final schedule (Req 31, 49).
//   reopened: was processed, then reopened with a reason; back to a hidden draft (Req 82).
// Students without a schedule here are "Not Started".
export const advisingSchedules = [
  // Farida Ashraf, DMET 5, good standing: the whole DMET 5 plan, 28 of 30 hours.
  {
    studentId: '59-10877',
    state: 'processed',
    studyGroup: { major: 'DMET', semester: 5, group: 2, tutorial: 4 },
    courses: ['CSEN 501', 'CSEN 503', 'CSEN 605', 'DMET 501', 'DMET 502', 'MATH 501'],
  },
  // Mohamed Baron, CS 7, good standing: 28 of 28 hours, with his failed MATH 501 as a mandatory
  // repeat (Req 61, 63). His unattended CSEN 602 is Spring-only, so it cannot be scheduled now.
  // Reopened after processing. His accepted plan and in-progress attempts still exist while CSEN 909 awaits payment.
  {
    studentId: '62-41925',
    state: 'reopened',
    reopenReason: 'Add an elective to the advising schedule.',
    studyGroup: { major: 'CS', semester: 7, group: 2, tutorial: 4 },
    sectionsFrom: { 'MATH 501': { major: 'CS', semester: 5, group: 3, tutorial: 7 } },
    courses: ['MATH 501', 'CSEN 701', 'CSEN 702', 'CSEN 703', 'CSEN 704', 'DMET 502'],
  },
  // Omar Ragab: an unprocessed draft and an approved CSEN 704 request awaiting payment, so his
  // extra-hours page has an "Action needed" request (Req 88-93).
  {
    studentId: '58-6617',
    state: 'draft',
    studyGroup: { major: 'CS', semester: 7, group: 2, tutorial: 4 },
    sectionsFrom: { 'CSEN 501': { major: 'CS', semester: 5, group: 2, tutorial: 1 } },
    courses: ['CSEN 501', 'CSEN 701', 'CSEN 702', 'CSEN 703', 'DMET 502'],
  },
  // Youssef Tamer, CS 5, on probation: 30 - 25% = 22.5, rounded up to 23 hours; 22 chosen.
  // His unattended MATH 401 is a Spring-only course, so it cannot be scheduled this Winter.
  // He has a pending slot-change request below, so his status is Change Request Pending.
  {
    studentId: '59-4432',
    state: 'ready_for_review',
    studyGroup: { major: 'CS', semester: 5, group: 3, tutorial: 7 },
    courses: ['CSEN 501', 'CSEN 503', 'CSEN 605', 'DMET 501', 'MATH 501'],
  },
  // Ahmed Khaled, CS 7, on probation: 28 - 25% = 21 hours; 18 chosen so far.
  {
    studentId: '58-1234',
    state: 'draft',
    studyGroup: { major: 'CS', semester: 7, group: 1, tutorial: 2 },
    courses: ['CSEN 701', 'CSEN 702', 'CSEN 703', 'CSEN 704'],
  },
  // Seif Amr, CS 9, on probation: 24 - 25% = 18 hours. Only his three failed CS 7 courses
  // (mandatory, Req 63) fit: 15 hours. Reopened by the Coordinator after processing.
  {
    studentId: '57-0593',
    state: 'reopened',
    reopenReason: 'Student asked to review his tutorial times with his advisor.',
    studyGroup: { major: 'CS', semester: 7, group: 2, tutorial: 4 },
    courses: ['CSEN 701', 'CSEN 703', 'DMET 502'],
  },
  // Habiba Adel, CS 8: a draft with her mandatory CSEN 703 (its slots assigned) while its
  // removal is pending (Req 69: approval removes it from the draft and frees its seats).
  {
    studentId: '58-4417',
    state: 'draft',
    studyGroup: { major: 'CS', semester: 7, group: 1, tutorial: 2 },
    courses: ['CSEN 703'],
  },
  // Marwan Ehab, CS 7: Ready for Student Review with his mandatory MATH 501 while its removal is pending
  // (Req 69: approval removes it from this unprocessed schedule too; the other courses stay).
  {
    studentId: '59-5021',
    state: 'ready_for_review',
    studyGroup: { major: 'CS', semester: 7, group: 2, tutorial: 4 },
    sectionsFrom: { 'MATH 501': { major: 'CS', semester: 5, group: 3, tutorial: 7 } },
    courses: ['MATH 501', 'CSEN 701', 'CSEN 702'],
  },
  // Extra-hours settlement students (Req 88-97): 26 of 28 hours with the mandatory CSEN 501; CSEN 704 comes
  // from the approved extra-hours request once it is paid or deferred.
  // Nour Fathy: Ready for Student Review, so processing it is blocked until she settles (Req 81).
  {
    studentId: '58-6612',
    state: 'ready_for_review',
    studyGroup: { major: 'CS', semester: 7, group: 2, tutorial: 4 },
    sectionsFrom: { 'CSEN 501': { major: 'CS', semester: 5, group: 2, tutorial: 1 } },
    courses: ['CSEN 501', 'CSEN 701', 'CSEN 702', 'CSEN 703', 'DMET 502'],
  },
  // Youssef Ramy: a draft.
  {
    studentId: '58-6613',
    state: 'draft',
    studyGroup: { major: 'CS', semester: 7, group: 2, tutorial: 4 },
    sectionsFrom: { 'CSEN 501': { major: 'CS', semester: 5, group: 2, tutorial: 1 } },
    courses: ['CSEN 501', 'CSEN 701', 'CSEN 702', 'CSEN 703', 'DMET 502'],
  },
  // Salma Nabil: a draft, 26 of 28 hours; her pending CSEN 704 extra-hours request would make it 30.
  {
    studentId: '58-6614',
    state: 'draft',
    studyGroup: { major: 'CS', semester: 7, group: 2, tutorial: 4 },
    sectionsFrom: { 'CSEN 501': { major: 'CS', semester: 5, group: 2, tutorial: 1 } },
    courses: ['CSEN 501', 'CSEN 701', 'CSEN 702', 'CSEN 703', 'DMET 502'],
  },
  // Hana Mostafa and Karim Fawzy: the same draft as Salma Nabil, with a pending CSEN 704 extra-hours request each.
  ...['58-6615', '58-6616'].map((studentId) => ({
    studentId,
    state: 'draft',
    studyGroup: { major: 'CS', semester: 7, group: 2, tutorial: 4 },
    sectionsFrom: { 'CSEN 501': { major: 'CS', semester: 5, group: 2, tutorial: 1 } },
    courses: ['CSEN 501', 'CSEN 701', 'CSEN 702', 'CSEN 703', 'DMET 502'],
  })),
  // Rawan Tarek and Adham Nasser: the CS 7 courses, Ready for Student Review, each with a pending slot change.
  {
    studentId: '59-6301',
    state: 'ready_for_review',
    studyGroup: { major: 'CS', semester: 7, group: 1, tutorial: 1 },
    courses: ['CSEN 701', 'CSEN 702', 'CSEN 703', 'CSEN 704', 'DMET 502'],
  },
  {
    studentId: '59-6302',
    state: 'ready_for_review',
    studyGroup: { major: 'CS', semester: 7, group: 2, tutorial: 3 },
    courses: ['CSEN 701', 'CSEN 702', 'CSEN 703', 'CSEN 704', 'DMET 502'],
  },
  // Incomplete drafts (Req 70, 79): incomplete: true lets a draft fail validation; seed.js stores the same
  // issues scheduleValidationService reports, and every other schedule must be complete.
  // Nadine Kamal: her removal of MATH 501 was rejected, so her Advisor added it (mandatory first, Req 63, 71)
  // but has not chosen its lecture / tutorial yet (slotsPending): "needs a slot" issues (Req 75-78).
  {
    studentId: '59-6203',
    state: 'draft',
    incomplete: true,
    studyGroup: { major: 'CS', semester: 7, group: 1, tutorial: 1 },
    slotsPending: ['MATH 501'],
    courses: ['MATH 501'],
  },
  // Sherif Magdy: draft just created, no course added yet (his only mandatory course was removed): "empty schedule".
  {
    studentId: '59-6204',
    state: 'draft',
    incomplete: true,
    studyGroup: { major: 'CS', semester: 7, group: 1, tutorial: 1 },
    courses: [],
  },
];

// ---- Full slots (Req 22, 25, 76) ---------------------------------------------
// seed.js sets each section's capacity to the seats its schedules take, so it has no seat left: the
// Administrator sees 0 remaining, and an Advisor (slot assignment, slot-change approval) or a Coordinator
// (assigning a student to that tutorial) is refused. Each must already have students in it.
export const fullSections = [
  // CS 5 Tut 1: Karim Mostafa's standard schedule plus the CSEN 501 repeaters (Omar Ragab, Nour Fathy, ...).
  { courseCode: 'CSEN 501', type: 'tutorial', major: 'CS', semester: 5, groupNumber: 1 },
  // CS 7 Tut 4: the extra-hours students' tutorial; Adham Nasser's pending CSEN 701 change cannot move him there.
  { courseCode: 'CSEN 701', type: 'tutorial', major: 'CS', semester: 7, groupNumber: 4 },
];

// ---- Slot-change requests (Req 40-48) ---------------------------------------
// Only on a schedule that is Ready for Student Review, before the advising deadline (Req 40).
export const slotChangeRequests = [
  { studentId: '59-4432', courseCode: 'CSEN 501', componentType: 'tutorial', preferenceNote: 'A Sunday tutorial would suit me better, if one has seats.', hoursAgo: 4 },
  { studentId: '59-6301', courseCode: 'CSEN 702', componentType: 'tutorial', preferenceNote: 'My CSEN 702 tutorial is right after a long lab; any later tutorial would help.', hoursAgo: 2 },
  { studentId: '59-6302', courseCode: 'CSEN 701', componentType: 'tutorial', preferenceNote: 'I commute from 6th of October; an afternoon tutorial would be easier to reach.', hoursAgo: 9 },
  // Withdrawn by the student (withdrawnHoursAgo): Rawan asked to move her CSEN 703 tutorial, then kept it.
  { studentId: '59-6301', courseCode: 'CSEN 703', componentType: 'tutorial', preferenceNote: 'Could I move to a morning CSEN 703 tutorial?', hoursAgo: 20, withdrawnHoursAgo: 16 },
  // Decided by the student's Advisor (Req 48). decision.toNumber = the replacement Tut / Lab number in the
  // student's cohort; approval moves the slot (and its seat) like slotChangeDecisionService.approveSlotChange.
  {
    studentId: '59-6301', courseCode: 'CSEN 704', componentType: 'lab', preferenceNote: 'I would like a later CSEN 704 lab, closer to my other classes.', hoursAgo: 40,
    decision: { status: 'approved', toNumber: 2, hoursAgo: 36, note: 'Moved to Lab 2; it has seats and does not clash with your other classes.' },
  },
  {
    studentId: '59-6302', courseCode: 'CSEN 703', componentType: 'tutorial', preferenceNote: 'Can I join a CSEN 703 tutorial with my project team?', hoursAgo: 30,
    decision: { status: 'rejected', hoursAgo: 26, note: 'Tutorials are not changed to join a project team; you keep your current CSEN 703 tutorial.' },
  },
];

// ---- Mandatory-course removal requests (Req 64-69) for the current term -----
// Made by the student's assigned Advisor before the advising deadline (Req 64); hoursAgo counts back
// from the deadline once it has passed. seed.js checks each reason against the transcript with the
// R64 rules. decision (optional) = the Coordinator's answer (Req 69); none = still pending.
// Habiba's and Marwan's pending courses are in unprocessed schedules, so approving them changes the schedule.
export const mandatoryRemovalRequests = [
  // Pending: Malak Hossam's status becomes Pending Approval (Req 6).
  {
    studentId: '58-3456', courseCode: 'CSEN 501', reason: 'second_makeup_eligible', hoursAgo: 20,
    details: 'She failed CSEN 501 in the regular exam and the first makeup, and it is her only failed course that season, so she is entitled to the second makeup instead of repeating it.',
  },
  // Pending, course in a DRAFT: approval removes CSEN 703 (4 h) from Habiba Adel's draft and frees its 2 seats.
  {
    studentId: '58-4417', courseCode: 'CSEN 703', reason: 'first_makeup_eligible', hoursAgo: 30,
    details: 'She failed CSEN 703 in the regular exam only. Every student gets a first makeup, so it should not be mandatory before she sits it.',
  },
  // Pending, course in a READY FOR STUDENT REVIEW schedule: approval removes MATH 501 from it.
  {
    studentId: '59-5021', courseCode: 'MATH 501', reason: 'second_makeup_eligible', hoursAgo: 10,
    details: 'He failed MATH 501 in the regular exam and the first makeup. It is his only failed course that season, so he is entitled to the second makeup.',
  },
  // Approved: CSEN 602 is no longer mandatory for Mariam Youssef this term.
  {
    studentId: '58-2210', courseCode: 'CSEN 602', reason: 'deferral_over_157_hours', hoursAgo: 120,
    details: 'She has completed more than 157 credit hours; she asks to defer CSEN 602 to a later term.',
    decision: { status: 'approved', hoursAgo: 96, note: 'Approved: over 157 completed hours, deferral allowed. Plan CSEN 602 for Spring.' },
  },
  // Rejected: CSEN 102 stays mandatory for Hassan Walid.
  {
    studentId: '61-7788', courseCode: 'CSEN 102', reason: 'first_makeup_eligible', hoursAgo: 72,
    details: 'He missed the regular exam and has not taken a makeup yet.',
    decision: { status: 'rejected', note: 'Rejected: his absence from the exam was not excused, so CSEN 102 stays mandatory.', hoursAgo: 48 },
  },
  // More for the Requests page: two pending, one rejected, one approved (none has a schedule yet).
  {
    studentId: '59-6201', courseCode: 'CSEN 605', reason: 'first_makeup_eligible', hoursAgo: 6,
    details: 'She failed CSEN 605 in the regular exam only and has not sat the first makeup yet.',
  },
  {
    studentId: '59-6202', courseCode: 'DMET 501', reason: 'second_makeup_eligible', hoursAgo: 15,
    details: 'He failed DMET 501 in the regular exam and the first makeup; it is his only failed course that season.',
  },
  {
    studentId: '59-6203', courseCode: 'MATH 501', reason: 'first_makeup_eligible', hoursAgo: 40,
    details: 'She failed MATH 501 in the regular exam and wants to sit the first makeup instead of repeating it.',
    decision: { status: 'rejected', hoursAgo: 28, note: 'Rejected: the MATH 501 first makeup was already held this term, so the course stays mandatory.' },
  },
  {
    studentId: '59-6204', courseCode: 'CSEN 503', reason: 'second_makeup_eligible', hoursAgo: 70,
    details: 'He failed CSEN 503 in the regular exam and the first makeup; it is his only failed course that season.',
    decision: { status: 'approved', hoursAgo: 50, note: 'Approved: one failed course that season, so he sits the second makeup.' },
  },
];

// ---- Scheduling preferences (Req 57, 58) for the current term ---------------
// priority 1 = most important. Times are minutes since midnight. course = course code.
export const schedulingPreferences = [
  {
    studentId: '60-5566', // Laila Sherif
    note: 'I work part-time on Thursdays.',
    items: [
      { kind: 'day_off', day: 'THU', priority: 1 },
      { kind: 'avoided_time_range', startMinute: 945, endMinute: 1035, priority: 2, note: 'Long commute home' },
    ],
  },
  {
    studentId: '57-0593', // Seif Amr
    items: [
      { kind: 'preferred_time_range', startMinute: 495, endMinute: 795, priority: 1 },
      { kind: 'avoided_day', day: 'SAT', priority: 2 },
    ],
  },
  {
    studentId: '62-41925', // Mohamed Baron
    note: 'Same tutorial group as my project partner if possible.',
    items: [
      { kind: 'preferred_group', course: 'CSEN 702', componentType: 'tutorial', groupNumber: 2, priority: 1 },
      { kind: 'preferred_day', day: 'SUN', priority: 2 },
    ],
  },
];

/* ================================================================== */
/* Sprint 3: bachelor topic selection (Bachleor.md, B1-B9)            */
/* Built by seed/bachelor.js: one published cycle for the next term   */
/* (Spring 2026/2027), open for proposals and ranking when seeded.    */
/* ================================================================== */

// Normal students in semester 7 take part automatically (B1). Ties on purpose: Amr Sameh / Basma Fouad and
// Seif Ashraf / Rowan Khalil get exactly the same GPA (uniformGrades), so the lower student ID wins (B7).
// Existing CS 7 normal students (Yahia Hosny, Malak Ezzat, Hazem Galal, Nadine Hassan) take part too.
export const bachelorNormalStudents = [
  { studentId: '61-3101', fullName: 'Kenzy Wael', email: 'kenzy.wael@student.guc.edu.eg', major: 'CS', currentSemester: 7, targetGpa: 1.3 },
  { studentId: '61-3102', fullName: 'Amr Sameh', email: 'amr.sameh@student.guc.edu.eg', major: 'CS', currentSemester: 7, targetGpa: 1.7, uniformGrades: true },
  { studentId: '61-3103', fullName: 'Basma Fouad', email: 'basma.fouad@student.guc.edu.eg', major: 'CS', currentSemester: 7, targetGpa: 1.7, uniformGrades: true },
  { studentId: '61-3104', fullName: 'Youssef Hatem', email: 'youssef.hatem@student.guc.edu.eg', major: 'CS', currentSemester: 7, targetGpa: 3.0 },
  { studentId: '61-4101', fullName: 'Laila Mansour', email: 'laila.mansour@student.guc.edu.eg', major: 'DMET', currentSemester: 7, targetGpa: 1.3 },
  { studentId: '61-4102', fullName: 'Seif Ashraf', email: 'seif.ashraf@student.guc.edu.eg', major: 'DMET', currentSemester: 7, targetGpa: 2.0, uniformGrades: true },
  { studentId: '61-4103', fullName: 'Rowan Khalil', email: 'rowan.khalil@student.guc.edu.eg', major: 'DMET', currentSemester: 7, targetGpa: 2.0, uniformGrades: true },
  { studentId: '61-4104', fullName: 'Omar Nader', email: 'omar.nader@student.guc.edu.eg', major: 'DMET', currentSemester: 7, targetGpa: 2.8 },
  // Demo (step 5): more DMET students than DMET seats, so the release leaves someone without a topic (manual
  // assignment), some get a topic they didn't rank (no-preference pass), and Habiba never ranks at all.
  { studentId: '61-4105', fullName: 'Farah Adel', email: 'farah.adel@student.guc.edu.eg', major: 'DMET', currentSemester: 7, targetGpa: 1.7 },
  { studentId: '61-4106', fullName: 'Karim Hany', email: 'karim.hany@student.guc.edu.eg', major: 'DMET', currentSemester: 7, targetGpa: 2.3 },
  { studentId: '61-4107', fullName: 'Mariam Tawfik', email: 'mariam.tawfik@student.guc.edu.eg', major: 'DMET', currentSemester: 7, targetGpa: 2.7 },
  { studentId: '61-4108', fullName: 'Ziad Fouad', email: 'ziad.fouad@student.guc.edu.eg', major: 'DMET', currentSemester: 7, targetGpa: 3.0 },
  { studentId: '61-4109', fullName: 'Nour Samir', email: 'nour.samir@student.guc.edu.eg', major: 'DMET', currentSemester: 7, targetGpa: 2.0 },
  { studentId: '61-4110', fullName: 'Habiba Maher', email: 'habiba.maher@student.guc.edu.eg', major: 'DMET', currentSemester: 7, targetGpa: 3.3 },
  { studentId: '61-4111', fullName: 'Ahmed Fathi', email: 'ahmed.fathi@student.guc.edu.eg', major: 'DMET', currentSemester: 7, targetGpa: 2.5 },
  { studentId: '61-4112', fullName: 'Salma Ragab', email: 'salma.ragab@student.guc.edu.eg', major: 'DMET', currentSemester: 7, targetGpa: 1.9 },
  { studentId: '61-3105', fullName: 'Ali Hassan', email: 'ali.hassan@student.guc.edu.eg', major: 'CS', currentSemester: 7, targetGpa: 2.1 },
  { studentId: '61-3106', fullName: 'Lina Magdy', email: 'lina.magdy@student.guc.edu.eg', major: 'CS', currentSemester: 7, targetGpa: 2.6 },
  { studentId: '61-3107', fullName: 'Tamer Wael', email: 'tamer.wael@student.guc.edu.eg', major: 'CS', currentSemester: 7, targetGpa: 1.9 },
];

// Advising students take part only once their Advisor added the bachelor project for the cycle's term (B1, R60).
// bachelorRegistration: true = registered for the next term's bachelor project (as R60 "register for Spring" does).
// Mazen Adel is eligible for the project (R59) but NOT registered: his Advisor (Dr. Karim Adel) can register it
// on his Bachelor project tab, and he then joins the cycle.
export const bachelorAdvisingStudents = [
  { studentId: '59-7301', fullName: 'Hassan Ehab', major: 'CS', currentSemester: 7, targetGpa: 2.4, advisingReasons: ['transfer'], transfer: { fromMajor: 'Mechatronics', fromUniversity: 'GUC' }, advisor: 0, bachelorRegistration: true },
  { studentId: '59-7302', fullName: 'Dalia Samy', major: 'DMET', currentSemester: 7, targetGpa: 2.6, advisingReasons: ['transfer'], transfer: { fromMajor: 'Applied Arts', fromUniversity: 'Helwan University' }, advisor: 2, bachelorRegistration: true },
  { studentId: '59-7303', fullName: 'Mazen Adel', major: 'CS', currentSemester: 7, targetGpa: 2.5, advisingReasons: ['transfer'], transfer: { fromMajor: 'Computer Engineering', fromUniversity: 'GUC' }, advisor: 1 },
  { studentId: '59-7304', fullName: 'Rana Galal', major: 'DMET', currentSemester: 7, targetGpa: 2.6, advisingReasons: ['transfer'], transfer: { fromMajor: 'Architecture', fromUniversity: 'Cairo University' }, advisor: 3, bachelorRegistration: true },
];

// B9: an inactive doctor. His topic is flagged for the Coordinator, who may replace him at any time.
export const bachelorInactiveDoctors = [
  { fullName: 'Dr. Fady Ramzy', email: 'fady.ramzy@guc.edu.eg', department: 'CSEN' },
];

// The cycle's dates count from the moment the seed runs (B1): opened 2 days ago, proposals close in 10 days,
// ranking in 21, release in 35 (each pulled earlier if the term starts sooner).
export const bachelorCycle = { opensInDays: -2, proposalDeadlineInDays: 10, rankingDeadlineInDays: 21, releaseInDays: 35, rankCount: 10 };

// supervisor / coSupervisor: Instructor emails. status defaults to 'open'. recommended: course codes.
export const bachelorTopics = [
  {
    title: 'Explainable Fraud Detection for Card Payments', type: 'research', majors: ['CS'], capacity: 1,
    supervisor: 'ahmed.fathy@guc.edu.eg', coSupervisor: 'hana.tarek@guc.edu.eg',
    description: 'Train a fraud classifier on anonymised card transactions and explain each alert with feature attributions, so an analyst can see why a payment was flagged. Compare accuracy and explanation quality across three model families.',
    skills: ['Python', 'Machine Learning', 'SHAP'], recommended: ['CSEN 905', 'MATH 401'],
  },
  {
    title: 'Compiler Optimisations for a Teaching Language', type: 'research', majors: ['CS'], capacity: 2,
    supervisor: 'sherif.nagy@guc.edu.eg', coSupervisor: 'khaled.mansour@guc.edu.eg',
    description: 'Extend the compiler of a small teaching language with constant folding, dead-code elimination and register allocation, and measure the speed-up on a benchmark of student programs.',
    skills: ['C++', 'LLVM', 'Compilers'], recommended: ['CSEN 403', 'CSEN 1003'],
  },
  {
    title: 'Secure Campus Wi-Fi Onboarding', type: 'development', majors: ['CS'], capacity: 1,
    supervisor: 'tamer.elshazly@guc.edu.eg', coSupervisor: 'salma.reda@guc.edu.eg',
    description: 'Design a self-service onboarding flow that issues per-device certificates for the campus network instead of shared passwords, and evaluate it against common Wi-Fi attacks.',
    skills: ['Networking', 'Security', 'PKI'], recommended: ['CSEN 503', 'CSEN 1001'],
  },
  {
    title: 'Real-time Bus Tracking for GUC Shuttles', type: 'development', majors: ['CS', 'DMET'], capacity: 3,
    supervisor: 'dina.kamel@guc.edu.eg', coSupervisor: 'kareem.lotfy@guc.edu.eg',
    description: 'Build a mobile app and a small backend that show where each university shuttle is, predict arrival times from past trips, and notify students when their bus is close.',
    skills: ['React Native', 'Node.js', 'Maps'], recommended: ['CSEN 915', 'CSEN 704'],
  },
  {
    title: 'Arabic Sentiment Analysis with Transformers', type: 'research', majors: ['CS'], capacity: 2,
    supervisor: 'rania.abdelaziz@guc.edu.eg', coSupervisor: 'youssef.nabil@guc.edu.eg',
    description: 'Fine-tune transformer models on Egyptian Arabic social-media posts, handle dialect and code-switching, and compare the results with multilingual baselines.',
    skills: ['Python', 'NLP', 'PyTorch'], recommended: ['CSEN 909', 'CSEN 905'],
  },
  {
    title: 'Smart Grid Load Forecasting', type: 'industry', majors: ['CS'], capacity: 1, location: 'company', partner: 'Schneider Electric Egypt',
    supervisor: 'hossam.eldin@guc.edu.eg', coSupervisor: 'ali.mansour@guc.edu.eg',
    description: 'Work with the partner\'s energy team to forecast hourly electricity demand for a district from weather and calendar data, and deploy the model behind a monitoring dashboard.',
    skills: ['Time series', 'Python', 'Dashboards'], recommended: ['MATH 401', 'CSEN 905'],
  },
  {
    title: 'Distributed Database Benchmarking', type: 'research', majors: ['CS'], capacity: 1,
    supervisor: 'ahmed.fathy@guc.edu.eg',
    description: 'Benchmark three distributed databases under partitions and node failures, measuring latency, throughput and consistency anomalies with a reproducible test harness.',
    skills: ['Databases', 'Docker', 'Go'], recommended: ['CSEN 501', 'CSEN 604'],
  },
  {
    title: 'Automated Grading for Programming Labs', type: 'development', majors: ['CS'], capacity: 2,
    supervisor: 'sherif.nagy@guc.edu.eg', coSupervisor: 'mostafa.adly@guc.edu.eg',
    description: 'Create a sandboxed grader that runs student submissions against hidden tests, detects plagiarism between submissions and gives line-level feedback within seconds.',
    skills: ['Java', 'Docker', 'Testing'], recommended: ['CSEN 202', 'CSEN 401'],
  },
  {
    title: 'Embedded Vision for Traffic Counting', type: 'research', majors: ['CS'], capacity: 1, location: 'guc_berlin',
    supervisor: 'hossam.eldin@guc.edu.eg', coSupervisor: 'dina.fawzy@guc.edu.eg',
    description: 'Run a compact object detector on a low-power board to count cars, bikes and pedestrians at a junction, and study the trade-off between accuracy, frame rate and power use. Hosted at the GUC Berlin campus.',
    skills: ['Embedded C', 'Computer Vision', 'Edge AI'], recommended: ['CSEN 701', 'CSEN 702'],
  },
  {
    title: 'Blockchain-based Certificate Verification', type: 'development', majors: ['CS'], capacity: 1,
    supervisor: 'tamer.elshazly@guc.edu.eg',
    description: 'Issue graduation certificates as signed records anchored on a public blockchain so that employers can verify them without contacting the university, while keeping personal data off-chain.',
    skills: ['Solidity', 'Cryptography'], recommended: ['CSEN 913'],
  },
  {
    title: 'Cloud Cost Optimiser for Student Projects', type: 'industry', majors: ['CS'], capacity: 2, partner: 'Vodafone Egypt',
    supervisor: 'dina.kamel@guc.edu.eg', coSupervisor: 'hana.tarek@guc.edu.eg',
    description: 'Analyse the partner\'s cloud usage data, recommend cheaper instance types and schedules, and build a tool that applies the safe recommendations automatically.',
    skills: ['AWS', 'Python', 'Data analysis'], recommended: ['CSEN 911'],
  },
  {
    title: 'Static Analysis for JavaScript Security', type: 'research', majors: ['CS'], capacity: 1, status: 'draft',
    supervisor: 'rania.abdelaziz@guc.edu.eg',
    description: 'Find injection and prototype-pollution bugs in Node.js packages with a static taint analysis, and report the vulnerabilities found in popular open-source libraries.',
    skills: ['JavaScript', 'Program analysis'], recommended: ['CSEN 403'],
  },
  {
    title: 'Legacy Course Portal Migration', type: 'development', majors: ['CS'], capacity: 1, status: 'withdrawn',
    withdrawNote: 'Merged into "Automated Grading for Programming Labs".',
    supervisor: 'ahmed.fathy@guc.edu.eg',
    description: 'Migrate the old course portal to a modern web stack while keeping every existing link and file working, and document the migration steps for the IT team.',
    skills: ['React', 'Node.js'], recommended: ['CSEN 704'],
  },
  {
    title: 'Fault-tolerant IoT Sensor Network', type: 'research', majors: ['CS'], capacity: 1,
    supervisor: 'fady.ramzy@guc.edu.eg',
    description: 'Design a sensor network that keeps reporting when nodes fail or batteries run low, using redundant routing and adaptive sampling, and test it on a small lab deployment.',
    skills: ['IoT', 'Networking', 'C'], recommended: ['CSEN 503', 'CSEN 701'],
  },
  {
    title: 'Volumetric Video Streaming for VR', type: 'research', majors: ['DMET'], capacity: 1,
    supervisor: 'yasmine.kamal@guc.edu.eg', coSupervisor: 'amr.zaki@guc.edu.eg',
    description: 'Compress and stream volumetric video to a VR headset over Wi-Fi, adapting quality to the viewer\'s position and the available bandwidth, and measure the perceived quality with users.',
    skills: ['Unity', 'Video coding', 'VR'], recommended: ['DMET 907', 'DMET 703'],
  },
  {
    title: 'Procedural City Generation for Games', type: 'development', majors: ['DMET'], capacity: 2,
    supervisor: 'hany.saad@guc.edu.eg', coSupervisor: 'nourhan.essam@guc.edu.eg',
    description: 'Generate believable city layouts, roads and buildings from a few parameters, and integrate the generator into a game engine with tools for designers to adjust the result.',
    skills: ['Unreal Engine', 'C++', 'Procedural generation'], recommended: ['DMET 905', 'DMET 702'],
  },
  {
    title: 'Sign Language Recognition from Video', type: 'research', majors: ['CS', 'DMET'], capacity: 2,
    supervisor: 'sherif.galal@guc.edu.eg', coSupervisor: 'hana.magdy@guc.edu.eg',
    description: 'Recognise Egyptian Sign Language words from webcam video using pose estimation and sequence models, and build a demo that subtitles a signer in real time.',
    skills: ['Deep Learning', 'OpenCV', 'Python'], recommended: ['DMET 901', 'CSEN 907'],
  },
  {
    title: 'Accessible Museum Guide in AR', type: 'industry', majors: ['DMET'], capacity: 1, location: 'company', partner: 'Grand Egyptian Museum',
    supervisor: 'laila.fouad@guc.edu.eg', coSupervisor: 'farida.samir@guc.edu.eg',
    description: 'Design an augmented-reality guide for visitors with visual or hearing impairments, with audio descriptions and sign-language overlays, tested on site with the partner\'s visitors.',
    skills: ['ARKit', 'Accessibility', 'UX research'], recommended: ['DMET 907', 'DMET 911'],
  },
  {
    title: 'Medical Image Denoising with Diffusion Models', type: 'research', majors: ['DMET'], capacity: 1, location: 'guc_berlin',
    supervisor: 'yasmine.kamal@guc.edu.eg',
    description: 'Remove noise from low-dose CT scans with diffusion models while keeping diagnostic detail, and compare the results with classical filters using radiologists\' ratings. Hosted at the GUC Berlin campus.',
    skills: ['PyTorch', 'Image processing'], recommended: ['DMET 1001', 'DMET 603'],
  },
  {
    title: 'Spatial Audio for Online Lectures', type: 'research', majors: ['DMET'], capacity: 1,
    supervisor: 'sherif.galal@guc.edu.eg', coSupervisor: 'amr.zaki@guc.edu.eg',
    description: 'Place each speaker of an online meeting in a virtual room with spatial audio and test whether it improves how well students follow discussions with several speakers.',
    skills: ['Audio DSP', 'WebRTC'], recommended: ['DMET 1003', 'DMET 603'],
  },
  {
    title: 'Usability Study of the GUC Student Portal', type: 'research', majors: ['DMET'], capacity: 2,
    supervisor: 'laila.fouad@guc.edu.eg',
    description: 'Run task-based usability tests of the student portal with real students, measure success rates and satisfaction, and deliver a redesigned prototype backed by the findings.',
    skills: ['UX research', 'Figma'], recommended: ['DMET 911', 'DMET 601'],
  },
  {
    title: 'Motion Capture Clean-up Tool', type: 'development', majors: ['DMET'], capacity: 1, status: 'draft',
    supervisor: 'hany.saad@guc.edu.eg',
    description: 'Detect and fix jitter, foot sliding and marker swaps in motion-capture recordings automatically, inside a plug-in for a common animation package.',
    skills: ['Python', 'Animation'], recommended: ['DMET 702'],
  },
  {
    title: 'Gesture-controlled Presentation Software', type: 'development', majors: ['CS', 'DMET'], capacity: 1,
    supervisor: 'dina.kamel@guc.edu.eg', coSupervisor: 'nourhan.essam@guc.edu.eg',
    description: 'Control slides, a laser pointer and annotations with hand gestures seen by a laptop camera, with a calibration step and an evaluation of accuracy in real lecture halls.',
    skills: ['MediaPipe', 'Electron'], recommended: ['DMET 901'],
  },
  {
    title: 'Football Analytics from Broadcast Video', type: 'research', majors: ['CS', 'DMET'], capacity: 1,
    supervisor: 'sherif.galal@guc.edu.eg', coSupervisor: 'kareem.lotfy@guc.edu.eg',
    description: 'Track players and the ball in televised matches, map them onto the pitch and compute team statistics such as possession zones and pressing intensity.',
    skills: ['Computer Vision', 'Tracking', 'Python'], recommended: ['DMET 901', 'CSEN 905'],
  },
];

// B5 proposals (step 3). hoursAfterOpen: when it was submitted; decidedHoursAfterOpen: the Coordinator's decision.
// Kenzy Wael's is accepted, so she has a reserved topic and does not rank; Youssef Hatem's was rejected (he ranks
// instead); Laila Mansour and Dalia Samy wait for the Coordinator (Laila also ranked, as a backup).
export const bachelorProposals = [
  {
    student: '61-3101', status: 'accepted', hoursAfterOpen: 3, decidedHoursAfterOpen: 20,
    title: 'Arabic Speech-to-Text for Lecture Captions', type: 'research', supervisor: 'rania.abdelaziz@guc.edu.eg', coSupervisor: 'youssef.nabil@guc.edu.eg',
    skills: ['Python', 'Speech recognition', 'PyTorch'],
    description: 'Caption recorded GUC lectures automatically in Egyptian Arabic and English, handling code-switching between the two languages and marking speaker turns, then measure the word error rate on real lectures.',
    motivation: 'I built a small Arabic speech dataset during my internship and want to turn it into a tool students actually use. Captions would help students who miss words in large lecture halls and students with hearing impairments.',
    note: 'A clear, well-scoped proposal. Dr. Rania Abdelaziz agreed to supervise.',
  },
  {
    student: '61-3104', status: 'rejected', hoursAfterOpen: 5, decidedHoursAfterOpen: 22,
    title: 'A Social Network for GUC Students', type: 'development', supervisor: 'dina.kamel@guc.edu.eg',
    skills: ['React', 'Node.js'],
    description: 'Build a social network where GUC students can share posts, join groups for their courses and message each other, with a mobile-friendly web interface.',
    motivation: 'Students use many different chat groups for their courses and information gets lost. One place for course groups would make it easier to find notes and announcements.',
    note: 'Too broad for a bachelor project and close to existing tools. Please rank the catalogue topics, for example "Automated Grading for Programming Labs".',
  },
  {
    student: '61-4101', status: 'pending', hoursAfterOpen: 30,
    title: 'AI-assisted Level Design for Mobile Games', type: 'development', supervisor: 'hany.saad@guc.edu.eg', coSupervisor: 'nourhan.essam@guc.edu.eg',
    skills: ['Unity', 'Procedural generation', 'C#'],
    description: 'Generate playable puzzle levels for a mobile game with a constraint solver, let designers tweak them in the editor, and measure difficulty with automated play-testing agents.',
    motivation: 'I have published two small games and level design was always the slowest part. I want to study how far generated levels can go before players notice, and I already know Unity well.',
  },
  {
    student: '59-7302', status: 'pending', hoursAfterOpen: 36,
    title: 'Interactive Data Comics for Science Communication', type: 'research', supervisor: 'laila.fouad@guc.edu.eg',
    skills: ['D3.js', 'UX research'],
    description: 'Design interactive data comics that explain scientific findings step by step, and run a study comparing how well readers understand them against ordinary charts and text.',
    motivation: 'Before transferring to GUC I studied applied arts, and I want to combine illustration with data visualisation. This topic uses both and fits the DMET human-computer interaction courses.',
  },
  {
    student: '61-3107', status: 'pending', hoursAfterOpen: 40,
    title: 'Predictive Maintenance for Metro Escalators', type: 'industry', location: 'company', partner: 'Cairo Metro',
    supervisor: 'hossam.eldin@guc.edu.eg', coSupervisor: 'ali.mansour@guc.edu.eg', skills: ['Time series', 'IoT', 'Python'],
    description: 'Predict escalator failures from vibration and current sensors installed by the partner, so maintenance can be planned before breakdowns, and evaluate the model on a year of logged faults.',
    motivation: 'I trained with Cairo Metro last summer and saw how often escalators stop at peak hours. They agreed to share sensor data, and the project uses the time-series and IoT skills from my electives.',
  },
  {
    student: '61-4106', status: 'withdrawn', hoursAfterOpen: 8, withdrawnHoursAfterOpen: 30,
    title: 'Generative Music for Indie Games', type: 'research', supervisor: 'sherif.galal@guc.edu.eg',
    skills: ['Audio DSP', 'Machine Learning'],
    description: 'Generate adaptive background music that follows the action of a game, and compare players\' engagement with generated and hand-made soundtracks.',
    motivation: 'I compose music for student game jams and want to combine it with what I learned in the audio and signal-processing courses. I withdrew it to rank the catalogue topics instead.',
  },
];

// B6 rankings (step 3): `first` = the student's top choices in order, then the rest of the rankable topics of their
// major by title until `total`. Complete (10), incomplete and missing rankings, and ties set up for B7:
// Amr Sameh and Basma Fouad (same GPA) both put the 1-seat "Explainable Fraud Detection" first, and so do
// Seif Ashraf and Rowan Khalil (same GPA) with "Accessible Museum Guide in AR".
// No ranking: Yahia Hosny, Omar Nader, Dalia Samy (pending proposal), Kenzy Wael (accepted proposal).
export const bachelorRankings = [
  { student: '61-1103', first: ['Explainable Fraud Detection for Card Payments', 'Arabic Sentiment Analysis with Transformers'], total: 10 },
  { student: '61-3102', first: ['Explainable Fraud Detection for Card Payments', 'Sign Language Recognition from Video'], total: 10 },
  { student: '61-3103', first: ['Explainable Fraud Detection for Card Payments', 'Real-time Bus Tracking for GUC Shuttles'], total: 10 },
  { student: '61-1105', first: ['Cloud Cost Optimiser for Student Projects', 'Smart Grid Load Forecasting'], total: 7 },
  { student: '61-1104', first: ['Secure Campus Wi-Fi Onboarding'], total: 3 },
  { student: '61-3104', first: ['Automated Grading for Programming Labs'], total: 4 },
  { student: '59-7301', first: ['Real-time Bus Tracking for GUC Shuttles', 'Gesture-controlled Presentation Software'], total: 6 },
  { student: '61-4101', first: ['Volumetric Video Streaming for VR', 'Procedural City Generation for Games'], total: 10 },
  { student: '61-4102', first: ['Accessible Museum Guide in AR', 'Spatial Audio for Online Lectures'], total: 10 },
  { student: '61-4103', first: ['Accessible Museum Guide in AR', 'Medical Image Denoising with Diffusion Models'], total: 10 },
  // Demo (step 5)
  { student: '61-4105', first: ['Usability Study of the GUC Student Portal', 'Procedural City Generation for Games'], total: 10 },
  { student: '61-4106', first: ['Procedural City Generation for Games', 'Spatial Audio for Online Lectures'], total: 5 },
  { student: '61-4107', first: ['Medical Image Denoising with Diffusion Models', 'Sign Language Recognition from Video'], total: 10 },
  { student: '61-4108', first: ['Volumetric Video Streaming for VR', 'Accessible Museum Guide in AR'], total: 2 },
  { student: '61-4109', first: ['Sign Language Recognition from Video', 'Usability Study of the GUC Student Portal'], total: 10 },
  { student: '61-4111', first: ['Football Analytics from Broadcast Video', 'Gesture-controlled Presentation Software'], total: 4 },
  { student: '61-4112', first: ['Spatial Audio for Online Lectures', 'Procedural City Generation for Games'], total: 10 },
  { student: '59-7304', first: ['Usability Study of the GUC Student Portal'], total: 3 },
  { student: '61-3105', first: ['Embedded Vision for Traffic Counting', 'Distributed Database Benchmarking'], total: 10 },
  { student: '61-3106', first: ['Arabic Sentiment Analysis with Transformers'], total: 6 },
  { student: '61-3107', first: ['Smart Grid Load Forecasting', 'Cloud Cost Optimiser for Student Projects'], total: 5 },
];
