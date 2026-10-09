/**
 * Mock data for `npm run seed`. Follows the "Evaluation DB" sheet:
 *   10 advising students, all CS + DMET courses, 10 electives,
 *   5 advisors, 1 coordinator, 1 administrator.
 * Courses come from the "MET and DMET Curriculum" sheet. People are fictional.
 */

/* ------------------------------------------------------------------ */
/* Academic term                                                       */
/* ------------------------------------------------------------------ */
export const currentTerm = {
  academicYear: '2026/2027',
  season: 'winter',
  termStart: new Date('2026-09-19'),
  termEnd: new Date('2027-01-31'),
  teachingStart: new Date('2026-09-26'),
  teachingEnd: new Date('2027-01-07'),
  advisingDeadline: new Date('2026-10-20T23:59:59'),
  swapDeadline: new Date('2026-10-15T23:59:59'),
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
];

export const tas = [
  { fullName: 'Eng. Mostafa Adly', email: 'mostafa.adly@guc.edu.eg', department: 'CSEN' },
  { fullName: 'Eng. Hana Tarek', email: 'hana.tarek@guc.edu.eg', department: 'CSEN' },
  { fullName: 'Eng. Khaled Mansour', email: 'khaled.mansour@guc.edu.eg', department: 'CSEN' },
  { fullName: 'Eng. Dina Fawzy', email: 'dina.fawzy@guc.edu.eg', department: 'CSEN' },
  { fullName: 'Eng. Amr Zaki', email: 'amr.zaki@guc.edu.eg', department: 'DMET' },
  { fullName: 'Eng. Nourhan Essam', email: 'nourhan.essam@guc.edu.eg', department: 'DMET' },
  { fullName: 'Eng. Ziad Hamdy', email: 'ziad.hamdy@guc.edu.eg', department: 'MATH' },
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
  {
    studentId: '62-41925',
    fullName: 'Mohamed Baron',
    email: 'mohamed.baron@student.guc.edu.eg',
    password: 'Baron123@',
    major: 'CS',
    currentSemester: 7,
    targetGpa: 2.7,
    advisor: 0, // Dr. Mona Hassan
    walletBalance: 650,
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
      // Two active courses exercise the current-term tab.
      { courseCode: 'CSEN 701', semester: 7, attempts: [
        { attemptType: 'regular', result: 'in_progress', grade: {} },
      ] },
      { courseCode: 'CSEN 703', semester: 7, attempts: [
        { attemptType: 'regular', result: 'in_progress', grade: {} },
      ] },
    ],
  },
];

/* ------------------------------------------------------------------ */
/* Wallet-history cases (payment/refund rows shown newest first).      */
/* `hoursAgo` makes transaction ordering deterministic on each run.    */
/* ------------------------------------------------------------------ */
export const walletTransactions = [
  { student: 'mohamed.baron@student.guc.edu.eg', type: 'debit', reason: 'payment', amount: 3200, balanceAfter: 800, reference: 'PAY-BARON-001', note: 'Tuition installment', hoursAgo: 240 },
  { student: 'mohamed.baron@student.guc.edu.eg', type: 'debit', reason: 'payment', amount: 500, balanceAfter: 300, reference: 'PAY-BARON-002', hoursAgo: 120 },
  { student: 'mohamed.baron@student.guc.edu.eg', type: 'credit', reason: 'refund', amount: 450, balanceAfter: 750, reference: 'REF-BARON-001', note: 'Refund for duplicate payment', hoursAgo: 48 },
  { student: 'mohamed.baron@student.guc.edu.eg', type: 'debit', reason: 'payment', amount: 100, balanceAfter: 650, reference: 'PAY-BARON-003', hoursAgo: 6 },
];

/* ------------------------------------------------------------------ */
/* Notifications (inbox test data, Req 5)                              */
/* to = recipient email. hoursAgo sets createdAt so the inbox has a    */
/*   real newest-first order. read: true marks it as already read.     */
/* ------------------------------------------------------------------ */
export const notifications = [
  // Yahia Hosny (team test account): mix of read and unread.
  { to: 'yahia.hosny@student.guc.edu.eg', type: 'system', title: 'Welcome to the advising portal', message: 'Your account is ready. Check this inbox for updates about your schedule and requests.', hoursAgo: 240, read: true },
  { to: 'yahia.hosny@student.guc.edu.eg', type: 'password_reset', title: 'Your password was changed', message: 'Your password was reset successfully. If this was not you, contact the MET coordinator immediately.', hoursAgo: 72, read: true },
  { to: 'yahia.hosny@student.guc.edu.eg', type: 'schedule_ready_for_review', title: 'Your schedule is ready for review', message: 'Your draft schedule for the current term is ready. Review it and submit any slot-change requests before the deadline.', link: '/student', hoursAgo: 20 },
  { to: 'yahia.hosny@student.guc.edu.eg', type: 'advising_deadline_reminder', title: 'Advising deadline in 48 hours', message: 'Finalize your schedule within the next 48 hours. Unfinished schedules are locked after the deadline.', link: '/student', hoursAgo: 2, emailRequested: true },

  // Advising students
  { to: 'ahmed.khaled@student.guc.edu.eg', type: 'advisor_assigned_student', title: 'You have been assigned an advisor', message: 'Dr. Mona Hassan is now your academic advisor. Book a meeting to plan your next term.', hoursAgo: 96, read: true },
  { to: 'ahmed.khaled@student.guc.edu.eg', type: 'slot_change_decided', title: 'Slot change request approved', message: 'Your request to move to a different tutorial group was approved.', link: '/student', hoursAgo: 5 },
  { to: 'mariam.youssef@student.guc.edu.eg', type: 'extra_hours_decided', title: 'Extra hours request rejected', message: 'Your request for extra credit hours was rejected. See the coordinator note for details.', link: '/student', hoursAgo: 30 },
  { to: 'youssef.tamer@student.guc.edu.eg', type: 'payment_succeeded', title: 'Payment received', message: 'We received your payment. A receipt is available in your wallet.', link: '/student', hoursAgo: 12, read: true },

  // Staff
  { to: 'mona.hassan@guc.edu.eg', type: 'advisor_added', title: 'You were added to the advising team', message: 'The coordinator added you as an advisor for the current term.', hoursAgo: 200, read: true },
  { to: 'mona.hassan@guc.edu.eg', type: 'slot_change_submitted', title: 'New slot change request', message: 'Ahmed Khaled (58-1234) submitted a slot change request.', link: '/advisor', hoursAgo: 8 },
  { to: 'coordinator@guc.edu.eg', type: 'extra_hours_requested', title: 'New extra hours request', message: 'Mariam Youssef (58-2210) requested extra credit hours.', link: '/coordinator', hoursAgo: 48, read: true },
  { to: 'coordinator@guc.edu.eg', type: 'exit_exam_requested', title: 'New exit exam request', message: 'Seif Amr (57-0593) requested an exit exam.', link: '/coordinator', hoursAgo: 3 },
  { to: 'admin@guc.edu.eg', type: 'financial_reversal_requested', title: 'Financial reversal requested', message: 'A refund reversal is waiting for your review.', link: '/admin', hoursAgo: 6 },
];

/* ================================================================== */
/* ADDED BY YAHIA: test data for Reqs 16, 17 and 28-30                */
/* (branch feat/academicterm-scheduletemplate)                         */
/*                                                                     */
/* Everything below this line was added on top of the original seed:   */
/*   1. testTerms: 2 extra academic terms (past + upcoming).  Req 16/17 */
/*   2. Published course offerings with lecture, tutorial and lab      */
/*      sections for the current term (Winter 2026/2027), for CS 5,    */
/*      DMET 5, CS 7 and CS 9 plus all 10 electives, so schedule       */
/*      templates can be built from them.                   Req 28-30  */
/*   3. testNormalStudents: 8 normal students to assign.     Req 30     */
/* It only reuses catalogue courses; nothing above is changed.         */
/* To remove it: delete this section and every "ADDED BY YAHIA" block  */
/* in seed.js.                                                         */
/* ================================================================== */

// Extra terms around currentTerm (Winter 2026/2027), so term lists and
// "mark as current" can be tested. Neither is current.
export const testTerms = [
  {
    academicYear: '2025/2026',
    season: 'spring',
    termStart: new Date('2026-02-07'),
    termEnd: new Date('2026-06-30'),
    teachingStart: new Date('2026-02-14'),
    teachingEnd: new Date('2026-05-28'),
    advisingDeadline: new Date('2026-03-05T23:59:59'),
    swapDeadline: new Date('2026-02-28T23:59:59'),
  },
  {
    academicYear: '2026/2027',
    season: 'spring',
    termStart: new Date('2027-02-06'),
    termEnd: new Date('2027-06-30'),
    teachingStart: new Date('2027-02-13'),
    teachingEnd: new Date('2027-05-27'),
    advisingDeadline: new Date('2027-03-04T23:59:59'),
    swapDeadline: new Date('2027-02-27T23:59:59'),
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

// One lecture group per course, shared by every study group (and major) taking it.
// 'MON2' = Monday, 2nd period. Lectures only use periods 1-2.
const TEST_LECTURES = {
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
};

// Each cohort (one major + semester) gets 3 study groups. Electives are not part of a
// cohort: students pick them separately, so they never appear in a schedule template.
const TEST_COHORTS = [
  { major: 'CS', semester: 5, courses: ['MATH 501', 'DMET 501', 'CSEN 501', 'CSEN 503', 'CSEN 605', 'CSEN 502'] },
  { major: 'DMET', semester: 5, courses: ['MATH 501', 'DMET 501', 'CSEN 501', 'CSEN 503', 'CSEN 605', 'DMET 502'] },
  { major: 'CS', semester: 7, courses: ['DMET 502', 'CSEN 701', 'CSEN 703', 'CSEN 702', 'CSEN 704'] },
  { major: 'CS', semester: 9, courses: ['DMET 901', 'CSEN 901', 'CSEN 903'] },
];
const TEST_GROUPS_PER_COHORT = 3;

// "Elective blocks": every elective meets in one of two fixed blocks that CS 9 keeps free,
// so any Elective I + Elective II pair fits around a CS 9 week.
const TEST_ELECTIVE_BLOCKS = [
  { lecture: 'WED1', tutorial: 'WED2', courses: ['CSEN 905', 'CSEN 909', 'CSEN 913', 'DMET 905', 'DMET 909'] },
  { lecture: 'THU1', tutorial: 'THU2', courses: ['CSEN 907', 'CSEN 911', 'CSEN 915', 'DMET 907', 'DMET 911'] },
];

// Up to 6 classes run at the same time (e.g. WED1 lectures, SAT3 tutorials), so each list keeps
// spare names: a slot that meets twice a week needs someone free at both times.
const TEST_PROFESSORS = ['Dr. Amr Fathy', 'Dr. Rania Samy', 'Dr. Tamer Elshazly', 'Dr. Dina Kamel', 'Dr. Hany Saad', 'Dr. Mai Abdelaziz', 'Dr. Sherif Nagy', 'Dr. Laila Fouad'];
const TEST_TAS = ['Eng. Nourhan Adel', 'Eng. Omar Zaki', 'Eng. Salma Reda', 'Eng. Kareem Lotfy', 'Eng. Hana Magdy', 'Eng. Youssef Nabil', 'Eng. Farida Samir', 'Eng. Ali Mansour'];

const toMeeting = (slot, room) => {
  const [, day, period] = slot.match(/^([A-Z]{3})(\d)$/);
  const [startMinute, endMinute] = TEST_PERIODS[period];
  return { day, startMinute, endMinute, room };
};
const LABELS = { lecture: 'Lec', tutorial: 'Tut', lab: 'Lab' };

/**
 * Builds plain offering/section data (course codes, not ids; seed.js resolves them).
 * Tutorials and labs are placed per study group: study group g fills its own free
 * afternoon slots (periods 3-5) in order, starting with period 3+g on each day, so
 * no study group ever has two classes at the same time.
 * Also returns `studyGroups`: which section of each course suits each study group
 * (a cheat sheet for creating clash-free templates; it is not inserted).
 */
export function buildTestTimetable(courseList = courses) {
  const courseByCode = new Map(courseList.map((c) => [c.code, c]));
  const meetingsOf = (code, type) => Math.ceil((courseByCode.get(code).contactHours[type] || 0) / 2);
  const offerings = new Map(); // code -> { courseCode, eligibleGroups, instructors }
  const sections = [];
  const studyGroups = [];
  const nextGroupNumber = {}; // `${code}|${type}` -> last used group number
  const counters = { room: 0, staff: 0 };

  // Who teaches when ('MON2' = Monday, 2nd period), so nobody gets two classes at the same time
  // (Req 22/25 instructor clashes). Takes the next person in rotation who is free at every slot.
  const busy = new Map(); // name -> Set of slots
  const pickFree = (pool, slots) => {
    for (let i = 0; i < pool.length; i += 1) {
      const name = pool[(counters.staff + i) % pool.length];
      const taken = busy.get(name) || new Set();
      if (slots.every((s) => !taken.has(s))) {
        counters.staff += 1;
        slots.forEach((s) => taken.add(s));
        busy.set(name, taken);
        return name;
      }
    }
    throw new Error(`Seed: nobody in [${pool.join(', ')}] is free at ${slots.join(', ')}; add a name to the list`);
  };

  // The lecturer is chosen when the lecture is placed (its time is known then).
  const offeringFor = (code, major, semester) => {
    if (!offerings.has(code)) offerings.set(code, { courseCode: code, eligibleGroups: [], instructors: [] });
    const offering = offerings.get(code);
    if (!offering.eligibleGroups.some((g) => g.major === major && g.semester === semester)) {
      offering.eligibleGroups.push({ major, semester });
    }
    return offering;
  };
  const addSection = (code, type, slots, capacity, instructorName) => {
    const key = `${code}|${type}`;
    nextGroupNumber[key] = (nextGroupNumber[key] || 0) + 1;
    const groupNumber = nextGroupNumber[key];
    counters.room += 1;
    const room = type === 'lecture' ? `H${counters.room}` : `${type === 'lab' ? 'C6' : 'C7'}.${100 + counters.room}`;
    sections.push({
      courseCode: code,
      type,
      groupNumber,
      label: `${LABELS[type]} ${groupNumber}`,
      meetings: slots.map((s) => toMeeting(s, room)),
      capacity,
      instructor: { fullName: instructorName },
    });
    return groupNumber;
  };

  // Shared lectures first.
  TEST_COHORTS.forEach(({ major, semester, courses: codes }) => codes.forEach((code) => offeringFor(code, major, semester)));
  const lectureGroup = {};
  Object.entries(TEST_LECTURES).forEach(([code, slots]) => {
    const professor = pickFree(TEST_PROFESSORS, slots);
    offerings.get(code).instructors = [{ fullName: professor }];
    lectureGroup[code] = addSection(code, 'lecture', slots, TEST_CAPACITY.lecture, professor);
  });
  // Courses without a lecture still get a responsible professor (no time to book).
  offerings.forEach((o) => { if (!o.instructors.length) o.instructors = [{ fullName: pickFree(TEST_PROFESSORS, []) }]; });

  // Tutorials and labs, cohort by cohort, study group by study group. They go on the
  // cohort's lecture days first, so the remaining days stay free (days off, Req 31).
  TEST_COHORTS.forEach(({ major, semester, courses: codes }) => {
    const lectureDays = new Set(codes.flatMap((code) => (TEST_LECTURES[code] || []).map((s) => s.slice(0, 3))));
    for (let g = 0; g < TEST_GROUPS_PER_COHORT; g += 1) {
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
        chosen[code][type] = addSection(code, type, slots, TEST_CAPACITY[type], pickFree(TEST_TAS, slots));
      }));
      studyGroups.push({ major, semester, groupNumber: g + 1, sections: chosen });
    }
  });

  // Electives: one lecture + one tutorial each, inside their block.
  TEST_ELECTIVE_BLOCKS.forEach(({ lecture, tutorial, courses: codes }) => codes.forEach((code) => {
    const professor = pickFree(TEST_PROFESSORS, [lecture]);
    offerings.set(code, {
      courseCode: code,
      eligibleGroups: courseByCode.get(code).placements.map(({ major, semester }) => ({ major, semester })),
      instructors: [{ fullName: professor }],
    });
    addSection(code, 'lecture', [lecture], TEST_CAPACITY.elective, professor);
    addSection(code, 'tutorial', [tutorial], TEST_CAPACITY.elective, pickFree(TEST_TAS, [tutorial]));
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
