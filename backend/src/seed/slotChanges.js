/** Manual UI fixtures. Never wipes collections. See slotChanges.md for usage. */
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { createHash } from 'node:crypto';
import * as E from '../constants/index.js';
import {
  AcademicTerm, Course, CourseOffering, Schedule, Section, Setting,
  SlotChangeRequest, Staff, Student, User,
} from '../models/index.js';
import { deriveWorkflow } from '../services/workflowService.js';
import { passwordProblems } from '../utils/password.js';
import personSnapshot from '../utils/personSnapshot.js';

const DAY = 24 * 60 * 60 * 1000;
const DEADLINE_BACKUP_KEY = 'fixtures.slotChanges.deadline';
const idFor = (key) => new mongoose.Types.ObjectId(createHash('sha256').update(`slot-change-ui-v1:${key}`).digest('hex').slice(0, 24));
const studentKeys = ['review', 'processed', 'empty', 'no-schedule'];
const studentIds = studentKeys.map((key) => idFor(`student:${key}`));
const courseIds = [idFor('course:architecture'), idFor('course:databases')];
const staffIds = [idFor('advisor'), idFor('coordinator')];
const options = new Set(process.argv.slice(2));
const allowedOptions = ['--dry-run', '--cleanup', '--open-deadline', '--help'];

function buildFixtures(term, passwordHash, now = new Date()) {
  const ago = (hours) => new Date(now.getTime() - hours * 60 * 60 * 1000);
  const advisor = new Staff({
    _id: staffIds[0], fullName: 'Slot Demo Advisor', email: `slot.demo.advisor${E.EMAIL_DOMAINS.STAFF}`,
    passwordHash, role: E.ROLES.ADVISOR, advising: { isMember: true },
  });
  const coordinator = new Staff({
    _id: staffIds[1], fullName: 'Slot Demo Coordinator', email: `slot.demo.coordinator${E.EMAIL_DOMAINS.STAFF}`,
    passwordHash, role: E.ROLES.COORDINATOR,
  });
  const students = studentKeys.map((key, index) => new Student({
    _id: studentIds[index], fullName: `Slot Demo ${key.replace(/-/g, ' ')}`,
    email: `slot.${key}${E.EMAIL_DOMAINS.STUDENT}`, passwordHash,
    studentId: `98-9400${index + 1}`, studentType: E.STUDENT_TYPES.ADVISING,
    major: E.MAJORS.CS, currentSemester: 7, assignedAdvisor: advisor._id,
    advisorHistory: [{ advisor: advisor._id, assignedBy: coordinator._id, assignedAt: ago(72) }],
  }));
  const courses = ['Computer Architecture (slot-change demo)', 'Databases (slot-change demo)'].map((name, index) => new Course({
    _id: courseIds[index], code: `SLOT ${901 + index}`, name, creditHours: 3,
    contactHours: { lecture: 2, tutorial: 2, lab: 2 }, courseType: E.COURSE_TYPES.CORE,
    offeringSeasons: [term.season], placements: [{ major: E.MAJORS.CS, semester: 7 }],
    description: 'Synthetic course used only for manual slot-change UI testing.',
  }));
  const offerings = courses.map((course) => new CourseOffering({
    _id: idFor(`offering:${course.code}`), course: course._id, courseCode: course.code, term: term._id,
    status: E.PUBLICATION_STATUS.PUBLISHED, publishedAt: ago(72), publishedBy: coordinator._id,
    eligibleGroups: [{ major: E.MAJORS.CS, semester: 7 }],
  }));
  const components = E.values(E.COMPONENT_TYPES);
  const sections = courses.flatMap((course, courseIndex) => components.flatMap((type, componentIndex) => [1, 2].map((groupNumber) => new Section({
    _id: idFor(`section:${course.code}:${type}:${groupNumber}`), offering: offerings[courseIndex]._id,
    term: term._id, course: course._id, type, groupNumber,
    label: `${E.COMPONENT_TYPES.LECTURE === type ? 'Lecture' : type === E.COMPONENT_TYPES.TUTORIAL ? 'Tutorial' : 'Lab'} ${groupNumber}`,
    capacity: 30, assignedCount: 0,
    meetings: [{
      day: E.TEACHING_DAYS[courseIndex * 3 + componentIndex],
      startMinute: groupNumber === 1 ? 495 : 615, endMinute: groupNumber === 1 ? 585 : 705,
      room: `DEMO-${courseIndex + 1}${componentIndex + 1}${groupNumber}`,
    }],
  }))));
  const sectionFor = (course, type, group = 1) => sections.find((section) => section.course.equals(course._id) && section.type === type && section.groupNumber === group);
  const schedules = students.slice(0, 3).map((student, studentIndex) => {
    const processed = studentIndex === 1;
    return new Schedule({
      _id: idFor(`schedule:${studentKeys[studentIndex]}`), student: student._id, studentId: student.studentId,
      term: term._id, kind: E.SCHEDULE_KINDS.ADVISING,
      state: processed ? E.SCHEDULE_STATES.PROCESSED : E.SCHEDULE_STATES.READY_FOR_REVIEW,
      createdBy: personSnapshot(advisor), readyForReviewAt: ago(48), readyForReviewBy: personSnapshot(advisor),
      ...(processed ? { processedAt: ago(4), processedBy: personSnapshot(coordinator) } : {}),
      credit: { standardAllowance: 28 }, validation: { isComplete: true, checkedAt: ago(48), issues: [] },
      items: courses.map((course, courseIndex) => ({
        _id: idFor(`item:${studentKeys[studentIndex]}:${course.code}`),
        course: course._id, courseCode: course.code, offering: offerings[courseIndex]._id, creditHours: course.creditHours,
        source: E.SCHEDULE_ITEM_SOURCES.ELIGIBLE, state: E.SCHEDULE_ITEM_STATES.ACTIVE,
        sections: Object.fromEntries(components.map((type) => [type, sectionFor(course, type,
          // The approved tutorial request below has already been applied to both schedules.
          studentIndex < 2 && courseIndex === 0 && type === E.COMPONENT_TYPES.TUTORIAL ? 2 : 1)._id])),
      })),
    });
  });
  function requestFor(key, studentIndex, courseIndex, componentType, status, note, responseNote) {
    const schedule = schedules[studentIndex];
    const student = students[studentIndex];
    const course = courses[courseIndex];
    const approved = status === E.SLOT_CHANGE_STATUS.APPROVED;
    const decided = approved || status === E.SLOT_CHANGE_STATUS.REJECTED;
    const withdrawn = status === E.SLOT_CHANGE_STATUS.WITHDRAWN;
    const reviewer = approved ? coordinator : advisor;
    return new SlotChangeRequest({
      _id: idFor(`request:${key}`), term: term._id, schedule: schedule._id,
      scheduleItem: schedule.items[courseIndex]._id, student: student._id,
      studentSnapshot: personSnapshot(student), advisor: advisor._id,
      course: course._id, courseCode: course.code, componentType,
      currentSection: sectionFor(course, componentType)._id,
      preferenceNote: note, status, approvedSection: approved ? sectionFor(course, componentType, 2)._id : null,
      ...(decided ? { reviewedBy: personSnapshot(reviewer), reviewedAt: ago(12), responseNote } : {}),
      ...(withdrawn ? { withdrawnAt: ago(6) } : {}),
      history: [
        { to: E.SLOT_CHANGE_STATUS.PENDING, by: personSnapshot(student), at: ago(24) },
        ...(decided || withdrawn ? [{ from: E.SLOT_CHANGE_STATUS.PENDING, to: status, by: personSnapshot(withdrawn ? student : reviewer), at: ago(withdrawn ? 6 : 12), note: responseNote }] : []),
      ],
      createdAt: ago(24), updatedAt: ago(decided ? 12 : withdrawn ? 6 : 24),
    });
  }
  const requests = [
    requestFor('pending', 0, 0, E.COMPONENT_TYPES.LECTURE, E.SLOT_CHANGE_STATUS.PENDING, 'I would prefer lecture group 2.'),
    requestFor('approved', 0, 0, E.COMPONENT_TYPES.TUTORIAL, E.SLOT_CHANGE_STATUS.APPROVED, 'A later tutorial would help with my commute.', 'Approved tutorial group 2, from 10:15 to 11:45. Your schedule has been updated.'),
    requestFor('rejected', 0, 0, E.COMPONENT_TYPES.LAB, E.SLOT_CHANGE_STATUS.REJECTED, 'Could I attend lab group 2?', 'The requested lab group is unavailable. Your assigned lab remains group 1.'),
    requestFor('withdrawn', 0, 1, E.COMPONENT_TYPES.LECTURE, E.SLOT_CHANGE_STATUS.WITHDRAWN, 'I no longer need a different lecture group.'),
    requestFor('processed-approved', 1, 0, E.COMPONENT_TYPES.TUTORIAL, E.SLOT_CHANGE_STATUS.APPROVED, 'Please consider tutorial group 2.', 'Tutorial group 2 was approved before your schedule was processed.'),
  ];
  for (const schedule of schedules) {
    for (const item of schedule.items) {
      for (const sectionId of Object.values(item.sections.toObject())) {
        const section = sections.find((candidate) => candidate._id.equals(sectionId));
        if (section) section.assignedCount += 1;
      }
    }
  }
  students.forEach((student, index) => {
    student.workflow = deriveWorkflow(student, term._id, {
      schedule: schedules[index] || null,
      pendingSlotChange: requests.some((request) => request.student.equals(student._id) && request.status === E.SLOT_CHANGE_STATUS.PENDING),
    }, now);
  });
  const fixtures = { students, staff: [advisor, coordinator], courses, offerings, sections, schedules, requests };
  // Native replacements do not run Mongoose's timestamp middleware.
  for (const document of Object.values(fixtures).flat()) {
    document.createdAt ??= now;
    document.updatedAt ??= now;
  }
  return fixtures;
}

async function assertFixtureOwnership(fixtures, session) {
  for (const document of [...fixtures.students, ...fixtures.staff, ...fixtures.courses]) {
    const model = document instanceof Course ? Course : User;
    const identity = document instanceof Course ? { code: document.code } : {
      $or: [{ email: document.email }, ...(document.studentId ? [{ studentId: document.studentId }] : [])],
    };
    const collision = await model.exists({ ...identity, _id: { $ne: document._id } }).session(session);
    if (collision) throw new Error(`Fixture identity is already used by another document: ${document.email || document.code}`);
  }
  const externalSchedule = await Schedule.exists({ student: { $nin: studentIds }, 'items.course': { $in: courseIds } }).session(session);
  if (externalSchedule) throw new Error('A non-demo student uses a demo course. Remove that assignment before resetting these fixtures.');
}

async function openDeadline(term, session) {
  const backup = await Setting.findOne({ key: DEADLINE_BACKUP_KEY }).session(session);
  if (backup && String(backup.value.termId) !== String(term._id)) {
    throw new Error('A deadline backup exists for a different term. Run --cleanup before opening another term.');
  }
  const extendedDeadline = new Date(Math.max(term.advisingDeadline.getTime(), Date.now() + 7 * DAY));
  await Setting.updateOne({ key: DEADLINE_BACKUP_KEY }, {
    $set: { value: { termId: String(term._id), original: backup?.value.original || term.advisingDeadline.toISOString(), extended: extendedDeadline.toISOString() }, description: 'Original deadline saved by the slot-change UI fixture script.' },
  }, { upsert: true, session });
  // Explicit test-only override: normal term validation forbids reopening after teaching week 2.
  await AcademicTerm.collection.updateOne({ _id: term._id }, { $set: { advisingDeadline: extendedDeadline } }, { session });
  console.log(`Demo deadline opened until ${extendedDeadline.toISOString()}; --cleanup restores the original deadline.`);
}

async function cleanup(session) {
  const externalSchedule = await Schedule.exists({ student: { $nin: studentIds }, 'items.course': { $in: courseIds } }).session(session);
  if (externalSchedule) throw new Error('A non-demo student uses a demo course. Remove that assignment before cleanup.');
  await SlotChangeRequest.deleteMany({ student: { $in: studentIds } }, { session });
  await Schedule.deleteMany({ student: { $in: studentIds } }, { session });
  // Native delete is intentional: demo seat counts disappear with these demo schedules.
  await Section.collection.deleteMany({ course: { $in: courseIds } }, { session });
  await CourseOffering.deleteMany({ course: { $in: courseIds } }, { session });
  await Course.deleteMany({ _id: { $in: courseIds } }, { session });
  await User.deleteMany({ _id: { $in: [...studentIds, ...staffIds] } }, { session });
  const backup = await Setting.findOne({ key: DEADLINE_BACKUP_KEY }).session(session);
  if (backup) {
    const restored = await AcademicTerm.collection.updateOne({
      _id: new mongoose.Types.ObjectId(backup.value.termId), advisingDeadline: new Date(backup.value.extended),
    }, { $set: { advisingDeadline: new Date(backup.value.original) } }, { session });
    if (!restored.matchedCount) console.log('Deadline was changed separately (or the term was removed); left it unchanged.');
    await Setting.deleteOne({ _id: backup._id }, { session });
  }
}

async function main() {
  for (const option of options) if (!allowedOptions.includes(option)) throw new Error(`Unknown option: ${option}`);
  if (options.has('--help')) {
    console.log('npm run seed:slot-changes -- [--dry-run | --cleanup | --open-deadline]\nSee src/seed/slotChanges.md.');
    return;
  }
  if (options.has('--cleanup') && (options.has('--dry-run') || options.has('--open-deadline'))) {
    throw new Error('--cleanup must be used on its own.');
  }
  if (options.has('--dry-run') && options.has('--open-deadline')) throw new Error('--dry-run does not change deadlines.');
  if (!options.has('--dry-run') && process.env.NODE_ENV === 'production') throw new Error('Demo fixtures cannot run with NODE_ENV=production.');
  const password = process.env.SLOT_CHANGE_DEMO_PASSWORD || process.env.SEED_PASSWORD || 'Password123!';
  if (passwordProblems(password).length) throw new Error('Demo password must contain ' + passwordProblems(password).join(', '));
  if (!options.has('--dry-run')) {
    if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set. Run from backend/ with backend/.env configured.');
    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  }
  if (options.has('--cleanup')) {
    const session = await mongoose.startSession();
    try { await session.withTransaction(() => cleanup(session)); } finally { await session.endSession(); }
    console.log('Slot-change demo fixtures removed. Other accounts and course data were kept.');
    return;
  }
  const term = options.has('--dry-run')
    ? { _id: idFor('dry-run-term'), season: E.SEASONS.WINTER }
    : await AcademicTerm.findOne({ isCurrent: true });
  if (!term) throw new Error('No current academic term exists. Create a term in the app before running this script.');
  const fixtures = buildFixtures(term, await bcrypt.hash(password, 10));
  const documents = Object.values(fixtures).flat();
  for (const document of documents) await document.validate();
  if (options.has('--dry-run')) {
    console.log(`Validated ${documents.length} fixture documents without connecting to a database.`);
    return;
  }
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await assertFixtureOwnership(fixtures, session);
      if (options.has('--open-deadline')) await openDeadline(term, session);
      // Reset manual requests made by these demo accounts, including their withdrawn/decided requests.
      await SlotChangeRequest.deleteMany({ student: { $in: studentIds } }, { session });
      for (const document of documents) {
        await document.constructor.collection.replaceOne({ _id: document._id }, document.toObject({ virtuals: false }), { upsert: true, session });
      }
    });
  } finally {
    await session.endSession();
  }
  console.log(`Slot-change demo fixtures ready in database "${mongoose.connection.name}" for ${term.name}.`);
  console.table(fixtures.students.map((student, index) => ({
    email: student.email, scenario: ['All four statuses; submit and withdraw', 'Processed schedule; new requests disabled', 'Review-ready schedule; empty request history', 'No schedule; empty request history'][index],
  })));
  console.log(`Password for demo accounts: ${password}\nPage: http://localhost:5173/student/slot-changes/new`);
  if (!options.has('--open-deadline') && !term.isBeforeAdvisingDeadline()) {
    console.log('The advising deadline has passed: history and withdrawal work, but new requests are closed.\nTo test submission, rerun with --open-deadline (temporarily changes the current term for all students).');
  }
}

try {
  await main();
} catch (error) {
  // Connection errors may embed credentials. Keep the message actionable without printing the URI.
  console.error(`Slot-change demo failed: ${error.message.replace(/mongodb(?:\+srv)?:\/\/\S+/g, '[MongoDB URI redacted]')}`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
