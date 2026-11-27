// Integration tests for Reqs 59, 60, 63, 64 through the real API and a real MongoDB.
// Run from backend/:  node --test src/controllers/advisingPackage.test.js
// SAFETY: refuses to run unless the connected database is a personal one (name starts with "usms_").
// Fixtures are tracked by _id and deleted at the end; collections are never wiped.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import app from '../app.js';
import {
  AcademicTerm, Course, CourseAttempt, CourseOffering, MandatoryCourseRemovalRequest, Notification, Schedule,
  ScheduleActivity, Setting, Staff, Student,
} from '../models/index.js';
import { deriveWorkflow } from '../services/workflowService.js';
import { curriculumFor } from '../services/advisingProfileService.js';
import { applyBachelorRegistration } from '../services/advisingDraftService.js';
import { populateForValidation, validateAdvisingSchedule } from '../services/scheduleValidationService.js';
import { getStudentAcademicHistory } from '../services/courseHistoryService.js';
import { loadContext as loadGraduationContext } from '../services/graduationPlanService.js';
import {
  api, connectDb, disconnectDb, startTestServer, stopTestServer, tokenFor,
} from './swapRequestTestUtils.js';

const RUN = Math.random().toString(36).slice(2, 7).replace(/\d/g, 'q');
// Unique within the run: student IDs and course codes have unique indexes (a repeat failed a run once).
const usedNums = new Set();
const NUM = () => {
  let n;
  do n = String(10000 + Math.floor(Math.random() * 89999)); while (usedNums.has(n));
  usedNums.add(n);
  return n;
};
const created = { users: [], terms: [], courses: [], offerings: [], attempts: [] };
const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();

let T; let closedTerm; let summerTerm;
let advisor; let outsider; let coordinator; let admin;
let tok;
const C = {}; // fixture courses by key

/* ------------------------------------------------------------------ */
/* Fixture builders                                                    */
/* ------------------------------------------------------------------ */
async function makeTerm(season, year, { advisingDeadline } = {}) {
  // Raw insert: dates around today in a far-away academic year (never collides with real terms).
  const { insertedId } = await AcademicTerm.collection.insertOne({
    academicYear: `${year}/${year + 1}`,
    season,
    name: `${season[0].toUpperCase()}${season.slice(1)} ${year}/${year + 1}`,
    termStart: new Date(now - 10 * DAY),
    teachingStart: new Date(now - 5 * DAY),
    teachingEnd: new Date(now + 50 * DAY),
    termEnd: new Date(now + 60 * DAY),
    advisingDeadline: advisingDeadline ?? new Date(now + 30 * DAY),
    swapDeadline: new Date(now + 30 * DAY),
    timezone: 'Africa/Cairo',
    isCurrent: false,
  });
  created.terms.push(insertedId);
  return AcademicTerm.findById(insertedId);
}

async function makeCourse(key, prefix, { creditHours = 4, semester = 9, courseType = 'core', isBachelorProject = false, contact } = {}) {
  const doc = await Course.create({
    code: `${prefix} ${NUM()}`,
    name: `QA ${key} ${RUN}`,
    creditHours,
    contactHours: contact || { lecture: 2, tutorial: 2, lab: 0 },
    courseType,
    placements: [{ major: 'CS', semester }],
    offeringSeasons: ['winter', 'spring'],
    isBachelorProject,
  });
  created.courses.push(doc._id);
  C[key] = doc;
  return doc;
}

async function publish(term, course) {
  const doc = await CourseOffering.create({
    term: term._id, course: course._id, courseCode: course.code, status: E.PUBLICATION_STATUS.PUBLISHED,
  });
  created.offerings.push(doc._id);
  return doc;
}

let studentSeq = 0;
async function makeStudent(over = {}) {
  studentSeq += 1;
  const doc = await Student.create({
    fullName: `QA Student ${RUN} ${studentSeq}`,
    email: `qa${RUN}${studentSeq}@student.guc.edu.eg`,
    passwordHash: 'test-only-hash',
    studentId: `98-${NUM()}`,
    studentType: E.STUDENT_TYPES.ADVISING,
    major: 'CS',
    currentSemester: 7,
    gpa: 2.0,
    completedCreditHours: 100,
    academicStanding: 'good',
    ...over,
  });
  created.users.push(doc._id);
  return doc;
}

async function makeStaff(role, isMember = false) {
  studentSeq += 1;
  const doc = await Staff.create({
    fullName: `QA ${role} ${RUN} ${studentSeq}`,
    email: `qa${RUN}${studentSeq}@guc.edu.eg`,
    passwordHash: 'test-only-hash',
    role,
    advising: { isMember },
  });
  created.users.push(doc._id);
  return doc;
}

async function attempt(student, course, result, over = {}) {
  const doc = await CourseAttempt.create({
    student: student._id,
    course: course._id,
    courseCode: course.code,
    courseName: course.name,
    creditHours: course.creditHours,
    academicYear: over.academicYear || '2024/2025',
    season: over.season || 'winter',
    attemptType: over.attemptType || E.ATTEMPT_TYPES.REGULAR,
    result,
    grade: result === 'passed' ? { numeric: 2.0, letter: 'B' } : { numeric: 5.0, letter: result === 'unattended' ? 'U' : 'F' },
  });
  created.attempts.push(doc._id);
  return doc;
}

/** Passes every real curriculum course from semesters 1-6 and every English course (bachelor-eligible). */
async function passCurriculum(student) {
  const curriculum = await curriculumFor('CS');
  const needed = curriculum.filter((c) => c.discipline === 'english'
    || ((c.placements.find((p) => p.major === 'CS') || c.placements.find((p) => p.major === 'ALL'))?.semester ?? 99) <= 6);
  const docs = await CourseAttempt.insertMany(needed.map((c) => ({
    student: student._id, course: c._id, courseCode: c.code, creditHours: c.creditHours,
    academicYear: '2023/2024', season: 'winter', result: 'passed', grade: { numeric: 2.0, letter: 'B' },
  })));
  created.attempts.push(...docs.map((d) => d._id));
}

const item = (course, term, over = {}) => ({
  course: course._id, courseCode: course.code, creditHours: course.creditHours,
  offering: over.offering, source: over.source || E.SCHEDULE_ITEM_SOURCES.ELIGIBLE, isMandatory: Boolean(over.isMandatory),
});

async function makeSchedule(student, term, state, items = []) {
  return Schedule.create({
    student: student._id, studentId: student.studentId, term: term._id, kind: E.SCHEDULE_KINDS.ADVISING, state, items,
  });
}

const as = (user) => tokenFor(user);
const get = (user, path) => api(path, { token: user && as(user) });
const post = (user, path, json) => api(path, { token: user && as(user), method: 'POST', json });
const mandatoryPath = (s) => `/students/${s._id}/advising-schedule/mandatory-courses`;
const projectPath = (s) => `/students/${s._id}/advising-schedule/bachelor-project`;
const del = (user, path) => api(path, { token: user && as(user), method: 'DELETE' });
const REMOVALS = '/mandatory-course-removal-requests';

/* ------------------------------------------------------------------ */
before(async () => {
  await connectDb();
  const dbName = mongoose.connection.name;
  if (!dbName.startsWith('usms_')) {
    await disconnectDb();
    throw new Error(`Refusing to write test fixtures to "${dbName}": use your own usms_<name> database.`);
  }
  await startTestServer(app);
  await Schedule.syncIndexes(); // make sure one_open_advising_draft_per_term exists

  const year = 2100 + Math.floor(Math.random() * 800);
  T = await makeTerm('winter', year);
  closedTerm = await makeTerm('spring', year, { advisingDeadline: new Date(now - DAY) });
  summerTerm = await makeTerm('summer', year);

  advisor = await makeStaff(E.ROLES.ADVISOR, true);
  outsider = await makeStaff(E.ROLES.ADVISOR, false);
  coordinator = await makeStaff(E.ROLES.COORDINATOR);
  admin = await makeStaff(E.ROLES.ADMINISTRATOR);
  tok = { advisor, outsider, coordinator, admin };

  await makeCourse('A', 'CSEN', { creditHours: 4 });   // failed -> mandatory, offered
  await makeCourse('B', 'CSEN', { creditHours: 6 });   // unattended -> mandatory, offered
  await makeCourse('Cpass', 'CSEN');                   // failed then passed -> not mandatory
  await makeCourse('D', 'CSEN');                       // failed, NOT offered this term
  await makeCourse('M', 'MATH', { creditHours: 4 });   // math, mandatory, offered (restricted pair)
  await makeCourse('BIG', 'CSEN', { creditHours: 12 }); // large mandatory for over-allowance tests
  await makeCourse('BIG2', 'CSEN', { creditHours: 12 });
  await makeCourse('E1', 'CSEN'); await makeCourse('E2', 'CSEN'); await makeCourse('E3', 'CSEN'); // optional core
  await makeCourse('H1', 'DE', { courseType: 'huma', contact: { lecture: 0, tutorial: 4, lab: 0 } });
  await makeCourse('PROJ', 'CSEN', { creditHours: 12, semester: 8, isBachelorProject: true, contact: { lecture: 0, tutorial: 0, lab: 0 } });
  for (const key of ['A', 'B', 'Cpass', 'M', 'BIG', 'BIG2', 'E1', 'E2', 'E3', 'H1', 'PROJ']) await publish(T, C[key]);
  for (const key of ['A', 'B', 'PROJ']) { await publish(closedTerm, C[key]); await publish(summerTerm, C[key]); }
});

after(async () => {
  if (mongoose.connection.readyState === 1 && mongoose.connection.name.startsWith('usms_')) {
    const users = created.users;
    const requests = await MandatoryCourseRemovalRequest.find({ student: { $in: users } }).select('_id').lean();
    await Notification.deleteMany({ 'entity.id': { $in: requests.map((r) => r._id) } });
    await MandatoryCourseRemovalRequest.deleteMany({ student: { $in: users } });
    await ScheduleActivity.deleteMany({ student: { $in: users } }).setOptions({ allowMutation: true });
    await Schedule.deleteMany({ student: { $in: users } });
    await CourseAttempt.deleteMany({ _id: { $in: created.attempts } });
    await CourseOffering.deleteMany({ _id: { $in: created.offerings } });
    await Course.deleteMany({ _id: { $in: created.courses } });
    await Staff.deleteMany({ _id: { $in: users } });
    await Student.deleteMany({ _id: { $in: users } });
    await AcademicTerm.deleteMany({ _id: { $in: created.terms } });
  }
  await stopTestServer();
  await disconnectDb();
});

/** A typical advising student: A failed, B unattended, Cpass recovered, D failed (not offered). */
async function mandatoryStudent(over = {}) {
  const s = await makeStudent(over);
  await attempt(s, C.A, 'failed');
  await attempt(s, C.B, 'unattended');
  await attempt(s, C.Cpass, 'failed');
  await attempt(s, C.Cpass, 'passed', { attemptType: E.ATTEMPT_TYPES.FIRST_MAKEUP });
  await attempt(s, C.D, 'failed');
  return s;
}

/* ================================================================== */
/* Req 59                                                              */
/* ================================================================== */
test('R59 access: anonymous 401, wrong role 403, bad id 400, unknown 404, normal student 409/403', async () => {
  const s = await mandatoryStudent();
  const normal = await makeStudent({ studentType: E.STUDENT_TYPES.NORMAL, advisingReasons: [] });
  const path = (x) => `/students/${x}/advising-profile?termId=${T._id}`;
  assert.equal((await get(null, path(s._id))).status, 401);
  assert.equal((await get(s, path(s._id))).status, 403, 'students cannot use the staff endpoint');
  assert.equal((await get(coordinator, path('nope'))).status, 400);
  assert.equal((await get(coordinator, path(new mongoose.Types.ObjectId()))).status, 404);
  assert.equal((await get(coordinator, path(normal._id))).status, 409, 'normal students have no advising profile');
  assert.equal((await get(advisor, path(normal._id))).status, 403, 'advisors cannot open normal students');
  assert.equal((await get(coordinator, `/students/${s._id}/advising-profile?termId=bad`)).status, 400);
  assert.equal((await get(coordinator, `/students/${s._id}/advising-profile?termId=${new mongoose.Types.ObjectId()}`)).status, 404);
});

test('R59 profile: probation allowance rounded up, calculated reasons, status, eligibility (Admin can view)', async () => {
  const s = await makeStudent({ currentSemester: 5, gpa: 4.0, academicStanding: 'good', advisingReasons: ['transfer'] });
  await attempt(s, C.A, 'unattended');
  const { status, body } = await get(admin, `/students/${s._id}/advising-profile?termId=${T._id}`);
  assert.equal(status, 200, body?.message);
  assert.equal(body.creditAllowance.standardHours, 30);
  assert.equal(body.creditAllowance.allowance, 23, '30 - 25% = 22.5 -> 23');
  assert.equal(body.creditAllowance.isProbation, true, 'GPA 4.0 >= 3.70 even though the cached standing says good');
  assert.equal(body.creditAllowance.canReceiveExtraHours, false);
  assert.equal(body.student.academicStanding, 'probation');
  const codes = body.advisingReasons.map((r) => `${r.code}:${r.source}`);
  assert.deepEqual(codes, ['probation:calculated', 'unattended_courses:calculated', 'transfer:recorded']);
  assert.equal(body.scheduleStatus.status, 'not_started');
  assert.equal(body.scheduleStatus.label, 'Not Started');
  assert.equal(body.scheduleStatus.schedule, null);
  assert.equal(body.bachelorProject.eligible, false);
  assert.ok(body.bachelorProject.reasons.length > 0);
  assert.equal(body.mandatoryCourses.count, 1);
  assert.equal(body.term.advisingOpen, true);
});

test('R59 profile: good standing gets the full band; bachelor eligibility true after semesters 1-6 + English', async () => {
  const s = await makeStudent({ currentSemester: 8, gpa: 2.0 });
  await passCurriculum(s);
  const { status, body } = await get(advisor, `/students/${s._id}/advising-profile?termId=${T._id}`);
  assert.equal(status, 200, body?.message);
  assert.equal(body.creditAllowance.allowance, 24);
  assert.equal(body.creditAllowance.canReceiveExtraHours, true);
  assert.equal(body.bachelorProject.eligible, true, JSON.stringify(body.bachelorProject.reasons));
  assert.equal(body.bachelorProject.englishComplete, true);
  assert.deepEqual(body.bachelorProject.companionLimits, { maxCore: 2, maxHumanities: 2, maxTotal: 4 });
});

test('R59 workflow status follows actions: pending removal -> Pending Approval (pure derivation)', () => {
  const student = { _id: 's', studentType: E.STUDENT_TYPES.ADVISING };
  const w = (data) => deriveWorkflow(student, 't', data);
  assert.equal(w({ pendingRemoval: true }).status, 'pending_approval');
  assert.equal(w({ pendingRemoval: true }).blockingStep, 'mandatory_removal_decision');
  assert.deepEqual(w({ schedule: { state: 'draft' }, pendingRemoval: true }).pendingRequestTypes, ['mandatory_removal']);
  assert.equal(w({ schedule: { state: 'draft' }, pendingRemoval: true, pendingSlotChange: true }).status, 'change_request_pending');
  assert.equal(w({ schedule: { state: 'processed' }, pendingRemoval: true }).status, 'processed');
  assert.equal(w({ schedule: { state: 'draft' } }).status, 'draft');
});

/* ================================================================== */
/* Reqs 71–72                                                          */
/* ================================================================== */
test('R71–72 add only eligible courses after mandatory courses and remove only eligible optional items', async () => {
  const s = await mandatoryStudent({ currentSemester: 5 });
  const optional = await makeCourse('R71', 'CSEN', { semester: 5 });
  const offering = await CourseOffering.create({
    term: T._id,
    course: optional._id,
    courseCode: optional.code,
    status: E.PUBLICATION_STATUS.PUBLISHED,
    eligibleGroups: [{ major: E.MAJORS.CS, semester: 5 }],
  });
  created.offerings.push(offering._id);
  const schedule = await makeSchedule(s, T, E.SCHEDULE_STATES.DRAFT);
  const addPath = `/students/${s._id}/advising-schedule/courses`;

  const beforeMandatory = await post(advisor, addPath, {
    scheduleId: String(schedule._id), courseId: String(optional._id),
  });
  assert.equal(beforeMandatory.status, 409);
  assert.match(beforeMandatory.body.message, /mandatory courses first/);

  const mandatory = await post(advisor, mandatoryPath(s), {
    termId: String(T._id), courseIds: [String(C.A._id), String(C.B._id)],
  });
  assert.equal(mandatory.status, 200, mandatory.body?.message);

  const eligiblePath = `/schedule/${s._id}/${schedule._id}/eligible-courses`;
  const listed = await get(advisor, eligiblePath);
  assert.equal(listed.status, 200, listed.body?.message);
  assert.ok(listed.body.courses.some((course) => course.id === String(optional._id)));

  const added = await post(advisor, addPath, {
    scheduleId: String(schedule._id), courseId: String(optional._id),
  });
  assert.equal(added.status, 200, added.body?.message);
  const addedItem = added.body.schedule.items.find((item) => item.courseCode === optional.code);
  assert.ok(addedItem);
  assert.equal(addedItem.source, E.SCHEDULE_ITEM_SOURCES.ELIGIBLE);
  assert.equal(addedItem.isMandatory, false);
  const afterAdd = await get(advisor, eligiblePath);
  assert.equal(afterAdd.body.courses.some((course) => course.id === String(optional._id)), false);

  const removed = await api(
    `/students/${s._id}/advising-schedule/${schedule._id}/courses/${addedItem.id}`,
    { token: as(advisor), method: 'DELETE' },
  );
  assert.equal(removed.status, 200, removed.body?.message);
  const afterRemove = await Schedule.findById(schedule._id).lean();
  assert.equal(afterRemove.items.some((item) => item.courseCode === optional.code), false);
  const mandatoryItem = afterRemove.items.find((item) => item.isMandatory);
  const protectedRemoval = await api(
    `/students/${s._id}/advising-schedule/${schedule._id}/courses/${mandatoryItem._id}`,
    { token: as(advisor), method: 'DELETE' },
  );
  assert.equal(protectedRemoval.status, 409);
});

test('R71 checks approved-hour and bachelor-project companion limits on eligible additions', async () => {
  const s = await mandatoryStudent({ currentSemester: 8 });
  const optional = await makeCourse('R71-hours', 'CSEN', { semester: 8 });
  const optionalOffering = await CourseOffering.create({
    term: T._id,
    course: optional._id,
    courseCode: optional.code,
    status: E.PUBLICATION_STATUS.PUBLISHED,
    eligibleGroups: [{ major: E.MAJORS.CS, semester: 8 }],
  });
  created.offerings.push(optionalOffering._id);
  await attempt(s, C.BIG, 'failed');
  const mandatory = await post(advisor, mandatoryPath(s), {
    termId: String(T._id), courseIds: [String(C.A._id), String(C.B._id), String(C.BIG._id)],
  });
  assert.equal(mandatory.status, 201, mandatory.body?.message);

  const addPath = `/students/${s._id}/advising-schedule/courses`;
  const denied = await post(advisor, addPath, {
    scheduleId: mandatory.body.schedule.id, courseId: String(optional._id),
  });
  assert.equal(denied.status, 409);
  assert.match(denied.body.message, /approved extra hours first/);

  await Schedule.updateOne(
    { _id: mandatory.body.schedule.id },
    { $set: { 'credit.approvedExtraHours': 4 } },
  );
  const allowed = await post(advisor, addPath, {
    scheduleId: mandatory.body.schedule.id, courseId: String(optional._id),
  });
  assert.equal(allowed.status, 200, allowed.body?.message);

  const bachelor = await bachelorStudent();
  const thirdCore = await makeCourse('R71-project-limit', 'CSEN', { semester: 8 });
  const thirdCoreOffering = await CourseOffering.create({
    term: T._id,
    course: thirdCore._id,
    courseCode: thirdCore.code,
    status: E.PUBLICATION_STATUS.PUBLISHED,
    eligibleGroups: [{ major: E.MAJORS.CS, semester: 8 }],
  });
  created.offerings.push(thirdCoreOffering._id);
  const projectOffering = await CourseOffering.findOne({ term: T._id, course: C.PROJ._id });
  const firstCoreOffering = await CourseOffering.findOne({ term: T._id, course: C.E1._id });
  const secondCoreOffering = await CourseOffering.findOne({ term: T._id, course: C.E2._id });
  const draft = await Schedule.create({
    student: bachelor._id,
    studentId: bachelor.studentId,
    term: T._id,
    kind: E.SCHEDULE_KINDS.ADVISING,
    state: E.SCHEDULE_STATES.DRAFT,
    credit: { standardAllowance: 24, approvedExtraHours: 12 },
    items: [
      item(C.PROJ, T, { offering: projectOffering._id, source: E.SCHEDULE_ITEM_SOURCES.BACHELOR_PROJECT }),
      item(C.E1, T, { offering: firstCoreOffering._id }),
      item(C.E2, T, { offering: secondCoreOffering._id }),
    ],
  });
  const companionDenied = await post(advisor, `/students/${bachelor._id}/advising-schedule/courses`, {
    scheduleId: String(draft._id), courseId: String(thirdCore._id),
  });
  assert.equal(companionDenied.status, 409);
  assert.match(companionDenied.body.message, /At most 2 core courses/);
});

/* ================================================================== */
/* Req 63                                                              */
/* ================================================================== */
test('R63 GET lists mandatory candidates with offered / selectable flags', async () => {
  const s = await mandatoryStudent();
  const { status, body } = await get(advisor, `${mandatoryPath(s)}?termId=${T._id}`);
  assert.equal(status, 200, body?.message);
  const byCode = Object.fromEntries(body.courses.map((c) => [c.code, c]));
  assert.deepEqual(Object.keys(byCode).sort(), [C.A.code, C.B.code, C.D.code].sort(), 'recovered course is not mandatory');
  assert.equal(byCode[C.A.code].selectable, true);
  assert.equal(byCode[C.B.code].result, 'unattended');
  assert.equal(byCode[C.D.code].offeredThisTerm, false);
  assert.equal(byCode[C.D.code].selectable, false);
  assert.deepEqual(body.mustSelectBeforeOtherCourses.sort(), [C.A.code, C.B.code].sort());
  assert.equal(body.schedule, null);
  assert.equal((await get(admin, `${mandatoryPath(s)}?termId=${T._id}`)).status, 403, 'Administrators are read-only on schedules');
});

test('R63 POST validation and permissions', async () => {
  const s = await mandatoryStudent();
  const p = mandatoryPath(s);
  const body = (courseIds) => ({ termId: String(T._id), courseIds });
  assert.equal((await post(outsider, p, body([String(C.A._id)]))).status, 403, 'advisor outside the advising system');
  assert.equal((await post(admin, p, body([String(C.A._id)]))).status, 403);
  assert.equal((await post(s, p, body([String(C.A._id)]))).status, 403);
  assert.equal((await post(advisor, p, body([]))).status, 400);
  assert.equal((await post(advisor, p, { termId: String(T._id) })).status, 400);
  assert.equal((await post(advisor, p, body(['xyz']))).status, 400);
  assert.equal((await post(advisor, p, body([String(C.A._id), String(C.A._id)]))).status, 400);
  assert.equal((await post(advisor, p, body([String(new mongoose.Types.ObjectId())]))).status, 404);
  const notMandatory = await post(advisor, p, body([String(C.Cpass._id)]));
  assert.equal(notMandatory.status, 409);
  assert.match(notMandatory.body.message, /not a mandatory course/);
  const notOffered = await post(advisor, p, body([String(C.D._id)]));
  assert.equal(notOffered.status, 409);
  assert.match(notOffered.body.message, /no published offering/);
  // All or nothing: a valid course with an invalid one adds nothing.
  assert.equal((await post(advisor, p, body([String(C.A._id), String(C.D._id)]))).status, 409);
  assert.equal(await Schedule.countDocuments({ student: s._id }), 0, 'no draft was opened by failed requests');
});

test('R63 POST opens the draft, adds mandatory items, refuses duplicates, keeps credit picture', async () => {
  const s = await mandatoryStudent();
  const p = mandatoryPath(s);
  const first = await post(advisor, p, { termId: String(T._id), courseIds: [String(C.A._id)] });
  assert.equal(first.status, 201, first.body?.message);
  assert.equal(first.body.created, true);
  assert.match(first.body.message, /Added/);
  assert.equal(first.body.schedule.state, 'draft');
  assert.equal(first.body.schedule.items[0].source, 'mandatory');
  assert.equal(first.body.schedule.items[0].isMandatory, true);
  assert.equal(first.body.schedule.items[0].isRepeated, true);
  assert.deepEqual(first.body.schedule.credit, {
    standardAllowance: 28, approvedExtraHours: 0, allowedHours: 28, selectedHours: 4, mandatoryHours: 4, remainingHours: 24,
    hasBachelorProject: false, extraHoursNeeded: 0, uncoveredHours: 0,
  });
  assert.equal(await ScheduleActivity.countDocuments({ student: s._id, action: 'created' }), 1, 'draft creation is logged');

  const dup = await post(coordinator, p, { termId: String(T._id), courseIds: [String(C.A._id)] });
  assert.equal(dup.status, 409);
  assert.match(dup.body.message, /already in the draft/);

  const second = await post(coordinator, p, { termId: String(T._id), courseIds: [String(C.B._id)] });
  assert.equal(second.status, 200, second.body?.message);
  assert.equal(second.body.created, false);
  assert.equal(second.body.schedule.credit.selectedHours, 10);
  const drafts = await Schedule.find({ student: s._id }).lean();
  assert.equal(drafts.length, 1, 'still one draft');
  assert.equal(drafts[0].credit.selectedHours, 10, 'derived selectedHours persisted');
  assert.equal(drafts[0].credit.standardAllowance, 28);

  const list = await get(advisor, `${p}?termId=${T._id}`);
  assert.deepEqual(list.body.mustSelectBeforeOtherCourses, []);
  assert.equal(list.body.courses.find((c) => c.code === C.A.code).inDraft, true);
});

test('R63 mandatory courses consume the allowance first (probation student, optional course in the way)', async () => {
  // Semester 5 on probation: 23 hours. BIG (12) + BIG2 (12) = 24 mandatory hours > 23.
  const s = await makeStudent({ currentSemester: 5, gpa: 4.2 });
  await attempt(s, C.BIG, 'failed'); await attempt(s, C.BIG2, 'failed');
  const over = await post(advisor, mandatoryPath(s), { termId: String(T._id), courseIds: [String(C.BIG._id), String(C.BIG2._id)] });
  assert.equal(over.status, 409);
  assert.match(over.body.message, /over the 23-hour allowance/);
  assert.match(over.body.message, /probation students cannot receive extra hours/, 'R59/R83: no extra hours on probation');

  // An optional course already in the draft must be removed before a mandatory course that no longer fits.
  const s2 = await makeStudent({ currentSemester: 5, gpa: 4.2 });
  await attempt(s2, C.BIG, 'failed');
  const offering = await CourseOffering.findOne({ term: T._id, course: C.E1._id });
  const offering2 = await CourseOffering.findOne({ term: T._id, course: C.E2._id });
  const offering3 = await CourseOffering.findOne({ term: T._id, course: C.E3._id });
  await makeSchedule(s2, T, 'draft', [
    item(C.E1, T, { offering: offering._id }), item(C.E2, T, { offering: offering2._id }), item(C.E3, T, { offering: offering3._id }),
  ]);
  const blocked = await post(advisor, mandatoryPath(s2), { termId: String(T._id), courseIds: [String(C.BIG._id)] });
  assert.equal(blocked.status, 409);
  assert.match(blocked.body.message, /remove non-mandatory courses/);
});

test('R63 blocked after the advising deadline, on review-ready / processed schedules and for inactive enrollment', async () => {
  const s = await mandatoryStudent();
  const late = await post(advisor, mandatoryPath(s), { termId: String(closedTerm._id), courseIds: [String(C.A._id)] });
  assert.equal(late.status, 403);
  assert.match(late.body.message, /advising deadline/);

  const ready = await mandatoryStudent();
  await makeSchedule(ready, T, 'ready_for_review');
  const r = await post(advisor, mandatoryPath(ready), { termId: String(T._id), courseIds: [String(C.A._id)] });
  assert.equal(r.status, 409);
  assert.match(r.body.message, /ready for student review/);

  const processed = await mandatoryStudent();
  await makeSchedule(processed, T, 'processed');
  const pr = await post(advisor, mandatoryPath(processed), { termId: String(T._id), courseIds: [String(C.A._id)] });
  assert.equal(pr.status, 409);
  assert.match(pr.body.message, /Reopen/);

  const inactive = await mandatoryStudent({ enrollmentStatus: 'inactive' });
  assert.equal((await post(advisor, mandatoryPath(inactive), { termId: String(T._id), courseIds: [String(C.A._id)] })).status, 409);

  const freshman = await mandatoryStudent({ currentSemester: 1 });
  const f = await post(advisor, mandatoryPath(freshman), { termId: String(T._id), courseIds: [String(C.A._id)] });
  assert.equal(f.status, 409, 'no allowance defined for semester 1');
  assert.match(f.body.message, /semester 1/);
});

test('R63 concurrency: two staff opening the draft at once never create two drafts or lose a course', async (t) => {
  const s = await mandatoryStudent();
  const [r1, r2] = await Promise.all([
    post(advisor, mandatoryPath(s), { termId: String(T._id), courseIds: [String(C.A._id)] }),
    post(coordinator, mandatoryPath(s), { termId: String(T._id), courseIds: [String(C.B._id)] }),
  ]);
  const statuses = [r1.status, r2.status].sort();
  t.diagnostic(`statuses ${statuses.join(',')} | ${[r1, r2].filter((r) => r.status === 409).map((r) => r.body.message).join(' | ')}`);
  assert.ok(statuses.every((x) => [200, 201, 409].includes(x)), JSON.stringify([r1.body, r2.body]));
  assert.ok(statuses.some((x) => x < 300), 'at least one succeeds');
  const drafts = await Schedule.find({ student: s._id }).lean();
  assert.equal(drafts.length, 1, 'exactly one draft');
  const codes = drafts[0].items.map((i) => i.courseCode).sort();
  const reported = [r1, r2].filter((r) => r.status < 300).flatMap((r) => r.body.schedule.items.map((i) => i.courseCode));
  reported.forEach((code) => assert.ok(codes.includes(code), `${code} reported as added must be saved`));
});

test('R63 concurrency: parallel edits of the same existing draft — optimistic locking, no lost update', async (t) => {
  const s = await mandatoryStudent();
  await attempt(s, C.M, 'failed');
  await post(advisor, mandatoryPath(s), { termId: String(T._id), courseIds: [String(C.A._id)] });
  const [r1, r2] = await Promise.all([
    post(advisor, mandatoryPath(s), { termId: String(T._id), courseIds: [String(C.B._id)] }),
    post(coordinator, mandatoryPath(s), { termId: String(T._id), courseIds: [String(C.M._id)] }),
  ]);
  const draft = await Schedule.findOne({ student: s._id }).lean();
  const codes = draft.items.map((i) => i.courseCode);
  t.diagnostic(`statuses ${r1.status},${r2.status} | items ${codes.length}`);
  [[r1, C.B], [r2, C.M]].forEach(([r, course]) => {
    if (r.status === 200) assert.ok(codes.includes(course.code), `${course.code} acknowledged but missing`);
    else assert.equal(r.status, 409, JSON.stringify(r.body));
  });
  assert.equal(draft.credit.selectedHours, draft.items.reduce((sum, i) => sum + i.creditHours, 0));
});

/* ================================================================== */
/* Req 60                                                              */
/* ================================================================== */
async function bachelorStudent(over = {}) {
  const s = await makeStudent({ currentSemester: 8, gpa: 2.0, ...over });
  await passCurriculum(s);
  return s;
}

test('R60 rejects ineligible students, bad seasons, and season / term mismatches', async () => {
  const notEligible = await mandatoryStudent({ currentSemester: 8 });
  const r = await post(advisor, projectPath(notEligible), { termId: String(T._id), season: 'winter' });
  assert.equal(r.status, 409);
  assert.match(r.body.message, /not eligible/);

  const s = await bachelorStudent();
  assert.equal((await post(advisor, projectPath(s), { termId: String(T._id) })).status, 400);
  assert.equal((await post(advisor, projectPath(s), { termId: String(T._id), season: 'summer' })).status, 400);
  // The other season registers the project for the next term of that season; none exists after this Summer.
  const summer = await post(advisor, projectPath(s), { termId: String(summerTerm._id), season: 'winter' });
  assert.equal(summer.status, 409);
  assert.match(summer.body.message, /No Winter term after Summer/);
  assert.equal((await post(advisor, projectPath(s), { termId: String(closedTerm._id), season: 'spring' })).status, 403);
  assert.equal((await post(outsider, projectPath(s), { termId: String(T._id), season: 'winter' })).status, 403);
  assert.equal((await post(admin, projectPath(s), { termId: String(T._id), season: 'winter' })).status, 403);
});

test('R60 mandatory courses first, then the project is added once with its season', async () => {
  const s = await bachelorStudent();
  await attempt(s, C.A, 'failed'); // one failed course (semester 9 fixture, not part of the 1-6 rule)
  const early = await post(coordinator, projectPath(s), { termId: String(T._id), season: 'winter' });
  assert.equal(early.status, 409);
  assert.match(early.body.message, /mandatory courses first/);

  assert.equal((await post(coordinator, mandatoryPath(s), { termId: String(T._id), courseIds: [String(C.A._id)] })).status, 201);
  const ok = await post(coordinator, projectPath(s), { termId: String(T._id), season: 'winter' });
  assert.equal(ok.status, 200, ok.body?.message);
  const project = ok.body.schedule.items.find((i) => i.source === 'bachelor_project');
  assert.equal(project.courseCode, C.PROJ.code);
  assert.equal(project.bachelorProjectSeason, 'winter');
  assert.equal(project.isMandatory, false);
  // Req 60: the project takes all 24 normal hours (whatever its catalogue hours), so A becomes extra hours.
  assert.equal(project.creditHours, 24);
  assert.equal(ok.body.schedule.credit.selectedHours, 28);
  assert.equal(ok.body.schedule.credit.extraHoursNeeded, 4);
  assert.equal(ok.body.schedule.credit.uncoveredHours, 4);
  assert.match(ok.body.message, /now extra hours/);

  const again = await post(advisor, projectPath(s), { termId: String(T._id), season: 'winter' });
  assert.equal(again.status, 409);
  assert.match(again.body.message, /already in this draft/);

  const profile = await get(advisor, `/students/${s._id}/advising-profile?termId=${T._id}`);
  assert.deepEqual(profile.body.bachelorProject.inSchedule, { courseCode: C.PROJ.code, season: 'winter' });
});

test('R60 the other season registers the project for that term; the registration can be cancelled', async () => {
  const s = await bachelorStudent();
  const reg = await post(advisor, projectPath(s), { termId: String(T._id), season: 'spring' });
  assert.equal(reg.status, 201, reg.body?.message);
  assert.equal(String(reg.body.registered.termId), String(closedTerm._id), 'Spring of the same academic year');
  assert.match(reg.body.message, /Registered the bachelor project for Spring/);

  const profile = await get(advisor, `/students/${s._id}/advising-profile?termId=${T._id}`);
  const { bachelorProject } = profile.body;
  assert.equal(bachelorProject.registration.termName, closedTerm.name);
  assert.equal(bachelorProject.registration.season, 'spring');
  assert.equal(bachelorProject.inSchedule, null, 'nothing is added to the Winter draft');
  assert.deepEqual(
    bachelorProject.seasons.map((x) => [x.season, String(x.termId), x.isCurrent]),
    [['winter', String(T._id), true], ['spring', String(closedTerm._id), false]],
  );
  assert.deepEqual(bachelorProject.companions, { core: [], humanities: [], problems: [] });

  assert.match((await post(advisor, projectPath(s), { termId: String(T._id), season: 'spring' })).body.message, /already registered/);
  const winterToo = await post(advisor, projectPath(s), { termId: String(T._id), season: 'winter' });
  assert.equal(winterToo.status, 409);
  assert.match(winterToo.body.message, /Cancel that registration first/);

  assert.equal((await del(admin, `${projectPath(s)}/registration`)).status, 403);
  const cancelled = await del(advisor, `${projectPath(s)}/registration`);
  assert.equal(cancelled.status, 200, cancelled.body?.message);
  assert.equal((await Student.findById(s._id).lean()).bachelorProjectRegistration, null);
  assert.equal((await del(advisor, `${projectPath(s)}/registration`)).status, 404);
});

test('R60 a registered project goes into the new draft of its term first; the other courses are extra hours', async () => {
  // A later Winter / Spring pair, both open for advising.
  const [first] = T.academicYear.split('/').map(Number);
  const W2 = await makeTerm('winter', first + 2);
  const S2 = await makeTerm('spring', first + 2);
  for (const key of ['A', 'PROJ']) await publish(S2, C[key]);

  const s = await bachelorStudent();
  await attempt(s, C.A, 'failed');
  assert.equal((await post(coordinator, projectPath(s), { termId: String(W2._id), season: 'spring' })).status, 201);

  // Opening the Spring draft (here by adding the mandatory course) puts the project in first.
  const added = await post(coordinator, mandatoryPath(s), { termId: String(S2._id), courseIds: [String(C.A._id)] });
  assert.equal(added.status, 201, added.body?.message);
  const project = added.body.schedule.items.find((i) => i.source === 'bachelor_project');
  assert.ok(project, 'the registered project is in the Spring draft');
  assert.equal(project.bachelorProjectSeason, 'spring');
  assert.equal(project.creditHours, 24, 'the project takes the whole allowance');
  assert.equal(added.body.schedule.credit.extraHoursNeeded, 4, 'A is extra hours');
  assert.equal((await Student.findById(s._id).lean()).bachelorProjectRegistration, null, 'registration used up');

  // The Req 62 creation hook does the same for a draft opened empty.
  const s2 = await bachelorStudent();
  assert.equal((await post(coordinator, projectPath(s2), { termId: String(W2._id), season: 'spring' })).status, 201);
  await makeSchedule(s2, S2, 'draft', []);
  const coordinatorDoc = await Staff.findById(coordinator._id);
  assert.equal(await applyBachelorRegistration(coordinatorDoc, s2._id, S2._id), true);
  const draft = await Schedule.findOne({ student: s2._id, term: S2._id }).lean();
  assert.equal(draft.items.filter((i) => i.source === 'bachelor_project').length, 1);
  assert.equal((await Student.findById(s2._id).lean()).bachelorProjectRegistration, null);
});

test('R60 companion limits: at most two core courses with the project', async () => {
  const s = await bachelorStudent();
  const off = async (c) => (await CourseOffering.findOne({ term: T._id, course: c._id }))._id;
  await makeSchedule(s, T, 'draft', [
    item(C.E1, T, { offering: await off(C.E1) }), item(C.E2, T, { offering: await off(C.E2) }),
    item(C.E3, T, { offering: await off(C.E3) }),
  ]);
  const r = await post(advisor, projectPath(s), { termId: String(T._id), season: 'winter' });
  assert.equal(r.status, 409);
  assert.match(r.body.message, /At most 2 core courses/);

  // Two core + one humanity is fine, but 8 + 4 + 12 > 24? (4 + 4 + 4 + 12 = 24, fits exactly.)
  const s2 = await bachelorStudent();
  await makeSchedule(s2, T, 'draft', [
    item(C.E1, T, { offering: await off(C.E1) }), item(C.E2, T, { offering: await off(C.E2) }),
    item(C.H1, T, { offering: await off(C.H1) }),
  ]);
  const ok = await post(advisor, projectPath(s2), { termId: String(T._id), season: 'winter' });
  assert.equal(ok.status, 200, ok.body?.message);
  assert.equal(ok.body.schedule.credit.extraHoursNeeded, 12, 'all three companions are extra hours');

  // Adding a mandatory third core course afterwards breaks the companion limit -> refused.
  await attempt(s2, C.M, 'failed');
  const third = await post(advisor, mandatoryPath(s2), { termId: String(T._id), courseIds: [String(C.M._id)] });
  assert.equal(third.status, 409);
});

test('R60 companion limits come from the settings collection', async () => {
  const key = 'bachelor.maxCompanionCore';
  const previous = await Setting.findOne({ key }).lean();
  await Setting.updateOne({ key }, { $set: { value: 1 } }, { upsert: true });
  try {
    const s = await bachelorStudent();
    const off = async (c) => (await CourseOffering.findOne({ term: T._id, course: c._id }))._id;
    await makeSchedule(s, T, 'draft', [item(C.E1, T, { offering: await off(C.E1) }), item(C.E2, T, { offering: await off(C.E2) })]);
    const r = await post(advisor, projectPath(s), { termId: String(T._id), season: 'winter' });
    assert.equal(r.status, 409, r.body?.message);
    assert.match(r.body.message, /At most 1 core course/);
    const profile = await get(advisor, `/students/${s._id}/advising-profile?termId=${T._id}`);
    assert.deepEqual(profile.body.bachelorProject.companionLimits, { maxCore: 1, maxHumanities: 2, maxTotal: 3 });
  } finally {
    if (previous) await Setting.updateOne({ key }, { $set: { value: previous.value } });
    else await Setting.deleteOne({ key });
  }
});

test('R60 the project takes every normal hour; later mandatory courses become extra hours; R79 blocks until approved', async () => {
  const s = await bachelorStudent();
  const empty = await post(advisor, projectPath(s), { termId: String(T._id), season: 'winter' });
  assert.equal(empty.status, 201, empty.body?.message);
  assert.doesNotMatch(empty.body.message, /extra hours/, 'nothing else in the draft yet');
  assert.deepEqual(
    { selected: empty.body.schedule.credit.selectedHours, remaining: empty.body.schedule.credit.remainingHours },
    { selected: 24, remaining: 0 },
    'the project uses the whole 24-hour allowance',
  );
  // A newly failed course is still mandatory: it goes in, but only as extra hours (no normal hours are left).
  await attempt(s, C.A, 'failed');
  const added = await post(advisor, mandatoryPath(s), { termId: String(T._id), courseIds: [String(C.A._id)] });
  assert.equal(added.status, 200, added.body?.message);
  assert.equal(added.body.schedule.credit.uncoveredHours, 4);
  // Req 79 (teammate) sees the uncovered extra hours as a credit-hours issue, so processing stays blocked.
  const validation = await validateAdvisingSchedule(await populateForValidation(Schedule.findById(empty.body.schedule.id)));
  assert.ok(validation.issues.some((i) => i.code === 'credit_hours_exceeded'), JSON.stringify(validation.issues));
  // Once 4 extra hours are approved (R83-R92 write approvedExtraHours), nothing is uncovered.
  await Schedule.updateOne({ _id: empty.body.schedule.id }, { $set: { 'credit.approvedExtraHours': 4 } });
  const covered = await get(advisor, `${mandatoryPath(s)}?termId=${T._id}`);
  assert.equal(covered.body.credit.uncoveredHours, 0);
});

test('R60 + R59 (TA): a probation student is not eligible for the bachelor project', async () => {
  const off = async (c) => (await CourseOffering.findOne({ term: T._id, course: c._id }))._id;
  const add = (who, s) => post(who, projectPath(s), { termId: String(T._id), season: 'winter' });

  // Complete record and an empty draft: still refused, the reason names probation, and nothing is written.
  const p = await bachelorStudent({ gpa: 3.8 });
  for (const who of [advisor, coordinator]) {
    const refused = await add(who, p);
    assert.equal(refused.status, 409, refused.body?.message);
    assert.match(refused.body.message, /is not eligible for the bachelor project/);
    assert.match(refused.body.message, /Probation students are not eligible for the bachelor project/);
  }
  assert.equal(await Schedule.countDocuments({ student: p._id }), 0, 'a refused request opens no draft');

  // R59 profile shows the same verdict and why.
  const profile = await get(advisor, `/students/${p._id}/advising-profile?termId=${T._id}`);
  assert.equal(profile.status, 200, profile.body?.message);
  assert.equal(profile.body.creditAllowance.isProbation, true);
  assert.equal(profile.body.creditAllowance.allowance, 18, 'semester 8 on probation: 24 * 0.75');
  assert.equal(profile.body.creditAllowance.canReceiveExtraHours, false);
  assert.equal(profile.body.bachelorProject.eligible, false);
  assert.equal(profile.body.bachelorProject.onProbation, true);
  assert.deepEqual(profile.body.bachelorProject.reasons, ['Probation students are not eligible for the bachelor project']);
  assert.equal(profile.body.bachelorProject.inSchedule, null);

  // With three core courses in the draft, probation (not the 2-core limit) is the reason, and the draft is untouched.
  const p3 = await bachelorStudent({ gpa: 3.8 });
  const draft = await makeSchedule(p3, T, 'draft', await Promise.all(['E1', 'E2', 'E3'].map(async (k) => item(C[k], T, { offering: await off(C[k]) }))));
  const threeCore = await add(advisor, p3);
  assert.equal(threeCore.status, 409);
  assert.match(threeCore.body.message, /Probation students are not eligible/);
  assert.doesNotMatch(threeCore.body.message, /At most/);
  const after = await Schedule.findById(draft._id).lean();
  assert.equal(after.items.length, 3);
  assert.equal(after.items.some((i) => i.source === 'bachelor_project'), false);

  // Boundary: GPA 3.70 is probation, 3.69 is not.
  const atThreshold = await add(advisor, await bachelorStudent({ gpa: 3.7 }));
  assert.equal(atThreshold.status, 409);
  assert.match(atThreshold.body.message, /Probation/);
  const below = await add(advisor, await bachelorStudent({ gpa: 3.69 }));
  assert.equal(below.status, 201, below.body?.message);
  assert.equal(below.body.schedule.items[0].creditHours, 24, 'good standing: the project takes the full 24 hours');

  // The GPA decides, not the cached academicStanding (Req 59).
  const cachedGood = await add(advisor, await bachelorStudent({ gpa: 3.9, academicStanding: 'good' }));
  assert.equal(cachedGood.status, 409);
  assert.match(cachedGood.body.message, /Probation/);
  const cachedProbation = await add(advisor, await bachelorStudent({ gpa: 2.0, academicStanding: 'probation' }));
  assert.equal(cachedProbation.status, 201, cachedProbation.body?.message);
});

test('R60 + R59: a student who goes on probation after the project was added can take nothing with it', async () => {
  const s = await bachelorStudent();
  const ok = await post(advisor, projectPath(s), { termId: String(T._id), season: 'winter' });
  assert.equal(ok.status, 201, ok.body?.message);
  assert.equal(ok.body.schedule.items[0].creditHours, 24);

  // The GPA is updated later (probation). The project stays; companions would be extra hours, which probation forbids.
  await Student.updateOne({ _id: s._id }, { $set: { gpa: 3.8 } });
  await attempt(s, C.A, 'failed');
  const mandatory = await post(advisor, mandatoryPath(s), { termId: String(T._id), courseIds: [String(C.A._id)] });
  assert.equal(mandatory.status, 409);
  assert.match(mandatory.body.message, /Probation students cannot receive extra hours/);
  assert.match(mandatory.body.message, /Request the removal \(deferral\)/);

  const profile = await get(advisor, `/students/${s._id}/advising-profile?termId=${T._id}`);
  assert.equal(profile.body.bachelorProject.eligible, false);
  assert.equal(profile.body.bachelorProject.onProbation, true);
  assert.deepEqual(profile.body.bachelorProject.inSchedule, { courseCode: C.PROJ.code, season: 'winter' });
});

/* ================================================================== */
/* Req 64                                                              */
/* ================================================================== */
const removal = (s, course, over = {}) => ({
  studentId: String(s._id), courseId: String(course._id), reason: 'first_makeup_eligible',
  details: 'Student is entitled to the first makeup exam.', termId: String(T._id), ...over,
});

test('R64 permissions and body validation', async () => {
  const s = await mandatoryStudent();
  assert.equal((await post(null, REMOVALS, removal(s, C.A))).status, 401);
  assert.equal((await post(coordinator, REMOVALS, removal(s, C.A))).status, 403, 'Advisor-only');
  assert.equal((await post(admin, REMOVALS, removal(s, C.A))).status, 403);
  assert.equal((await post(s, REMOVALS, removal(s, C.A))).status, 403);
  assert.equal((await post(outsider, REMOVALS, removal(s, C.A))).status, 403, 'advisor outside the advising system');
  assert.equal((await post(advisor, REMOVALS, removal(s, C.A, { studentId: 'x' }))).status, 400);
  assert.equal((await post(advisor, REMOVALS, removal(s, C.A, { courseId: 'x' }))).status, 400);
  assert.equal((await post(advisor, REMOVALS, removal(s, C.A, { reason: 'bored' }))).status, 400);
  assert.equal((await post(advisor, REMOVALS, removal(s, C.A, { details: '   ' }))).status, 400);
  assert.equal((await post(advisor, REMOVALS, removal(s, C.A, { details: 'x'.repeat(2001) }))).status, 400);
  assert.equal((await post(advisor, REMOVALS, removal(s, C.A, { reason: 'deferral_restricted_pair' }))).status, 400);
  assert.equal((await post(advisor, REMOVALS, removal(s, { _id: new mongoose.Types.ObjectId() }))).status, 404);
  assert.equal((await post(advisor, REMOVALS, removal({ _id: new mongoose.Types.ObjectId() }, C.A))).status, 404);
  const notMandatory = await post(advisor, REMOVALS, removal(s, C.Cpass));
  assert.equal(notMandatory.status, 409);
  assert.match(notMandatory.body.message, /not a mandatory course/);
  assert.equal(await MandatoryCourseRemovalRequest.countDocuments({ student: s._id }), 0);
});

test('R64 creates a pending request, notifies coordinators, blocks duplicates, shows Pending Approval', async () => {
  const s = await mandatoryStudent();
  await post(advisor, mandatoryPath(s), { termId: String(T._id), courseIds: [String(C.A._id)] }); // open draft
  const r = await post(advisor, REMOVALS, removal(s, C.A));
  assert.equal(r.status, 201, r.body?.message);
  const req = r.body.request;
  assert.equal(req.status, 'pending');
  assert.equal(req.course.code, C.A.code);
  assert.equal(req.student.studentId, s.studentId);
  assert.equal(req.requestedBy.email, advisor.email);
  assert.equal(req.reason, 'first_makeup_eligible');
  assert.deepEqual(req.mandatoryBecause, { result: 'failed', attemptType: 'regular', academicYear: '2024/2025', season: 'winter' });
  assert.match(r.body.message, /sent to the Coordinator/);

  const stored = await MandatoryCourseRemovalRequest.findById(req.id).lean();
  assert.equal(stored.history.length, 1);
  assert.equal(stored.history[0].to, 'pending');
  const note = await Notification.findOne({ recipient: coordinator._id, 'entity.id': stored._id }).lean();
  assert.ok(note, 'coordinator notified');
  assert.equal(note.type, 'mandatory_removal_requested');

  const dup = await post(advisor, REMOVALS, removal(s, C.A, { reason: 'other', details: 'again' }));
  assert.equal(dup.status, 409);
  assert.match(dup.body.message, /already waiting/);

  const list = await get(advisor, `${mandatoryPath(s)}?termId=${T._id}`);
  assert.equal(list.body.courses.find((c) => c.code === C.A.code).pendingRemoval.reason, 'first_makeup_eligible');
  const profile = await get(coordinator, `/students/${s._id}/advising-profile?termId=${T._id}`);
  assert.equal(profile.body.scheduleStatus.status, 'pending_approval');
  assert.equal(profile.body.scheduleStatus.blockingStep, 'mandatory_removal_decision');
  assert.deepEqual(profile.body.scheduleStatus.pendingRequestTypes, ['mandatory_removal']);
});

test('R64 checks each reason against the record', async () => {
  const s = await mandatoryStudent({ completedCreditHours: 120 });
  // B is unattended in a regular attempt: no first makeup taken -> second makeup reason is wrong.
  const second = await post(advisor, REMOVALS, removal(s, C.B, { reason: 'second_makeup_eligible' }));
  assert.equal(second.status, 400);
  assert.match(second.body.message, /first makeup/);
  const deferral = await post(advisor, REMOVALS, removal(s, C.B, { reason: 'deferral_over_157_hours' }));
  assert.equal(deferral.status, 400);
  assert.match(deferral.body.message, /157/);

  const senior = await mandatoryStudent({ completedCreditHours: 160 });
  assert.equal((await post(advisor, REMOVALS, removal(senior, C.B, { reason: 'deferral_over_157_hours' }))).status, 201);

  // Second makeup: failed regular + failed first makeup, only one failed course that season.
  const sm = await makeStudent();
  await attempt(sm, C.A, 'failed', { academicYear: '2025/2026', season: 'spring' });
  await attempt(sm, C.A, 'failed', { academicYear: '2025/2026', season: 'spring', attemptType: 'first_makeup' });
  assert.equal((await post(advisor, REMOVALS, removal(sm, C.A, { reason: 'second_makeup_eligible' }))).status, 201);
  // First makeup reason is now wrong for that course (makeup already taken): checked on a fresh student.
  const fm = await makeStudent();
  await attempt(fm, C.A, 'failed');
  await attempt(fm, C.A, 'failed', { attemptType: 'first_makeup' });
  assert.equal((await post(advisor, REMOVALS, removal(fm, C.A))).status, 400);
});

test('R64 restricted CS / Math pair in the same term', async () => {
  const s = await mandatoryStudent();
  await attempt(s, C.M, 'failed');
  const ok = await post(advisor, REMOVALS, removal(s, C.A, {
    reason: 'deferral_restricted_pair', pairedCourseId: String(C.M._id), details: 'Cannot take both in one term.',
  }));
  assert.equal(ok.status, 201, ok.body?.message);
  assert.equal(ok.body.request.pairedCourse.code, C.M.code);
  // D is not offered this term and not in the draft -> it cannot be the clashing pair.
  const bad = await post(advisor, REMOVALS, removal(s, C.B, {
    reason: 'deferral_restricted_pair', pairedCourseId: String(C.D._id),
  }));
  assert.equal(bad.status, 400);
  assert.match(bad.body.message, /not in the student's schedule/);
});

test('R64 blocked after the deadline and on processed schedules', async () => {
  const s = await mandatoryStudent();
  const late = await post(advisor, REMOVALS, removal(s, C.A, { termId: String(closedTerm._id) }));
  assert.equal(late.status, 403);
  const p = await mandatoryStudent();
  await makeSchedule(p, T, 'processed');
  const processed = await post(advisor, REMOVALS, removal(p, C.A));
  assert.equal(processed.status, 409);
  assert.match(processed.body.message, /processed/);
});

test('R64 concurrency: two simultaneous identical requests -> exactly one is stored', async (t) => {
  const s = await mandatoryStudent();
  const results = await Promise.all([post(advisor, REMOVALS, removal(s, C.B)), post(advisor, REMOVALS, removal(s, C.B))]);
  t.diagnostic(`statuses ${results.map((r) => r.status).join(',')} | ${results.map((r) => r.body.message).join(' | ')}`);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409], JSON.stringify(results.map((r) => r.body)));
  assert.equal(await MandatoryCourseRemovalRequest.countDocuments({ student: s._id, course: C.B._id }), 1);
});

test('R64 x R81 race: a removal request and processing at the same moment never both succeed', async (t) => {
  // The schedule is complete and valid (the project needs no slots); the student's mandatory course D is
  // not offered this term, so only the pending removal could block processing.
  const projectOffering = await CourseOffering.findOne({ term: T._id, course: C.PROJ._id });
  for (let round = 0; round < 4; round += 1) {
    const s = await makeStudent();
    await attempt(s, C.D, 'failed');
    const sched = await Schedule.create({
      student: s._id, studentId: s.studentId, term: T._id, kind: E.SCHEDULE_KINDS.ADVISING,
      state: E.SCHEDULE_STATES.READY_FOR_REVIEW, credit: { standardAllowance: 28 },
      items: [item(C.PROJ, T, { offering: projectOffering._id, source: E.SCHEDULE_ITEM_SOURCES.BACHELOR_PROJECT })],
    });
    const [req, proc] = await Promise.all([
      post(advisor, REMOVALS, removal(s, C.D, { reason: 'other', details: 'race test' })),
      api(`/schedule/${sched._id}/process`, { token: as(coordinator), method: 'PATCH', json: {} }),
    ]);
    t.diagnostic(`round ${round}: removal ${req.status} (${req.body?.message}) | process ${proc.status} (${proc.body?.message})`);
    const pending = await MandatoryCourseRemovalRequest.countDocuments({ student: s._id, 'decision.status': 'pending' });
    const { state } = await Schedule.findById(sched._id).lean();
    assert.ok(!(pending && state === E.SCHEDULE_STATES.PROCESSED), 'a pending removal next to a processed schedule');
    assert.ok([req.status, proc.status].every((code) => code < 500), 'no server errors');
    assert.ok(req.status === 201 || proc.status === 200, 'one of them succeeds');
  }
});

test('R64/R69 an approved removal takes the course off the mandatory list for that term only', async () => {
  const s = await mandatoryStudent();
  await MandatoryCourseRemovalRequest.create({
    term: T._id, student: s._id, course: C.A._id, courseCode: C.A.code, reason: 'other', details: 'approved in test',
    decision: { status: E.DECISION_STATUS.APPROVED, decidedAt: new Date() },
  });
  const list = await get(advisor, `${mandatoryPath(s)}?termId=${T._id}`);
  assert.equal(list.body.courses.some((c) => c.code === C.A.code), false);
  const again = await post(advisor, REMOVALS, removal(s, C.A));
  assert.equal(again.status, 409);
  assert.match(again.body.message, /already removed/);
  assert.equal((await post(advisor, mandatoryPath(s), { termId: String(T._id), courseIds: [String(C.A._id)] })).status, 409);
  // Another term still sees it as mandatory.
  const other = await get(advisor, `${mandatoryPath(s)}?termId=${summerTerm._id}`);
  assert.equal(other.body.courses.some((c) => c.code === C.A.code), true);
});

/* ================================================================== */
/* TA answers (2026-11-20)                                             */
/* ================================================================== */
test('TA: an approved Winter removal does not carry over; the course is mandatory again the next Winter', async () => {
  // TA example: Database 1 removed in Winter 2026 is mandatory again in Winter 2027 (its next offering).
  const year = Number(T.academicYear.slice(0, 4));
  const nextWinter = await makeTerm('winter', year + 1);
  await publish(nextWinter, C.A);
  const s = await mandatoryStudent();
  const first = await post(advisor, REMOVALS, removal(s, C.A));
  assert.equal(first.status, 201, first.body?.message);
  const decided = await api(`${REMOVALS}/${first.body.request.id}/decision`, {
    token: as(coordinator), method: 'PATCH', json: { decision: 'approved', note: 'Deferred this winter.' },
  });
  assert.equal(decided.status, 200, decided.body?.message);
  assert.equal((await get(advisor, `${mandatoryPath(s)}?termId=${T._id}`)).body.courses.some((c) => c.code === C.A.code), false);

  const next = await get(advisor, `${mandatoryPath(s)}?termId=${nextWinter._id}`);
  const course = next.body.courses.find((c) => c.code === C.A.code);
  assert.ok(course, 'mandatory again in the next winter');
  assert.equal(course.offeredThisTerm, true);
  // The Advisor has to request another removal for that term.
  const again = await post(advisor, REMOVALS, removal(s, C.A, { termId: String(nextWinter._id) }));
  assert.equal(again.status, 201, again.body?.message);
  assert.equal(again.body.request.status, 'pending');
});

test('TA: any Advisor in the advising system can request a removal, not only the assigned Advisor', async () => {
  const otherAdvisor = await makeStaff(E.ROLES.ADVISOR, true);
  const s = await mandatoryStudent({ assignedAdvisor: advisor._id });
  const r = await post(otherAdvisor, REMOVALS, removal(s, C.A));
  assert.equal(r.status, 201, r.body?.message);
  assert.equal(r.body.request.requestedBy.email, otherAdvisor.email);
  // An Advisor outside the advising system still cannot.
  assert.equal((await post(outsider, REMOVALS, removal(s, C.B))).status, 403);
});

test('TA: academic history and graduation plans do not treat an approval from another term as permanent', async () => {
  const s = await mandatoryStudent();
  // Other integration fixtures share the developer database; keep this term explicitly non-current.
  await AcademicTerm.updateOne({ _id: T._id }, { $set: { isCurrent: false } });
  await MandatoryCourseRemovalRequest.create({
    term: T._id, student: s._id, course: C.A._id, courseCode: C.A.code, reason: 'other', details: 'approved in test',
    decision: { status: E.DECISION_STATUS.APPROVED, decidedAt: new Date() },
  });
  // T is not the current term, so the student's history still lists A as failed (to repeat).
  const history = await getStudentAcademicHistory(s._id);
  assert.ok(history.failed.some((c) => c.code === C.A.code), JSON.stringify({
    expected: C.A.code,
    actual: history.failed.map((c) => c.code),
    testTerm: String(T._id),
    currentTerm: String((await AcademicTerm.findOne({ isCurrent: true }).select('_id').lean())?._id || ''),
  }));

  const current = await AcademicTerm.findOne({ isCurrent: true }).lean();
  if (current) {
    // ...while an approval for the current term hides it there.
    await MandatoryCourseRemovalRequest.create({
      term: current._id, student: s._id, course: C.B._id, courseCode: C.B.code, reason: 'other', details: 'approved in test',
      decision: { status: E.DECISION_STATUS.APPROVED, decidedAt: new Date() },
    });
    const now = await getStudentAcademicHistory(s._id);
    assert.equal(now.failed.some((c) => c.code === C.B.code), false);

    // A graduation plan covers the terms after the current one, so removed courses must still be planned.
    const ctx = await loadGraduationContext(s);
    assert.ok(ctx.remaining.has(String(C.A._id)), 'A (removed in another term) is still remaining');
    assert.ok(ctx.remaining.has(String(C.B._id)), 'B (removed this term) is still remaining');
  }
});
