/**
 * Isolated demo seed for testing Automatic Advising Timetable Creation AND Coordinator
 * Schedule Template Auto-Creation in the browser.
 *
 * Safe to run alongside existing data on any `usms_*` database (never runs in production):
 *   - Advising demo courses (`AUT 501`–`AUT 505`) are seeded as `elective` so they NEVER affect
 *     or break any existing standard schedule templates (ScheduleGroup ignores electives).
 *   - Coordinator template demo adds isolated Study Groups (10 & 11) directly onto an existing
 *     published cohort's real offerings (no fake core courses added), and `--cleanup` removes
 *     only those demo sections/templates.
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
import { requiredMeetingCount } from '../services/courseOfferingRules.js';
import { getTemplateCourses } from '../services/scheduleGroupService.js';
import personSnapshot from '../utils/personSnapshot.js';

const DAY = 24 * 60 * 60 * 1000;
const PASSWORD = process.env.AUTO_SCHEDULE_DEMO_PASSWORD || process.env.SEED_PASSWORD || 'Password123!';

const idFor = (key) => new mongoose.Types.ObjectId(
  createHash('sha256').update(`auto-schedule-demo-v1:${key}`).digest('hex').slice(0, 24),
);

const P = {
  P1: [495, 585], // 08:15–09:45
  P2: [600, 690], // 10:00–11:30
  P3: [705, 795], // 11:45–13:15
  P4: [825, 915], // 13:45–15:15
  P5: [945, 1035], // 15:45–17:15
};
const ALL_GRID_SLOTS = E.TEACHING_DAYS.flatMap((day) => Object.values(P).map(([startMinute, endMinute]) => ({ day, startMinute, endMinute })));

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

// Advising demo courses are ELECTIVES so they never appear in standard ScheduleGroup templates.
const ADVISING_COURSE_SPECS = [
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
      { type: 'tutorial', group: 2, day: 'SUN', period: P.P2, room: 'C7.102', capacity: 20, assigned: 1 },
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
      { type: 'lab', group: 1, day: 'WED', period: P.P4, room: 'C5.202', capacity: 15, assigned: 15 },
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
      { type: 'tutorial', group: 1, day: 'MON', period: P.P3, room: 'C5.301', capacity: 20, assigned: 19 },
      { type: 'tutorial', group: 2, day: 'THU', period: P.P3, room: 'C5.302', capacity: 20, assigned: 3 },
    ],
  },
];

// Legacy demo course codes from earlier revision — always cleaned up so no core courses linger.
const LEGACY_CODES = ['AUT 511', 'AUT 512'];
const DEMO_STUDY_GROUPS = [10, 11];

async function cleanupFixtures() {
  const staffIds = STAFF_SPECS.map((s) => idFor(`staff:${s.key}`));
  const studentIds = STUDENT_SPECS.map((s) => idFor(`student:${s.key}`));
  const allCodes = [...ADVISING_COURSE_SPECS.map((c) => c.code), ...LEGACY_CODES];
  const courseIds = allCodes.map((code) => idFor(`course:${code}`));
  const offeringIds = allCodes.map((code) => idFor(`offering:${code}`));
  const instructorIds = [idFor('instructor:doctor'), idFor('instructor:ta')];

  await M.ScheduleActivity.collection.deleteMany({ student: { $in: studentIds } });
  await M.SchedulingPreference.collection.deleteMany({ student: { $in: studentIds } });
  await M.CourseAttempt.collection.deleteMany({ student: { $in: studentIds } });
  await M.Schedule.collection.deleteMany({ student: { $in: studentIds } });
  // Remove any ScheduleGroups created for our demo study groups (10, 11) or legacy demo courses.
  await M.ScheduleGroup.collection.deleteMany({
    $or: [
      { groupNumber: { $in: DEMO_STUDY_GROUPS } },
      { 'entries.course': { $in: courseIds } },
    ],
  });
  // Remove demo sections on advising offerings + any demo Study Group 10/11 sections on real offerings.
  await M.Section.collection.deleteMany({
    $or: [
      { offering: { $in: offeringIds } },
      { studyGroup: { $in: DEMO_STUDY_GROUPS } },
    ],
  });
  await M.CourseOffering.collection.deleteMany({ _id: { $in: offeringIds } });
  await M.Course.collection.deleteMany({ _id: { $in: courseIds } });
  await M.Instructor.collection.deleteMany({ _id: { $in: instructorIds } });
  await M.Student.collection.deleteMany({ _id: { $in: studentIds } });
  await M.Staff.collection.deleteMany({ _id: { $in: staffIds } });
}

async function ensureTermAndSettings() {
  // eslint-disable-next-line no-restricted-syntax
  for (const def of M.DEFAULT_SETTINGS) {
    // eslint-disable-next-line no-await-in-loop
    if (!(await M.Setting.exists({ key: def.key }))) await M.Setting.create(def);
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
    const nextDeadline = new Date(now.getTime() + 14 * DAY);
    nextDeadline.setHours(23, 59, 59, 0);
    const updates = { advisingDeadline: nextDeadline };
    if (now > term.termEnd) updates.termEnd = new Date(now.getTime() + 60 * DAY);
    await M.AcademicTerm.collection.updateOne({ _id: term._id }, { $set: updates });
    term = await M.AcademicTerm.findById(term._id);
  }
  return term;
}

/**
 * Adds two clean, conflict-free demo Study Groups (Group 10: Tut 41–42, Group 11: Tut 43–44)
 * onto an existing published cohort's REAL offerings so existing templates are never broken.
 */
async function seedCoordinatorTemplateDemoGroups(term, fallbackDoctor, fallbackTa) {
  const candidateSemesters = term.season === E.SEASONS.SPRING ? [6, 4, 2, 10] : [5, 3, 7, 1];
  let chosen = null;

  // eslint-disable-next-line no-restricted-syntax
  for (const semester of candidateSemesters) {
    // eslint-disable-next-line no-restricted-syntax
    for (const major of [E.MAJORS.DMET, E.MAJORS.CS]) {
      // eslint-disable-next-line no-await-in-loop
      const courses = await getTemplateCourses(term._id, major, semester);
      if (courses.length >= 2) {
        chosen = { major, semester, courses };
        break;
      }
    }
    if (chosen) break;
  }

  if (!chosen) return null;

  const { major, semester, courses } = chosen;
  const pickInstructor = (offering, type) => {
    const needKind = type === E.COMPONENT_TYPES.LECTURE ? E.INSTRUCTOR_KINDS.DOCTOR : E.INSTRUCTOR_KINDS.TA;
    const match = (offering.instructors || []).find((i) => i.kind === needKind);
    if (match) return { instructorId: match.instructorId, kind: match.kind, fullName: match.fullName, email: match.email };
    const fb = needKind === E.INSTRUCTOR_KINDS.DOCTOR ? fallbackDoctor : fallbackTa;
    return { instructorId: fb._id, kind: fb.kind, fullName: fb.fullName, email: fb.email };
  };

  // Build conflict-free sections for Group 10 (Tutorials 41, 42) and Group 11 (Tutorials 43, 44).
  const groupDefs = [
    { studyGroup: 10, lecBase: 91, tutorials: [41, 42] },
    { studyGroup: 11, lecBase: 95, tutorials: [43, 44] },
  ];

  // eslint-disable-next-line no-restricted-syntax
  for (const gDef of groupDefs) {
    let slotCursor = 0;
    const nextMeetings = (count, roomTag) => {
      const result = [];
      for (let k = 0; k < count; k += 1) {
        const s = ALL_GRID_SLOTS[slotCursor % ALL_GRID_SLOTS.length];
        slotCursor += 1;
        result.push({ day: s.day, startMinute: s.startMinute, endMinute: s.endMinute, room: roomTag });
      }
      return result;
    };

    const lectureEndSlots = [];
    // 1. Place every course's primary lecture first (shared by all tutorials in this group).
    // eslint-disable-next-line no-restricted-syntax
    for (let idx = 0; idx < courses.length; idx += 1) {
      const { course, offering } = courses[idx];
      const lecCount = requiredMeetingCount(course, E.COMPONENT_TYPES.LECTURE);
      if (!lecCount) continue;
      const meetings = nextMeetings(lecCount, `D${gDef.studyGroup}.L${idx + 1}`);
      lectureEndSlots.push({ course, offering, meetings });
      // eslint-disable-next-line no-await-in-loop
      await M.Section.findOneAndUpdate(
        { _id: idFor(`tpl-sec:${major}:${semester}:g${gDef.studyGroup}:${course.code}:lec1`) },
        {
          $set: {
            offering: offering._id,
            term: term._id,
            course: course._id,
            type: E.COMPONENT_TYPES.LECTURE,
            groupNumber: gDef.lecBase,
            major,
            semester,
            studyGroup: gDef.studyGroup,
            meetings,
            instructor: pickInstructor(offering, E.COMPONENT_TYPES.LECTURE),
            capacity: 80,
            assignedCount: 0,
          },
        },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
      );
    }

    const afterLecturesCursor = slotCursor;
    let firstTut2Meeting = null;

    // 2. For each tutorial N of the group, place its tutorials & labs after all lectures (guaranteed clash-free!).
    // eslint-disable-next-line no-restricted-syntax
    for (let tIdx = 0; tIdx < gDef.tutorials.length; tIdx += 1) {
      const tutNum = gDef.tutorials[tIdx];
      slotCursor = afterLecturesCursor + (tIdx * 2); // slight offset between Tut 41 & Tut 42 for variety
      // eslint-disable-next-line no-restricted-syntax
      for (let idx = 0; idx < courses.length; idx += 1) {
        const { course, offering } = courses[idx];
        // eslint-disable-next-line no-restricted-syntax
        for (const type of [E.COMPONENT_TYPES.TUTORIAL, E.COMPONENT_TYPES.LAB]) {
          const count = requiredMeetingCount(course, type);
          if (!count) continue;
          const meetings = nextMeetings(count, `D${gDef.studyGroup}.${type[0].toUpperCase()}${tutNum}`);
          if (tIdx === 1 && !firstTut2Meeting) firstTut2Meeting = meetings[0];
          // eslint-disable-next-line no-await-in-loop
          await M.Section.findOneAndUpdate(
            { _id: idFor(`tpl-sec:${major}:${semester}:g${gDef.studyGroup}:${course.code}:${type}:${tutNum}`) },
            {
              $set: {
                offering: offering._id,
                term: term._id,
                course: course._id,
                type,
                groupNumber: tutNum,
                major,
                semester,
                studyGroup: gDef.studyGroup,
                meetings,
                instructor: pickInstructor(offering, type),
                capacity: 30,
                assignedCount: 0,
              },
            },
            { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
          );
        }
      }
    }

    // 3. On Group 10's first lecture course, add a 2nd lecture that CLASHES with Tutorial 42
    //    so Auto-create templates & Auto-pick lectures prove clash-free lecture selection!
    if (gDef.studyGroup === 10 && lectureEndSlots.length && firstTut2Meeting) {
      const first = lectureEndSlots[0];
      const count = requiredMeetingCount(first.course, E.COMPONENT_TYPES.LECTURE);
      const clashingMeetings = [
        { ...firstTut2Meeting, room: 'D10.L1B' },
        ...first.meetings.slice(1, count),
      ];
      await M.Section.findOneAndUpdate(
        { _id: idFor(`tpl-sec:${major}:${semester}:g10:${first.course.code}:lec2`) },
        {
          $set: {
            offering: first.offering._id,
            term: term._id,
            course: first.course._id,
            type: E.COMPONENT_TYPES.LECTURE,
            groupNumber: gDef.lecBase + 1,
            major,
            semester,
            studyGroup: 10,
            meetings: clashingMeetings,
            instructor: pickInstructor(first.offering, E.COMPONENT_TYPES.LECTURE),
            capacity: 80,
            assignedCount: 0,
          },
        },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
      );
    }
  }

  return { major, semester, groups: [10, 11], courseCount: courses.length };
}

async function seedFixtures() {
  const term = await ensureTermAndSettings();
  const passwordHash = await bcrypt.hash(PASSWORD, 10);

  // 1. Staff
  const staffDocs = {};
  // eslint-disable-next-line no-restricted-syntax
  for (const spec of STAFF_SPECS) {
    // eslint-disable-next-line no-await-in-loop
    staffDocs[spec.key] = await M.Staff.findOneAndUpdate(
      { _id: idFor(`staff:${spec.key}`) },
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

  // 3. Advising Demo Courses (ELECTIVES -> zero impact on any existing ScheduleGroup templates!)
  const courseByCode = {};
  const offeringByCode = {};
  const sectionByKey = {};

  // eslint-disable-next-line no-restricted-syntax
  for (const spec of ADVISING_COURSE_SPECS) {
    // eslint-disable-next-line no-await-in-loop
    const course = await M.Course.findOneAndUpdate(
      { _id: idFor(`course:${spec.code}`) },
      {
        $set: {
          code: spec.code,
          name: spec.name,
          creditHours: spec.creditHours,
          contactHours: spec.contactHours,
          courseType: E.COURSE_TYPES.ELECTIVE,
          discipline: E.DISCIPLINES.CS,
          placements: [{ major: E.MAJORS.CS, semester: spec.semester }],
          offeringSeasons: [E.SEASONS.WINTER, E.SEASONS.SPRING, E.SEASONS.SUMMER],
          isArchived: false,
        },
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
    );
    courseByCode[spec.code] = course;

    // eslint-disable-next-line no-await-in-loop
    const offering = await M.CourseOffering.findOneAndUpdate(
      { _id: idFor(`offering:${spec.code}`) },
      {
        $set: {
          term: term._id,
          course: course._id,
          courseCode: course.code,
          instructors: [
            { instructorId: doctor._id, kind: doctor.kind, fullName: doctor.fullName, email: doctor.email },
            { instructorId: ta._id, kind: ta.kind, fullName: ta.fullName, email: ta.email },
          ],
          eligibleGroups: [{ major: E.MAJORS.CS, semester: spec.semester }],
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
      const inst = slot.type === E.COMPONENT_TYPES.LECTURE ? doctor : ta;
      // eslint-disable-next-line no-await-in-loop
      sectionByKey[secKey] = await M.Section.findOneAndUpdate(
        { _id: idFor(`section:${secKey}`) },
        {
          $set: {
            offering: offering._id,
            term: term._id,
            course: course._id,
            type: slot.type,
            groupNumber: slot.group,
            label: `${slot.type[0].toUpperCase()}${slot.group}`,
            meetings: [{ day: slot.day, startMinute: slot.period[0], endMinute: slot.period[1], room: slot.room }],
            instructor: { instructorId: inst._id, kind: inst.kind, fullName: inst.fullName, email: inst.email },
            capacity: slot.capacity,
            assignedCount: slot.assigned,
          },
        },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
      );
    }
  }

  // 4. Coordinator Template Auto-Create Demo Study Groups (on real existing offerings!)
  const templateDemo = await seedCoordinatorTemplateDemoGroups(term, doctor, ta);

  // 5. Four Advising Students
  const studentDocs = {};
  // eslint-disable-next-line no-restricted-syntax
  for (const spec of STUDENT_SPECS) {
    // eslint-disable-next-line no-await-in-loop
    studentDocs[spec.key] = await M.Student.findOneAndUpdate(
      { _id: idFor(`student:${spec.key}`) },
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

  await M.Schedule.create({
    _id: idFor('schedule:locks'),
    student: studentDocs.locks._id,
    studentId: studentDocs.locks.studentId,
    term: term._id,
    kind: E.SCHEDULE_KINDS.ADVISING,
    state: E.SCHEDULE_STATES.DRAFT,
    credit: { standardAllowance: 30, approvedExtraHours: 0 },
    items: [
      draftItem('AUT 501', E.SCHEDULE_ITEM_SOURCES.ELIGIBLE, { tutorial: sectionByKey['AUT 501:tutorial:2']._id }),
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

  await WorkflowService.recomputeForTerm(Object.values(studentDocs).map((s) => s._id), term._id);
  return { term, password: PASSWORD, templateDemo };
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const isCleanup = args.has('--cleanup');
  const isReset = args.has('--reset');

  if (process.env.NODE_ENV === 'production') throw new Error('Refusing to run demo seed with NODE_ENV=production.');
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set. Configure backend/.env first.');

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
    const { term, password, templateDemo } = await seedFixtures();

    console.log(`\nAuto-schedule demo seeded into "${dbName}" for term "${term.name}" (advising open until ${term.advisingDeadline.toISOString()}).`);
    console.log('\nStaff logins:');
    console.log(`  Advisor:     auto.advisor@guc.edu.eg     / ${password}`);
    console.log(`  Coordinator: auto.coordinator@guc.edu.eg / ${password}`);
    console.log('\nDemo advising students (search by Student ID in Advising Students):');
    console.log('  95-50001  Auto Prefs Student   — Draft with 3 courses + 3 ranked preferences (THU off, morning, AUT 502 T2)');
    console.log('  95-50002  Auto Locks Student   — Draft with AUT 501 T2 assigned (auto-locked + WED avoided)');
    console.log('  95-50003  Auto Scratch Student — No draft yet, 1 mandatory retake (AUT 501) + eligible courses');
    console.log('  95-50004  Auto Partial Student — Draft with AUT 504 whose Lab is full 15/15 (best-effort partial fill)');
    if (templateDemo) {
      console.log(`\nCoordinator template auto-create demo (${templateDemo.major} Semester ${templateDemo.semester}, ${templateDemo.courseCount} real published courses):`);
      console.log(`  Study Group 10 (Tutorials 41–42) — includes a clashing alternate lecture to test auto-pick`);
      console.log(`  Study Group 11 (Tutorials 43–44) — complete clash-free group ready to publish\n`);
    }
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
