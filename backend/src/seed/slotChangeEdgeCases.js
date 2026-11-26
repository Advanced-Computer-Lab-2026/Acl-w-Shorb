/** Independent manual edge-case fixtures. Never wipes collections. See slotChangeEdgeCases.md. */
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import * as E from '../constants/index.js';
import {
  AcademicTerm, Course, CourseOffering, Schedule, Section, Setting,
  SlotChangeRequest, Staff, Student, User, Notification, ScheduleActivity,
} from '../models/index.js';
import { deriveWorkflow } from '../services/workflowService.js';
import { passwordProblems } from '../utils/password.js';
import personSnapshot from '../utils/personSnapshot.js';

const DAY = 24 * 60 * 60 * 1000;
const DEADLINE_BACKUP_KEY = 'fixtures.slotChangeEdgeCases.deadline';
const idFor = (key) => new mongoose.Types.ObjectId(createHash('sha256').update(`slot-change-edge-cases-v1:${key}`).digest('hex').slice(0, 24));
const studentKeys = ['repeated', 'pending', 'dense', 'sparse', 'empty', 'processed', 'no-schedule', 'guided'];
const studentIds = studentKeys.map((key) => idFor(`student:${key}`));
const courseIds = [0, 1, 2, 3].map((index) => idFor(`course:${index}`));
const staffIds = [idFor('advisor'), idFor('coordinator')];
const options = new Set(process.argv.slice(2));
const allowedOptions = ['--dry-run', '--cleanup', '--open-deadline', '--help'];

// Each assigned component references ONE section with several meetings, matching the real model.
export function buildSlotChangeEdgeFixtures(term, passwordHash, { guidedOnly = false, now = new Date() } = {}) {
  const referenceTime = guidedOnly ? Math.min(now.getTime(), term.advisingDeadline.getTime()) : now.getTime();
  const ago = (hours) => new Date(referenceTime - hours * 60 * 60 * 1000);
  const advisor = new Staff({
    _id: staffIds[0], fullName: 'Slot Edge Advisor', email: `slot.edge.advisor${E.EMAIL_DOMAINS.STAFF}`,
    passwordHash, role: E.ROLES.ADVISOR, advising: { isMember: true },
  });
  const coordinator = new Staff({
    _id: staffIds[1], fullName: 'Slot Edge Coordinator', email: `slot.edge.coordinator${E.EMAIL_DOMAINS.STAFF}`,
    passwordHash, role: E.ROLES.COORDINATOR,
  });
  const keys = guidedOnly ? ['guided'] : studentKeys;
  const students = keys.map((key) => {
    const index = studentKeys.indexOf(key);
    return new Student({
      _id: studentIds[index], fullName: `Slot Edge ${key}`,
      email: `slot.edge.${key}${E.EMAIL_DOMAINS.STUDENT}`, passwordHash,
      studentId: `98-9500${index + 1}`, studentType: E.STUDENT_TYPES.ADVISING,
      major: E.MAJORS.CS, currentSemester: 7, assignedAdvisor: advisor._id,
      advisorHistory: [{ advisor: advisor._id, assignedBy: coordinator._id, assignedAt: ago(72) }],
    });
  });
  const names = [
    'Repeated Lectures Tutorials and Laboratories',
    'Distributed Systems and Advanced Database Implementation with Extended Course Names',
    'Dense Timetable Boundary Periods',
    'Independent Study Lecture Only',
  ];
  const courses = (guidedOnly ? names.slice(0, 2) : names).map((name, index) => new Course({
    _id: courseIds[index], code: `EDGE ${951 + index}`, name, creditHours: 3,
    contactHours: { lecture: 2, tutorial: index === 3 ? 0 : 2, lab: index === 3 ? 0 : 2 },
    courseType: E.COURSE_TYPES.CORE, offeringSeasons: [term.season],
    placements: [{ major: E.MAJORS.CS, semester: 7 }],
    description: 'Synthetic slot-selection edge-case fixture; remove with slotChangeEdgeCases.js --cleanup.',
  }));
  const offerings = courses.map((course) => new CourseOffering({
    _id: idFor(`offering:${course.code}`), course: course._id, courseCode: course.code, term: term._id,
    status: E.PUBLICATION_STATUS.PUBLISHED, publishedAt: ago(72), publishedBy: coordinator._id,
    eligibleGroups: [{ major: E.MAJORS.CS, semester: 7 }],
  }));
  const components = ['lecture', 'tutorial', 'lab'];
  const starts = [495, 600, 705, 825, 945]; // Every engineering grid period, including first/last.
  const sections = courses.flatMap((course, courseIndex) =>
    (courseIndex === 3 ? ['lecture'] : components).map((type, componentIndex) => new Section({
      _id: idFor(`section:${course.code}:${type}`), offering: offerings[courseIndex]._id,
      term: term._id, course: course._id, type, groupNumber: 1,
      label: `${type} group 1`, capacity: 30, assignedCount: 0,
      meetings: Array.from({ length: courseIndex === 3 ? 1 : 3 }, (_, meetingIndex) => {
        const position = courseIndex === 3 ? 29 : courseIndex * 9 + componentIndex * 3 + meetingIndex;
        const startMinute = starts[position % 5];
        return {
          _id: idFor(`meeting:${course.code}:${type}:${meetingIndex}`),
          day: E.TEACHING_DAYS[Math.floor(position / 5)], startMinute, endMinute: startMinute + 90,
          room: courseIndex === 1 ? `EDGE-Extended-Laboratory-Building-Room-${componentIndex + 1}` : `EDGE-${courseIndex + 1}${componentIndex + 1}`,
        };
      }),
    })));
  const schedules = students.map((student, index) => {
    const key = keys[index];
    if (key === 'no-schedule') return null;
    const courseIndexes = key === 'empty' ? [] : key === 'sparse' ? [3] : key === 'dense' ? [0, 1, 2, 3] : [0, 1];
    const processed = key === 'processed';
    return new Schedule({
      _id: idFor(`schedule:${key}`), student: student._id, studentId: student.studentId,
      term: term._id, kind: E.SCHEDULE_KINDS.ADVISING,
      state: processed ? E.SCHEDULE_STATES.PROCESSED : E.SCHEDULE_STATES.READY_FOR_REVIEW,
      createdBy: personSnapshot(advisor), readyForReviewAt: ago(48), readyForReviewBy: personSnapshot(advisor),
      ...(processed ? { processedAt: ago(4), processedBy: personSnapshot(coordinator) } : {}),
      credit: { standardAllowance: 28 }, validation: { isComplete: key !== 'empty', checkedAt: ago(48), issues: [] },
      items: courseIndexes.map((courseIndex) => {
        const course = courses[courseIndex];
        return {
          _id: idFor(`item:${key}:${course.code}`), course: course._id, courseCode: course.code,
          offering: offerings[courseIndex]._id, creditHours: course.creditHours,
          source: E.SCHEDULE_ITEM_SOURCES.ELIGIBLE, state: E.SCHEDULE_ITEM_STATES.ACTIVE,
          sections: Object.fromEntries(sections.filter((section) => section.course.equals(course._id)).map((section) => [section.type, section._id])),
        };
      }),
    });
  }).filter(Boolean);

  function pendingRequest({ key, schedule, item, componentType, meeting, note }) {
    const student = students.find((candidate) => candidate._id.equals(schedule.student));
    const submittedAt = ago(24);
    return new SlotChangeRequest({
      _id: idFor(`request:${key}`), term: term._id, schedule: schedule._id,
      scheduleItem: item._id, student: student._id, studentSnapshot: personSnapshot(student),
      advisor: advisor._id, course: item.course, courseCode: item.courseCode, componentType,
      currentSection: item.sections[componentType], status: E.SLOT_CHANGE_STATUS.PENDING,
      ...(meeting && { meetingId: meeting._id, currentMeeting: meeting.toObject() }),
      preferenceNote: note,
      history: [{ to: E.SLOT_CHANGE_STATUS.PENDING, by: personSnapshot(student), at: submittedAt }],
      createdAt: submittedAt, updatedAt: submittedAt,
    });
  }

  const pendingSchedule = schedules.find((schedule) => schedule._id.equals(idFor('schedule:pending')));
  const requests = guidedOnly ? [] : ['lecture', 'lab'].map((componentType, index) => pendingRequest({
    key: `pending:${componentType}`, schedule: pendingSchedule, item: pendingSchedule.items[index], componentType,
    note: 'All three meetings of this component should be unavailable for a duplicate request.',
  }));
  const guidedSchedule = schedules.find((schedule) => schedule._id.equals(idFor('schedule:guided')));
  const guidedItem = guidedSchedule.items[0];
  const tutorial = sections.find((section) => section._id.equals(guidedItem.sections.tutorial));
  requests.push(pendingRequest({
    key: 'guided:tutorial:2', schedule: guidedSchedule, item: guidedItem, componentType: E.COMPONENT_TYPES.TUTORIAL,
    meeting: tutorial.meetings[1], note: 'I would prefer an earlier period for Tutorial 2.',
  }));

  for (const schedule of schedules) {
    for (const item of schedule.items) {
      for (const section of sections) {
        if (Object.values(item.sections.toObject()).some((id) => id && section._id.equals(id))) section.assignedCount += 1;
      }
    }
  }
  students.forEach((student) => {
    student.workflow = deriveWorkflow(student, term._id, {
      schedule: schedules.find((schedule) => schedule.student.equals(student._id)) || null,
      pendingSlotChange: requests.some((request) => request.student.equals(student._id)),
    }, now);
  });
  const fixtures = { students, staff: [advisor, coordinator], courses, offerings, sections, schedules, requests };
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

function checkScenarios({ students, sections, schedules, requests }) {
  assert.equal(students.length, 8);
  assert.equal(requests.length, 3);
  const expectedMeetings = { repeated: 18, pending: 18, dense: 28, sparse: 1, empty: 0, processed: 18, guided: 18 };
  const assignedCounts = new Map();
  assert.equal(schedules.length, Object.keys(expectedMeetings).length);
  for (const [key, expectedCount] of Object.entries(expectedMeetings)) {
    const schedule = schedules.find((candidate) => candidate._id.equals(idFor(`schedule:${key}`)));
    assert.ok(schedule, `Missing schedule for ${key}`);
    const occupied = new Set();
    let count = 0;
    for (const item of schedule.items) {
      for (const id of Object.values(item.sections.toObject()).filter(Boolean)) {
        const section = sections.find((candidate) => candidate._id.equals(id));
        assert.ok(section, 'Assigned section must exist');
        assignedCounts.set(String(id), (assignedCounts.get(String(id)) || 0) + 1);
        for (const meeting of section.meetings) {
          const cell = `${meeting.day}:${meeting.startMinute}`;
          assert.ok(!occupied.has(cell), 'Fixture meetings must not cover each other in the grid');
          occupied.add(cell);
          count += 1;
        }
      }
    }
    assert.equal(count, expectedCount, `Meeting count for ${key}`);
  }
  for (const section of sections) assert.equal(section.assignedCount, assignedCounts.get(String(section._id)) || 0);

  const guided = schedules.find((schedule) => schedule._id.equals(idFor('schedule:guided')));
  const guidedRequests = requests.filter((request) => request.schedule.equals(guided._id));
  assert.equal(guided.state, E.SCHEDULE_STATES.READY_FOR_REVIEW);
  assert.equal(guidedRequests.length, 1);
  const [request] = guidedRequests;
  const tutorial = sections.find((section) => section._id.equals(guided.items[0].sections.tutorial));
  assert.equal(request.status, E.SLOT_CHANGE_STATUS.PENDING);
  assert.equal(request.componentType, E.COMPONENT_TYPES.TUTORIAL);
  assert.ok(request.scheduleItem.equals(guided.items[0]._id));
  assert.ok(request.currentSection.equals(tutorial._id));
  assert.ok(request.meetingId.equals(tutorial.meetings[1]._id));
  assert.ok(request.currentMeeting._id.equals(request.meetingId));
}

async function openDeadline(term, session) {
  if (await Setting.exists({ key: 'fixtures.slotChanges.deadline' }).session(session)) {
    throw new Error('The original slot-change seed has an active deadline override. Clean it up before using this script with --open-deadline.');
  }
  const backup = await Setting.findOne({ key: DEADLINE_BACKUP_KEY }).session(session);
  if (backup && String(backup.value.termId) !== String(term._id)) {
    throw new Error('A deadline backup exists for a different term. Run --cleanup before opening another term.');
  }
  const extendedDeadline = new Date(Math.max(term.advisingDeadline.getTime(), Date.now() + 7 * DAY));
  await Setting.updateOne({ key: DEADLINE_BACKUP_KEY }, {
    $set: { value: { termId: String(term._id), original: backup?.value.original || term.advisingDeadline.toISOString(), extended: extendedDeadline.toISOString() }, description: 'Original deadline saved by the independent slot-change edge-case fixture script.' },
  }, { upsert: true, session });
  // Explicit test-only override: normal term validation forbids reopening after teaching week 2.
  await AcademicTerm.collection.updateOne({ _id: term._id }, { $set: { advisingDeadline: extendedDeadline } }, { session });
  console.log(`Demo deadline opened until ${extendedDeadline.toISOString()}; --cleanup restores the original deadline.`);
}

async function clearTestInteractions(session) {
  const requests = await SlotChangeRequest.find({ student: { $in: studentIds } }).select('_id').session(session).lean();
  await Notification.deleteMany({ $or: [
    { recipient: { $in: [...studentIds, ...staffIds] } },
    { 'entity.id': { $in: requests.map((request) => request._id) } },
  ] }, { session });
  await ScheduleActivity.deleteMany({ student: { $in: studentIds } }, { session }).setOptions({ allowMutation: true });
  await SlotChangeRequest.deleteMany({ student: { $in: studentIds } }, { session });
}

async function cleanup(session) {
  const externalSchedule = await Schedule.exists({ student: { $nin: studentIds }, 'items.course': { $in: courseIds } }).session(session);
  if (externalSchedule) throw new Error('A non-demo student uses a demo course. Remove that assignment before cleanup.');
  await clearTestInteractions(session);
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
    console.log('node src/seed/slotChangeEdgeCases.js [--dry-run | --cleanup | --open-deadline]\nSee src/seed/slotChangeEdgeCases.md.');
    return;
  }
  if (options.has('--cleanup') && (options.has('--dry-run') || options.has('--open-deadline'))) {
    throw new Error('--cleanup must be used on its own.');
  }
  if (options.has('--dry-run') && options.has('--open-deadline')) throw new Error('--dry-run does not change deadlines.');
  if (!options.has('--dry-run') && process.env.NODE_ENV === 'production') throw new Error('Demo fixtures cannot run with NODE_ENV=production.');
  const password = process.env.SLOT_EDGE_CASE_PASSWORD || process.env.SEED_PASSWORD || 'Password123!';
  if (passwordProblems(password).length) throw new Error('Demo password must contain ' + passwordProblems(password).join(', '));
  if (!options.has('--dry-run')) {
    if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set. Run from backend/ with backend/.env configured.');
    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  }
  if (options.has('--cleanup')) {
    const session = await mongoose.startSession();
    try { await session.withTransaction(() => cleanup(session)); } finally { await session.endSession(); }
    console.log('Slot-change edge-case fixtures removed. Other accounts and course data were kept.');
    return;
  }
  const term = options.has('--dry-run')
    ? { _id: idFor('dry-run-term'), season: E.SEASONS.WINTER }
    : await AcademicTerm.findOne({ isCurrent: true });
  if (!term) throw new Error('No current academic term exists. Create a term in the app before running this script.');
  const fixtures = buildSlotChangeEdgeFixtures(term, await bcrypt.hash(password, 10));
  checkScenarios(fixtures);
  const documents = Object.values(fixtures).flat();
  for (const document of documents) await document.validate();
  if (options.has('--dry-run')) {
    console.log(`Validated ${documents.length} fixture documents, meeting counts, non-overlapping grid cells, and seat counts without connecting to a database.`);
    return;
  }
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await assertFixtureOwnership(fixtures, session);
      if (options.has('--open-deadline')) await openDeadline(term, session);
      // Reset manual requests made by these demo accounts, including their withdrawn/decided requests.
      await clearTestInteractions(session);
      for (const document of documents) {
        await document.constructor.collection.replaceOne({ _id: document._id }, document.toObject({ virtuals: false }), { upsert: true, session });
      }
    });
  } finally {
    await session.endSession();
  }
  console.log(`Slot-change edge-case fixtures ready in database "${mongoose.connection.name}" for ${term.name}.`);
  console.table(fixtures.students.map((student, index) => ({
    email: student.email, scenario: ['3 meetings per component; no pending requests', 'Pending lecture and lab block all their meetings', '28 meetings across all days/periods; long text', 'Lecture only; five days off; last period', 'Ready for review; zero courses/events', 'Processed; composer unavailable', 'No schedule; composer unavailable', 'Guided request: EDGE 951 Tutorial 2 is pending; Tutorials 1 and 3 can be requested'][index],
  })));
  console.log(`Password for demo accounts: ${password}\nPage: http://localhost:5173/student/slot-changes/new`);
  if (!options.has('--open-deadline') && !term.isBeforeAdvisingDeadline()) {
    console.log('The advising deadline has passed: history and withdrawal work, but new requests are closed.\nTo test submission, rerun with --open-deadline (temporarily changes the current term for all students).');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main();
  } catch (error) {
    // Connection errors may embed credentials. Keep the message actionable without printing the URI.
    console.error(`Slot-change edge-case failed: ${error.message.replace(/mongodb(?:\+srv)?:\/\/\S+/g, '[MongoDB URI redacted]')}`);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
