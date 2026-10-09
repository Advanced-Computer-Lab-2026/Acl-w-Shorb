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

const DISCIPLINE_BY_PREFIX = {
  CSEN: 'cs', CSIS: 'cs', DMET: 'media', MATH: 'math',
  PHYS: 'physics', PHYSp: 'physics', PHYSt: 'physics', CHEMp: 'chemistry', CHEMt: 'chemistry',
  ELCT: 'electronics', COMM: 'communication', EDPT: 'engineering', ENGD: 'engineering',
  MNGT: 'management', HUMA: 'management',
  AS: 'english', SM: 'english', RPW: 'english', CPS: 'english', DE: 'german',
};

// Semesters 1, 3, 5 … run in Winter; 2, 4, 6 … in Spring. Electives run in both.
function seasonsFor(placements, courseType) {
  if (courseType === 'elective') return ['winter', 'spring'];
  return [...new Set(placements.map((p) => (p.semester % 2 ? 'winter' : 'spring')))];
}

const toCourse = (courseType) => ([code, name, lecture, tutorial, lab, creditHours, placements, prerequisites]) => ({
  code,
  name,
  creditHours,
  contactHours: { lecture, tutorial, lab },
  courseType,
  discipline: DISCIPLINE_BY_PREFIX[code.split(' ')[0]] || 'other',
  placements,
  offeringSeasons: seasonsFor(placements, courseType),
  prerequisiteCodes: prerequisites, // resolved to ObjectIds by seed.js
});

export const courses = [
  ...coreRows.map(toCourse('core')),
  ...humaRows.map(toCourse('huma')),
  ...electiveRows.map(toCourse('elective')),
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
  { studentId: '58-2210', fullName: 'Mariam Youssef', major: 'DMET', currentSemester: 7, targetGpa: 2.9, advisingReasons: ['more_than_two_failed_in_season'], advisor: 2 },
  { studentId: '59-4432', fullName: 'Youssef Tamer', major: 'CS', currentSemester: 5, targetGpa: 3.92, advisingReasons: ['probation', 'unattended_courses'], advisor: 1 },
  { studentId: '59-10877', fullName: 'Farida Ashraf', major: 'DMET', currentSemester: 5, targetGpa: 2.45, advisingReasons: ['transfer'], advisor: 3, transfer: { fromMajor: 'Engineering', fromUniversity: 'Cairo University' } },
  { studentId: '60-3321', fullName: 'Omar Hesham', major: 'UNDECLARED', currentSemester: 3, targetGpa: 2.1, advisingReasons: ['undeclared_major'], advisor: 4 },
  { studentId: '60-5566', fullName: 'Laila Sherif', major: 'CS', currentSemester: 3, targetGpa: 4.1, advisingReasons: ['probation'], advisor: 0 },
  { studentId: '61-7788', fullName: 'Hassan Walid', major: 'DMET', currentSemester: 2, targetGpa: 3.2, advisingReasons: ['unattended_courses'], advisor: 2 },
  { studentId: '61-12345', fullName: 'Nada Mahmoud', major: 'CS', currentSemester: 1, targetGpa: 1.8, advisingReasons: ['transfer'], advisor: null, transfer: { fromMajor: 'Pharmacy', fromUniversity: 'GUC' } },
  { studentId: '57-0593', fullName: 'Seif Amr', major: 'CS', currentSemester: 9, targetGpa: 3.85, advisingReasons: ['probation', 'more_than_two_failed_in_season'], advisor: 1 },
  { studentId: '57-8890', fullName: 'Rana Mostafa', major: 'DMET', currentSemester: 8, targetGpa: 2.7, advisingReasons: ['more_than_two_failed_in_season'], advisor: 3, enrollmentStatus: 'inactive' },
  // Transcript edge cases (Req 54, 55, 61) and wallet history (Req 89). Advising, not normal: his latest
  // MATH 501 attempt is failed and CSEN 602 is unattended, so he has mandatory courses (Req 59, 61),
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
      // Latest outcome remains failed, so it should stay in the repeat list.
      { courseCode: 'MATH 501', semester: 5, attempts: [
        { attemptType: 'regular', result: 'failed', grade: { numeric: 5, letter: 'F' } },
      ] },
      // Unattended has its own result and U grade display path.
      { courseCode: 'CSEN 602', semester: 6, attempts: [
        { attemptType: 'regular', result: 'unattended', grade: { numeric: 5, letter: 'U' } },
      ] },
      // Summer result on the transcript (Req 55): failed in Spring, passed in that year's Summer.
      { courseCode: 'CSEN 403', semester: 4, attempts: [
        { attemptType: 'regular', result: 'failed', grade: { numeric: 5, letter: 'F' } },
        { attemptType: 'regular', season: 'summer', result: 'passed', grade: { numeric: 2.7, letter: 'C+' } },
      ] },
      // His current courses (Req 54) come from his processed schedule (advisingSchedules below).
    ],
  },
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
/* Only refunds credit a wallet, and each refund belongs to exactly    */
/* one payment (Req 102), so the wallet history is built from real     */
/* extra-hours requests: advisor request -> coordinator approval ->    */
/* payment (gateway or wallet) -> reversal (refund to wallet, hours    */
/* revoked, so the course never reached the transcript).               */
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
    payment: { method: 'gateway', at: new Date('2025-10-05T12:30:00Z'), reference: 'TXN-2025-000101', gatewayTransactionId: 'SANDBOX-7F3K2A9Q' },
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
  { to: 'mohamed.baron@student.guc.edu.eg', type: 'schedule_processed', title: 'Your schedule was processed', message: 'Your schedule for the current term is final. It includes your repeat of MATH 501.', link: '/student/schedule', hoursAgo: 10, read: true },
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
/*   1. testTerms: 2 extra academic terms (past + upcoming).  Req 16/17 */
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
];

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

// A timetable plan for one term:
//   lectures: one lecture group per course, shared by every study group (and major) taking it.
//     'MON2' = Monday, 2nd period. Lectures only use periods 1-2.
//   cohorts: one major + semester. `groups` study groups get their own tutorial and lab slots; the
//     first `templates` of them become published schedule templates (Req 28). The rest are spare
//     slots, so a Coordinator can create a new template (Req 28) or move a template to free
//     slots (Req 29). status 'draft' = offerings not published yet (Req 27).
//   electiveBlocks: electives are not part of a cohort (students pick them separately), so they
//     never appear in a schedule template. Every elective meets in one of two fixed blocks that
//     CS 9 keeps free, so any Elective I + Elective II pair fits around a CS 9 week.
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
  cohorts: [
    { major: 'CS', semester: 5, courses: ['MATH 501', 'DMET 501', 'CSEN 501', 'CSEN 503', 'CSEN 605', 'CSEN 502'], groups: 4, templates: 3 },
    { major: 'DMET', semester: 5, courses: ['MATH 501', 'DMET 501', 'CSEN 501', 'CSEN 503', 'CSEN 605', 'DMET 502'], groups: 4, templates: 3 },
    { major: 'CS', semester: 7, courses: ['DMET 502', 'CSEN 701', 'CSEN 703', 'CSEN 702', 'CSEN 704'], groups: 4, templates: 3 },
    { major: 'CS', semester: 9, courses: ['DMET 901', 'CSEN 901', 'CSEN 903'], groups: 4, templates: 3 },
    // Complete, publishable drafts: the Administrator can publish them (Req 27), then a
    // Coordinator can build DMET 7 templates from them (Req 28).
    { major: 'DMET', semester: 7, courses: ['DMET 702', 'DMET 703', 'DMET 704', 'DMET 706'], groups: 2, templates: 0, status: 'draft' },
  ],
  electiveBlocks: [
    { lecture: 'WED1', tutorial: 'WED2', courses: ['CSEN 905', 'CSEN 909', 'CSEN 913', 'DMET 905', 'DMET 909'] },
    { lecture: 'THU1', tutorial: 'THU2', courses: ['CSEN 907', 'CSEN 911', 'CSEN 915', 'DMET 907', 'DMET 911'] },
  ],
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
    { major: 'CS', semester: 6, courses: ['CSEN 601', 'CSEN 602', 'DMET 602', 'CSEN 603', 'CSEN 604', 'MNGT 601'], groups: 2, templates: 0 },
  ],
  electiveBlocks: [],
};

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
const LABELS = { lecture: 'Lec', tutorial: 'Tut', lab: 'Lab' };

/**
 * Builds plain offering/section data for one term from a plan (course codes and instructor
 * emails, not ids; seed.js resolves them to the Course and Instructor documents).
 * Tutorials and labs are placed per study group: study group g fills its own free
 * afternoon slots (periods 3-5) in order, starting with period 3+g on each day, so
 * no study group ever has two classes at the same time.
 * Also returns `studyGroups`: which section of each course belongs to each study group, and
 * whether it becomes a schedule template.
 */
export function buildTestTimetable(plan = CURRENT_TERM_PLAN, courseList = courses) {
  const courseByCode = new Map(courseList.map((c) => [c.code, c]));
  const meetingsOf = (code, type) => Math.ceil((courseByCode.get(code).contactHours[type] || 0) / 2);
  const offerings = new Map(); // code -> { courseCode, eligibleGroups, instructors: [email], status }
  const sections = [];
  const studyGroups = [];
  const nextGroupNumber = {}; // `${code}|${type}` -> last used group number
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
  const addSection = (code, type, slots, capacity, instructorEmail) => {
    const key = `${code}|${type}`;
    nextGroupNumber[key] = (nextGroupNumber[key] || 0) + 1;
    const groupNumber = nextGroupNumber[key];
    counters.room += 1;
    const room = type === 'lecture' ? `H${counters.room}` : `${type === 'lab' ? 'C6' : 'C7'}.${100 + counters.room}`;
    addInstructor(code, instructorEmail);
    sections.push({
      courseCode: code,
      type,
      groupNumber,
      label: `${LABELS[type]} ${groupNumber}`,
      meetings: slots.map((s) => toMeeting(s, room)),
      capacity,
      instructorEmail,
    });
    return groupNumber;
  };

  // Shared lectures first.
  plan.cohorts.forEach(({ major, semester, courses: codes, status = 'published' }) => codes
    .forEach((code) => offeringFor(code, major, semester, status)));
  const lectureGroup = {};
  Object.entries(plan.lectures).forEach(([code, slots]) => {
    if (!offerings.has(code)) throw new Error(`Seed: ${code} has a lecture time but is in no cohort`);
    lectureGroup[code] = addSection(code, 'lecture', slots, TEST_CAPACITY.lecture, pickFree(doctors, slots, code));
  });
  // Lab-only courses (e.g. CSEN 704) still get a responsible doctor (no slot to teach).
  offerings.forEach((o) => { if (!o.instructors.length) addInstructor(o.courseCode, pickFree(doctors, [], o.courseCode)); });

  // Tutorials and labs, cohort by cohort, study group by study group. They go on the
  // cohort's lecture days first, so the remaining days stay free (days off, Req 31).
  plan.cohorts.forEach(({ major, semester, courses: codes, groups, templates }) => {
    const lectureDays = new Set(codes.flatMap((code) => (plan.lectures[code] || []).map((s) => s.slice(0, 3))));
    for (let g = 0; g < groups; g += 1) {
      const afternoon = (days) => [0, 1, 2].flatMap((shift) => days.map((day) => `${day}${3 + ((g + shift) % 3)}`));
      const freeSlots = [
        ...afternoon(TEST_DAYS.filter((d) => lectureDays.has(d))),
        ...afternoon(TEST_DAYS.filter((d) => !lectureDays.has(d))),
      ];
      const take = (n) => freeSlots.splice(0, n);
      const chosen = {};
      codes.forEach((code) => { chosen[code] = { lecture: lectureGroup[code] ?? null, tutorial: null, lab: null }; });
      ['tutorial', 'lab'].forEach((type) => codes.forEach((code) => {
        const n = meetingsOf(code, type);
        if (!n) return;
        const slots = take(n);
        chosen[code][type] = addSection(code, type, slots, TEST_CAPACITY[type], pickFree(TEACHING_TAS(), slots, code));
      }));
      studyGroups.push({ major, semester, groupNumber: g + 1, isTemplate: g < templates, sections: chosen });
    }
  });

  // Electives: one lecture + one tutorial each, inside their block.
  plan.electiveBlocks.forEach(({ lecture, tutorial, courses: codes }) => codes.forEach((code) => {
    offerings.set(code, {
      courseCode: code,
      eligibleGroups: courseByCode.get(code).placements.map(({ major, semester }) => ({ major, semester })),
      instructors: [],
      status: 'published',
    });
    addSection(code, 'lecture', [lecture], TEST_CAPACITY.elective, pickFree(doctors, [lecture], code));
    addSection(code, 'tutorial', [tutorial], TEST_CAPACITY.elective, pickFree(TEACHING_TAS(), [tutorial], code));
  }));

  return { offerings: [...offerings.values()], sections, studyGroups };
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
];

// ---- Standard schedule group assignments (Req 30) ---------------------------
// studentId -> study group number in the student's own cohort (major + semester): the group the
// Coordinator first placed them in. Each gets a processed standard schedule copied from that
// group's template, like the Coordinator's "assign" (completed swaps below then move students).
// Left unassigned on purpose, so Req 30 "assign" can be tested: Salma Hegazy (CS 5),
// Hazem Galal (CS 7). Mostafa Ayman is deactivated, so he cannot be assigned.
export const groupAssignments = {
  '62-1101': 1, // Karim Mostafa, CS 5
  '62-2101': 1, // Nour Elshamy, DMET 5
  '62-2102': 2, // Adham Raafat, DMET 5
  '61-11184': 1, // Yahia Hosny, CS 7
  '61-1103': 2, // Malak Ezzat, CS 7
  '60-1105': 1, // Jana Wagdy, CS 9
  '60-1106': 2, // Ziad Hamdy, CS 9
};

// ---- Whole-schedule swap requests (Req 34-39) -------------------------------
// One per normal-student workflow status (Req 6): open, completed, withdrawn. groups are study
// group numbers in the requester's cohort; fromGroup = the requester's group when they asked.
// A completed swap exchanges both students' groups and slots, exactly like Req 37.
// "Expired" cannot exist yet: the current term's swap deadline is still ahead.
export const swapRequests = [
  // Jana Wagdy (CS 9 group 1) sees this request and can complete it (Req 36, 37).
  { requester: '60-1106', fromGroup: 2, desiredGroups: [1, 3], status: 'open', hoursAgo: 6 },
  // Adham moved to group 1 and Nour to group 2.
  { requester: '62-2102', fromGroup: 2, desiredGroups: [1], status: 'completed', completedBy: '62-2101', hoursAgo: 50, completedHoursAgo: 26 },
  { requester: '61-1103', fromGroup: 2, desiredGroups: [3], status: 'withdrawn', hoursAgo: 72, withdrawnHoursAgo: 40 },
];

// ---- Advising schedules (Req 31-33, 49, 62-82) ------------------------------
// Built by the student's assigned advisor from one study group's slots (so they are clash-free);
// sectionsFrom takes a course's slots from another study group instead.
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
    studyGroup: { major: 'DMET', semester: 5, groupNumber: 3 },
    courses: ['CSEN 501', 'CSEN 503', 'CSEN 605', 'DMET 501', 'DMET 502', 'MATH 501'],
  },
  // Mohamed Baron, CS 7, good standing: 28 of 28 hours, with his failed MATH 501 as a mandatory
  // repeat (Req 61, 63). His unattended CSEN 602 is Spring-only, so it cannot be scheduled now.
  {
    studentId: '62-41925',
    state: 'processed',
    studyGroup: { major: 'CS', semester: 7, groupNumber: 3 },
    sectionsFrom: { 'MATH 501': { major: 'CS', semester: 5, groupNumber: 4 } },
    courses: ['MATH 501', 'CSEN 701', 'CSEN 702', 'CSEN 703', 'CSEN 704', 'DMET 502'],
  },
  // Youssef Tamer, CS 5, on probation: 30 - 25% = 22.5, rounded up to 23 hours; 22 chosen.
  // His unattended MATH 401 is a Spring-only course, so it cannot be scheduled this Winter.
  // He has a pending slot-change request below, so his status is Change Request Pending.
  {
    studentId: '59-4432',
    state: 'ready_for_review',
    studyGroup: { major: 'CS', semester: 5, groupNumber: 3 },
    courses: ['CSEN 501', 'CSEN 503', 'CSEN 605', 'DMET 501', 'MATH 501'],
  },
  // Ahmed Khaled, CS 7, on probation: 28 - 25% = 21 hours; 18 chosen so far.
  {
    studentId: '58-1234',
    state: 'draft',
    studyGroup: { major: 'CS', semester: 7, groupNumber: 2 },
    courses: ['CSEN 701', 'CSEN 702', 'CSEN 703', 'CSEN 704'],
  },
  // Seif Amr, CS 9, on probation: 24 - 25% = 18 hours. Only his three failed CS 7 courses
  // (mandatory, Req 63) fit: 15 hours. Reopened by the Coordinator after processing.
  {
    studentId: '57-0593',
    state: 'reopened',
    reopenReason: 'Student asked to review his tutorial times with his advisor.',
    studyGroup: { major: 'CS', semester: 7, groupNumber: 3 },
    courses: ['CSEN 701', 'CSEN 703', 'DMET 502'],
  },
];

// ---- Slot-change requests (Req 40-48) ---------------------------------------
// Only on a schedule that is Ready for Student Review, before the advising deadline (Req 40).
export const slotChangeRequests = [
  { studentId: '59-4432', courseCode: 'CSEN 501', componentType: 'tutorial', preferenceNote: 'A Sunday tutorial would suit me better, if one has seats.', hoursAgo: 4 },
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
