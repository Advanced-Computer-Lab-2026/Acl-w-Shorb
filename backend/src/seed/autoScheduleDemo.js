/**
 * Isolated demo seed for testing Automatic Advising Timetable Creation in the browser.
 * Safe to run alongside existing data on any `usms_*` database (never runs in production).
 *
 * Usage (from backend/):
 *   npm run seed:auto-schedule              # create/preserve demo fixtures
 *   npm run seed:auto-schedule -- --reset   # reset demo fixtures to a clean initial state
 *   npm run seed:auto-schedule -- --cleanup # remove only the demo fixtures
 *
 * Guide: docs/AutoScheduleTestingGuide.md
 */
import 'dotenv/config';
import { createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import * as M from '../models/index.js';
import * as E from '../constants/index.js';
import { WorkflowService } from '../services/workflowService.js';
import personSnapshot from '../utils/personSnapshot.js';

const DAY = 24 * 60 * 60 * 1000;
const PASSWORD = process.env.AUTO_SCHEDULE_DEMO_PASSWORD || process.env.SEED_PASSWORD || 'Password123!';

const idFor = (key) => new mongoose.Types.ObjectId(
  createHash('sha256').update(`auto-schedule-demo-v1:${key}`).digest('hex').slice(0, 24),
);

// GUC Engineering period times (minutes since midnight).
const P = {
  P1: [495, 585], // 08:15–09:45
  P2: [600, 690], // 10:00–11:30
  P3: [705, 795], // 11:45–13:15
  P4: [825, 915], // 13:45–15:15
  P5: [945, 1035], // 15:45–17:15
};

const STAFF_SPECS = [
  { key: 'advisor', role: E.ROLES.ADVISOR, fullName: 'Demo Auto Advisor', email: 'auto.advisor@guc.edu.eg', isMember: true },
  { key: 'coordinator', role: E.ROLES.COORDINATOR, fullName: 'Demo Auto Coordinator', email: 'auto.coordinator@guc.edu.eg', isMember: false },
];

const STUDENT_SPECS = [
  { key: 'prefs', studentId: '95-50001', fullName: 'Auto Prefs Student', email: 'auto.prefs@student.guc.edu.eg', semester: 5 },
  { key: 'locks', studentId: '95-50002', fullName: 'Auto Locks Student', email: 'auto.locks@student.guc.edu.eg', semester: 5 },
  { key: 'scratch', studentId: '95-50003', fullName: 'Auto Scratch Student', email: 'auto.scratch@student.guc.edu.eg', semester: 5 },
  { key: 'partial', studentId: '95-50004', fullName: 'Auto Partial Student', email: 'auto.partial@student.guc.edu.eg', semester: 6 },
];

const COURSE_SPECS = [
  {
    code: 'AUT 501',
    name: 'Algorithms and Complexity (Demo)',
    creditHours: 4,
    semester: 5,
    contactHours: { lecture: 2, tutorial: 2, lab: 2 },
    slots: [
      { type: 'lecture', group: 1, day: 'SUN', period: P.P1, room: 'H1', capacity: 40, assigned: 5 },
      { type: 'lecture', group: 2, day: 'MON', period: P.P1, room: 'H2', capacity: 40, assigned: 5 },
      { type: 'tutorial', group: 1, day: 'THU', period: P.P1, room: 'C7.101', capacity: 20, assigned: 2 },
      { type: 'tutorial', group: 2, day: 'SUN', period: P.P2, room: 'C7.102', capacity: 20, assigned: 1 }, // held by auto.locks
      { type: 'tutorial', group: 3, day: 'MON', period: P.P2, room: 'C7.103', capacity: 20, assigned: 2 },
      { type: 'lab', group: 1, day: 'TUE', period: P.P1, room: 'C7.201', capacity: 20, assigned: 2 },
      { type: 'lab', group: 2, day: 'WED', period: P.P2, room: 'C7.202', capacity: 20, assigned: 2 },
      { type: 'lab', group: 3, day: 'SAT', period: P.P1, room: 'C7.203', capacity: 20, assigned: 2 },
    ],
  },
  {
    code: 'AUT 502',
    name: 'Operating Systems (Demo)',
    creditHours: 4,
    semester: 5,
    contactHours: { lecture: 2, tutorial: 2, lab: 2 },
    slots: [
      { type: 'lecture', group: 1, day: 'SUN', period: P.P3, room: 'H3', capacity: 40, assigned: 4 },
      { type: 'lecture', group: 2, day: 'MON', period: P.P3, room: 'H4', capacity: 40, assigned: 4 },
      { type: 'tutorial', group: 1, day: 'THU', period: P.P2, room: 'C6.101', capacity: 20, assigned: 2 },
      { type: 'tutorial', group: 2, day: 'TUE', period: P.P2, room: 'C6.102', capacity: 20, assigned: 2 },
      { type: 'tutorial', group: 3, day: 'WED', period: P.P4, room: 'C6.103', capacity: 20, assigned: 2 },
      { type: 'lab', group: 1, day: 'TUE', period: P.P3, room: 'C6.201', capacity: 20, assigned: 2 },
      { type: 'lab', group: 2, day: 'MON', period: P.P4, room: 'C6.202', capacity: 20, assigned: 2 },
    ],
  },
  {
    code: 'AUT 503',
    name: 'Database Systems (Demo)',
    creditHours: 4,
    semester: 5,
    contactHours: { lecture: 2, tutorial: 2, lab: 0 },
    slots: [
      { type: 'lecture', group: 1, day: 'MON', period: P.P2, room: 'H5', capacity: 40, assigned: 4 },
      { type: 'lecture', group: 2, day: 'TUE', period: P.P1, room: 'H6', capacity: 40, assigned: 4 },
      { type: 'lecture', group: 3, day: 'WED', period: P.P1, room: 'H7', capacity: 40, assigned: 4 },
      { type: 'tutorial', group: 1, day: 'SUN', period: P.P4, room: 'C5.101', capacity: 20, assigned: 2 },
      { type: 'tutorial', group: 2, day: 'MON', period: P.P1, room: 'C5.102', capacity: 20, assigned: 2 },
      { type: 'tutorial', group: 3, day: 'WED', period: P.P3, room: 'C5.103', capacity: 20, assigned: 2 },
    ],
  },
  {
    code: 'AUT 504',
    name: 'Computer Networks (Demo — Full Lab)',
    creditHours: 4,
    semester: 6,
    contactHours: { lecture: 2, tutorial: 2, lab: 2 },
    slots: [
      { type: 'lecture', group: 1, day: 'SUN', period: P.P2, room: 'H8', capacity: 40, assigned: 5 },
      { type: 'tutorial', group: 1, day: 'MON', period: P.P3, room: 'C5.201', capacity: 20, assigned: 3 },
      { type: 'lab', group: 1, day: 'WED', period: P.P4, room: 'C5.202', capacity: 15, assigned: 15 }, // FULL!
    ],
  },
  {
    code: 'AUT 505',
    name: 'Software Engineering (Demo)',
    creditHours: 4,
    semester: 5,
    contactHours: { lecture: 2, tutorial: 2, lab: 0 },
    slots: [
      { type: 'lecture', group: 1, day: 'TUE', period: P.P2, room: 'H9', capacity: 40, assigned: 3 },
      { type: 'lecture', group: 2, day: 'WED', period: P.P2, room: 'H10', capacity: 40, assigned: 3 },
      { type: 'tutorial', group: 1, day: 'MON', period: P.P3, room: 'C5.301', capacity: 20, assigned: 19 }, // 1 seat left
      { type: 'tutorial', group: 2, day: 'THU', period: P.P3, room: 'C5.302', capacity: 20, assigned: 3 },
    ],
  },
  // Coordinator standard-template demo cohort (DMET Semester 5, Study Groups 1 & 2 — no templates yet!).
  // AUT 511 has 2 lectures in Group 1: L1 clashes with AUT 512 Tut 2 (SUN P1), so auto-create picks L2 (MON P1)!
  {
    code: 'AUT 511',
    name: 'Media Systems (Template Demo)',
    creditHours: 4,
    major: E.MAJORS.DMET,
    semester: 5,
    contactHours: { lecture: 2, tutorial: 2, lab: 0 },
    slots: [
      { type: 'lecture', group: 1, studyGroup: 1, day: 'SUN', period: P.P1, room: 'H11', capacity: 40, assigned: 0 },
      { type: 'lecture', group: 2, studyGroup: 1, day: 'MON', period: P.P1, room: 'H12', capacity: 40, assigned: 0 },
      { type: 'lecture', group: 3, studyGroup: 2, day: 'SAT', period: P.P1, room: 'H13', capacity: 40, assigned: 0 },
      { type: 'tutorial', group: 1, studyGroup: 1, day: 'TUE', period: P.P1, room: 'M1.101', capacity: 25, assigned: 0 },
      { type: 'tutorial', group: 2, studyGroup: 1, day: 'WED', period: P.P1, room: 'M1.102', capacity: 25, assigned: 0 },
      { type: 'tutorial', group: 3, studyGroup: 2, day: 'SUN', period: P.P2, room: 'M1.103', capacity: 25, assigned: 0 },
      { type: 'tutorial', group: 4, studyGroup: 2, day: 'MON', period: P.P2, room: 'M1.104', capacity: 25, assigned: 0 },
    ],
  },
  {
    code: 'AUT 512',
    name: 'Interactive Graphics (Template Demo)',
    creditHours: 4,
    major: E.MAJORS.DMET,
    semester: 5,
    contactHours: { lecture: 2, tutorial: 2, lab: 0 },
    slots: [
      { type: 'lecture', group: 1, studyGroup: 1, day: 'MON', period: P.P2, room: 'H14', capacity: 40, assigned: 0 },
      { type: 'lecture', group: 2, studyGroup: 2, day: 'SAT', period: P.P2, room: 'H15', capacity: 40, assigned: 0 },
      { type: 'tutorial', group: 1, studyGroup: 1, day: 'TUE', period: P.P2, room: 'M2.101', capacity: 25, assigned: 0 },
      { type: 'tutorial', group: 2, studyGroup: 1, day: 'SUN', period: P.P1, room: 'M2.102', capacity: 25, assigned: 0 },
      { type: 'tutorial', group: 3, studyGroup: 2, day: 'SUN', period: P.P3, room: 'M2.103', capacity: 25, assigned: 0 },
      { type: 'tutorial', group: 4, studyGroup: 2, day: 'MON', period: P.P3, room: 'M2.104', capacity: 25, assigned: 0 },
    ],
  },
];

async function cleanupFixtures() {
  const staffIds = STAFF_SPECS.map((s) => idFor(`staff:${s.key}`));
  const studentIds = STUDENT_SPECS.map((s) => idFor(`student:${s.key}`));
  const courseIds = COURSE_SPECS.map((c) => idFor(`course:${c.code}`));
  const offeringIds = COURSE_SPECS.map((c) => idFor(`offering:${c.code}`));
  const instructorIds = [idFor('instructor:doctor'), idFor('instructor:ta')];

  await M.ScheduleActivity.collection.deleteMany({ student: { $in: studentIds } });
  await M.SchedulingPreference.collection.deleteMany({ student: { $in: studentIds } });
  await M.CourseAttempt.collection.deleteMany({ student: { $in: studentIds } });
  await M.Schedule.collection.deleteMany({ student: { $in: studentIds } });
  await M.ScheduleGroup.collection.deleteMany({ 'entries.course': { $in: courseIds } });
  await M.Section.collection.deleteMany({ offering: { $in: offeringIds } });
  await M.CourseOffering.collection.deleteMany({ _id: { $in: offeringIds } });
  await M.Course.collection.deleteMany({ _id: { $in: courseIds } });
  await M.Instructor.collection.deleteMany({ _id: { $in: instructorIds } });
  await M.Student.collection.deleteMany({ _id: { $in: studentIds } });
  await M.Staff.collection.deleteMany({ _id: { $in: staffIds } });
}

async function ensureTermAndSettings() {
  // Ensure default Settings exist (e.g. creditHours.standardAllowance).
  // eslint-disable-next-line no-restricted-syntax
  for (const def of M.DEFAULT_SETTINGS) {
    // eslint-disable-next-line no-await-in-loop
    const exists = await M.Setting.exists({ key: def.key });
    if (!exists) {
      // eslint-disable-next-line no-await-in-loop
      await M.Setting.create(def);
    }
  }

  let term = await M.AcademicTerm.findOne({ isCurrent: true });
  const now = new Date();
  if (!term) {
    const year = now.getUTCFullYear();
    term = await M.AcademicTerm.create({
      _id: idFor('term:demo'),
      academicYear: `${year}/${year + 1}`,
      season: E.SEASONS.WINTER,
      name: `Winter ${year}/${year + 1}`,
      isCurrent: true,
      termStart: new Date(now.getTime() - 7 * DAY),
      teachingStart: new Date(now.getTime() - 2 * DAY),
      teachingEnd: new Date(now.getTime() + 85 * DAY),
      termEnd: new Date(now.getTime() + 95 * DAY),
      advisingDeadline: new Date(now.getTime() + 14 * DAY),
      swapDeadline: new Date(now.getTime() + 14 * DAY),
    });
  } else if (!term.isBeforeAdvisingDeadline(now) || now > term.termEnd) {
    // Keep advising open for testing without disturbing other fields on the current term.
    const nextDeadline = new Date(now.getTime() + 14 * DAY);
    nextDeadline.setHours(23, 59, 59, 0);
    const updates = { advisingDeadline: nextDeadline };
    if (now > term.termEnd) updates.termEnd = new Date(now.getTime() + 60 * DAY);
    await M.AcademicTerm.collection.updateOne({ _id: term._id }, { $set: updates });
    term = await M.AcademicTerm.findById(term._id);
  }
  return term;
}

async function seedFixtures() {
  const term = await ensureTermAndSettings();
  const passwordHash = await bcrypt.hash(PASSWORD, 10);

  // 1. Staff
  const staffDocs = {};
  // eslint-disable-next-line no-restricted-syntax
  for (const spec of STAFF_SPECS) {
    const _id = idFor(`staff:${spec.key}`);
    // eslint-disable-next-line no-await-in-loop
    staffDocs[spec.key] = await M.Staff.findOneAndUpdate(
      { _id },
      {
        $set: {
          role: spec.role,
          fullName: spec.fullName,
          email: spec.email,
          passwordHash,
          accountStatus: E.ACCOUNT_STATUS.ACTIVE,
          advising: { isMember: spec.isMember },
        },
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
    );
  }

  // 2. Instructors
  const doctor = await M.Instructor.findOneAndUpdate(
    { _id: idFor('instructor:doctor') },
    { $set: { kind: E.INSTRUCTOR_KINDS.DOCTOR, fullName: 'Dr. Nadia Mansour', email: 'nadia.mansour.aut@guc.edu.eg' } },
    { upsert: true, returnDocument: 'after' },
  );
  const ta = await M.Instructor.findOneAndUpdate(
    { _id: idFor('instructor:ta') },
    { $set: { kind: E.INSTRUCTOR_KINDS.TA, fullName: 'Eng. Karim Hassan', email: 'karim.hassan.aut@guc.edu.eg' } },
    { upsert: true, returnDocument: 'after' },
  );

  // 3. Courses, Published Offerings & Sections
  const courseByCode = {};
  const offeringByCode = {};
  const sectionByKey = {};

  // eslint-disable-next-line no-restricted-syntax
  for (const spec of COURSE_SPECS) {
    const courseMajor = spec.major || E.MAJORS.CS;
    const courseId = idFor(`course:${spec.code}`);
    // eslint-disable-next-line no-await-in-loop
    const course = await M.Course.findOneAndUpdate(
      { _id: courseId },
      {
        $set: {
          code: spec.code,
          name: spec.name,
          creditHours: spec.creditHours,
          contactHours: spec.contactHours,
          courseType: E.COURSE_TYPES.CORE,
          discipline: courseMajor === E.MAJORS.DMET ? E.DISCIPLINES.MEDIA : E.DISCIPLINES.CS,
          placements: [{ major: courseMajor, semester: spec.semester }],
          offeringSeasons: [E.SEASONS.WINTER, E.SEASONS.SPRING, E.SEASONS.SUMMER],
          isArchived: false,
        },
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
    );
    courseByCode[spec.code] = course;

    const offeringId = idFor(`offering:${spec.code}`);
    // eslint-disable-next-line no-await-in-loop
    const offering = await M.CourseOffering.findOneAndUpdate(
      { _id: offeringId },
      {
        $set: {
          term: term._id,
          course: course._id,
          courseCode: course.code,
          instructors: [
            { instructorId: doctor._id, kind: doctor.kind, fullName: doctor.fullName, email: doctor.email },
            { instructorId: ta._id, kind: ta.kind, fullName: ta.fullName, email: ta.email },
          ],
          eligibleGroups: [{ major: courseMajor, semester: spec.semester }],
          status: E.PUBLICATION_STATUS.PUBLISHED,
          publishedAt: new Date(),
        },
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
    );
    offeringByCode[spec.code] = offering;

    // eslint-disable-next-line no-restricted-syntax
    for (const slot of spec.slots) {
      const secKey = `${spec.code}:${slot.type}:${slot.group}`;
      const secId = idFor(`section:${secKey}`);
      const inst = slot.type === E.COMPONENT_TYPES.LECTURE ? doctor : ta;
      // eslint-disable-next-line no-await-in-loop
      const sec = await M.Section.findOneAndUpdate(
        { _id: secId },
        {
          $set: {
            offering: offering._id,
            term: term._id,
            course: course._id,
            type: slot.type,
            groupNumber: slot.group,
            ...(slot.studyGroup ? { major: courseMajor, semester: spec.semester, studyGroup: slot.studyGroup } : {}),
            label: `${slot.type[0].toUpperCase()}${slot.group}`,
            meetings: [{ day: slot.day, startMinute: slot.period[0], endMinute: slot.period[1], room: slot.room }],
            instructor: { instructorId: inst._id, kind: inst.kind, fullName: inst.fullName, email: inst.email },
            capacity: slot.capacity,
            assignedCount: slot.assigned,
          },
        },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
      );
      sectionByKey[secKey] = sec;
    }
  }

  // 4. Four Advising Students
  const studentDocs = {};
  // eslint-disable-next-line no-restricted-syntax
  for (const spec of STUDENT_SPECS) {
    const _id = idFor(`student:${spec.key}`);
    // eslint-disable-next-line no-await-in-loop
    studentDocs[spec.key] = await M.Student.findOneAndUpdate(
      { _id },
      {
        $set: {
          studentId: spec.studentId,
          fullName: spec.fullName,
          email: spec.email,
          passwordHash,
          accountStatus: E.ACCOUNT_STATUS.ACTIVE,
          enrollmentStatus: E.ENROLLMENT_STATUS.ACTIVE,
          studentType: E.STUDENT_TYPES.ADVISING,
          major: E.MAJORS.CS,
          currentSemester: spec.semester,
          academicStanding: E.ACADEMIC_STANDING.GOOD,
          gpa: 2.1,
          completedCreditHours: 96,
          advisingReasons: [E.ADVISING_REASONS.TRANSFER],
          assignedAdvisor: staffDocs.advisor._id,
          workflow: { term: term._id },
        },
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
    );
  }

  const actor = personSnapshot(staffDocs.advisor);
  const draftItem = (code, source = E.SCHEDULE_ITEM_SOURCES.ELIGIBLE, sections = {}) => ({
    course: courseByCode[code]._id,
    courseCode: code,
    creditHours: courseByCode[code].creditHours,
    offering: offeringByCode[code]._id,
    source,
    isMandatory: source === E.SCHEDULE_ITEM_SOURCES.MANDATORY,
    isRepeated: source === E.SCHEDULE_ITEM_SOURCES.MANDATORY,
    state: E.SCHEDULE_ITEM_STATES.ACTIVE,
    sections: {
      lecture: sections.lecture || null,
      tutorial: sections.tutorial || null,
      lab: sections.lab || null,
    },
    addedBy: staffDocs.advisor._id,
  });

  // Scenario 1: auto.prefs (draft with 3 courses, 0 slots, 3 ranked preferences)
  await M.Schedule.create({
    _id: idFor('schedule:prefs'),
    student: studentDocs.prefs._id,
    studentId: studentDocs.prefs.studentId,
    term: term._id,
    kind: E.SCHEDULE_KINDS.ADVISING,
    state: E.SCHEDULE_STATES.DRAFT,
    credit: { standardAllowance: 30, approvedExtraHours: 0 },
    items: [draftItem('AUT 501'), draftItem('AUT 502'), draftItem('AUT 503')],
    createdBy: actor,
  });
  await M.SchedulingPreference.create({
    student: studentDocs.prefs._id,
    term: term._id,
    items: [
      { kind: 'day_off', priority: 1, day: 'THU' },
      { kind: 'preferred_time_range', priority: 2, startMinute: 495, endMinute: 795 },
      { kind: 'preferred_group', priority: 3, course: courseByCode['AUT 502']._id, componentType: 'tutorial', groupNumber: 2 },
    ],
    note: 'Prefer Thursdays off and morning slots.',
  });

  // Scenario 2: auto.locks (draft with 3 courses, AUT 501 Tutorial 2 already assigned + WED avoided)
  await M.Schedule.create({
    _id: idFor('schedule:locks'),
    student: studentDocs.locks._id,
    studentId: studentDocs.locks.studentId,
    term: term._id,
    kind: E.SCHEDULE_KINDS.ADVISING,
    state: E.SCHEDULE_STATES.DRAFT,
    credit: { standardAllowance: 30, approvedExtraHours: 0 },
    items: [
      draftItem('AUT 501', E.SCHEDULE_ITEM_SOURCES.ELIGIBLE, {
        tutorial: sectionByKey['AUT 501:tutorial:2']._id,
      }),
      draftItem('AUT 502'),
      draftItem('AUT 503'),
    ],
    createdBy: actor,
  });
  await M.SchedulingPreference.create({
    student: studentDocs.locks._id,
    term: term._id,
    items: [{ kind: 'avoided_day', priority: 1, day: 'WED' }],
    note: 'Keep AUT 501 Tutorial 2 fixed and avoid Wednesdays if possible.',
  });

  // Scenario 3: auto.scratch (no draft yet! 1 failed mandatory course AUT 501 + eligible courses + preferences)
  await M.CourseAttempt.create({
    student: studentDocs.scratch._id,
    course: courseByCode['AUT 501']._id,
    courseCode: 'AUT 501',
    courseName: courseByCode['AUT 501'].name,
    creditHours: 4,
    academicYear: '2025/2026',
    season: E.SEASONS.SPRING,
    semesterNumber: 4,
    attemptType: E.ATTEMPT_TYPES.REGULAR,
    result: E.ATTEMPT_RESULTS.FAILED,
  });
  await M.SchedulingPreference.create({
    student: studentDocs.scratch._id,
    term: term._id,
    items: [
      { kind: 'day_off', priority: 1, day: 'SAT' },
      { kind: 'avoided_time_range', priority: 2, startMinute: 825, endMinute: 1035 },
    ],
    note: 'Prefer Saturday off and avoid late afternoon slots.',
  });

  // Scenario 4: auto.partial (draft with AUT 501, AUT 503, AUT 504 whose Lab is 15/15 full)
  await M.Schedule.create({
    _id: idFor('schedule:partial'),
    student: studentDocs.partial._id,
    studentId: studentDocs.partial.studentId,
    term: term._id,
    kind: E.SCHEDULE_KINDS.ADVISING,
    state: E.SCHEDULE_STATES.DRAFT,
    credit: { standardAllowance: 30, approvedExtraHours: 0 },
    items: [draftItem('AUT 501'), draftItem('AUT 503'), draftItem('AUT 504')],
    createdBy: actor,
  });

  await WorkflowService.recomputeForTerm(
    Object.values(studentDocs).map((s) => s._id),
    term._id,
  );

  return { term, password: PASSWORD };
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const isCleanup = args.has('--cleanup');
  const isReset = args.has('--reset');

  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run demo seed with NODE_ENV=production.');
  }
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is not set. Configure backend/.env first.');
  }

  await connectDB();
  try {
    const dbName = mongoose.connection.name;
    if (!dbName.startsWith('usms_')) {
      throw new Error(`Refusing to modify "${dbName}": demo seed only runs against a usms_* database.`);
    }

    if (isCleanup) {
      await cleanupFixtures();
      console.log(`Cleaned up auto-schedule demo fixtures from "${dbName}".`);
      return;
    }

    const alreadySeeded = await M.Student.exists({ _id: idFor('student:prefs') });
    if (alreadySeeded && !isReset) {
      console.log(`Auto-schedule demo fixtures already exist in "${dbName}". Run with --reset to restore initial state or --cleanup to remove them.`);
      return;
    }

    await cleanupFixtures();
    const { term, password } = await seedFixtures();

    console.log(`\nAuto-schedule demo seeded into "${dbName}" for term "${term.name}" (advising open until ${term.advisingDeadline.toISOString()}).`);
    console.log('\nStaff logins:');
    console.log(`  Advisor:     auto.advisor@guc.edu.eg     / ${password}`);
    console.log(`  Coordinator: auto.coordinator@guc.edu.eg / ${password}`);
    console.log('\nDemo advising students (search by Student ID in Advising Students):');
    console.log('  95-50001  Auto Prefs Student   — Draft with 3 courses + 3 ranked preferences (THU off, morning, AUT 502 T2)');
    console.log('  95-50002  Auto Locks Student   — Draft with AUT 501 T2 assigned (test slot locking + WED avoided)');
    console.log('  95-50003  Auto Scratch Student — No draft yet, 1 mandatory retake (AUT 501) + eligible courses (test Auto-build draft)');
    console.log('  95-50004  Auto Partial Student — Draft with AUT 504 whose Lab is full 15/15 (test best-effort partial fill)\n');
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
