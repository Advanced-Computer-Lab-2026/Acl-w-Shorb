// Integration tests for Reqs 65-69 (Coordinator: list, search, filter, details, approve / reject) through
// the real API and a real MongoDB. Run from backend/:  node --test src/controllers/mandatoryRemovalReview.test.js
// SAFETY: refuses to run unless the connected database is a personal one (name starts with "usms_").
// Fixtures are tracked by _id and deleted at the end; collections are never wiped.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import app from '../app.js';
import {
  AcademicTerm, Course, CourseAttempt, CourseOffering, MandatoryCourseRemovalRequest, Notification, Schedule,
  ScheduleActivity, Section, SlotChangeRequest, Staff, Student,
} from '../models/index.js';
import { populateForValidation, validateAdvisingSchedule } from '../services/scheduleValidationService.js';
import {
  api, connectDb, disconnectDb, startTestServer, stopTestServer, tokenFor,
} from './swapRequestTestUtils.js';

const RUN = Math.random().toString(36).slice(2, 7).replace(/\d/g, 'q');
const usedNums = new Set();
const NUM = () => {
  let n;
  do n = String(10000 + Math.floor(Math.random() * 89999)); while (usedNums.has(n));
  usedNums.add(n);
  return n;
};
const created = { users: [], terms: [], courses: [], offerings: [], sections: [], attempts: [] };
const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();

let T; let lateTerm;
let advisor; let advisor2; let coordinator; let admin;
const C = {};
const SEC = {};

async function makeTerm(season, year, { advisingDeadline } = {}) {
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

async function makeCourse(key, prefix, { creditHours = 4 } = {}) {
  const doc = await Course.create({
    code: `${prefix} ${NUM()}`,
    name: `QA R69 ${key} ${RUN}`,
    creditHours,
    contactHours: { lecture: 2, tutorial: 2, lab: 0 },
    courseType: 'core',
    placements: [{ major: 'CS', semester: 9 }],
    offeringSeasons: ['winter', 'spring'],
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

async function makeSection(offering, course, term, type, groupNumber, day) {
  const doc = await Section.create({
    offering: offering._id, term: term._id, course: course._id, type, groupNumber, capacity: 10, assignedCount: 0,
    meetings: [{ day, startMinute: 510, endMinute: 600, room: `QA-${RUN}` }],
  });
  created.sections.push(doc._id);
  return doc;
}

let seq = 0;
async function makeStudent(over = {}) {
  seq += 1;
  const doc = await Student.create({
    fullName: `QA R69 Student ${RUN} ${seq}`,
    email: `qar69${RUN}${seq}@student.guc.edu.eg`,
    passwordHash: 'test-only-hash',
    studentId: `97-${NUM()}`,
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

async function makeStaff(role, fullName, isMember = false) {
  seq += 1;
  const doc = await Staff.create({
    fullName,
    email: `qar69${RUN}${seq}@guc.edu.eg`,
    passwordHash: 'test-only-hash',
    role,
    advising: { isMember },
  });
  created.users.push(doc._id);
  return doc;
}

async function attempt(student, course, result) {
  const doc = await CourseAttempt.create({
    student: student._id, course: course._id, courseCode: course.code, courseName: course.name,
    creditHours: course.creditHours, academicYear: '2024/2025', season: 'winter',
    attemptType: E.ATTEMPT_TYPES.REGULAR, result,
    grade: { numeric: 5.0, letter: result === 'unattended' ? 'U' : 'F' },
  });
  created.attempts.push(doc._id);
}

/** Advising student with A failed and B unattended (both mandatory and offered in T). */
async function mandatoryStudent(over) {
  const s = await makeStudent(over);
  await attempt(s, C.A, 'failed');
  await attempt(s, C.B, 'unattended');
  return s;
}

const as = (user) => user && tokenFor(user);
const get = (user, path) => api(path, { token: as(user) });
const post = (user, path, json) => api(path, { token: as(user), method: 'POST', json });
const patch = (user, path, json) => api(path, { token: as(user), method: 'PATCH', json });
const R = '/mandatory-course-removal-requests';
const mandatoryPath = (s) => `/students/${s._id}/advising-schedule/mandatory-courses`;
const decide = (user, id, decision, note = 'Checked the record.') => patch(user, `${R}/${id}/decision`, { decision, note });

/** Submits a removal through the real R64 endpoint. */
async function requestRemoval(s, course, { by = advisor, term = T, reason = 'other', details = 'QA removal' } = {}) {
  const res = await post(by, R, {
    studentId: String(s._id), courseId: String(course._id), reason, details, termId: String(term._id),
  });
  assert.equal(res.status, 201, res.body?.message);
  return res.body.request;
}

/** The student's draft in T with A (lecture + tutorial assigned, seats taken) and B. */
async function draftWithSeats(s, state = E.SCHEDULE_STATES.DRAFT) {
  await Section.updateMany({ _id: { $in: [SEC.lec._id, SEC.tut._id] } }, { $inc: { assignedCount: 1 } });
  return Schedule.create({
    student: s._id, studentId: s.studentId, term: T._id, kind: E.SCHEDULE_KINDS.ADVISING, state,
    credit: { standardAllowance: 24 },
    items: [
      {
        course: C.A._id, courseCode: C.A.code, creditHours: 4, offering: SEC.offA._id,
        sections: { lecture: SEC.lec._id, tutorial: SEC.tut._id, lab: null },
        source: E.SCHEDULE_ITEM_SOURCES.MANDATORY, isMandatory: true, isRepeated: true,
      },
      {
        course: C.B._id, courseCode: C.B.code, creditHours: 6, offering: SEC.offB._id,
        source: E.SCHEDULE_ITEM_SOURCES.MANDATORY, isMandatory: true, isRepeated: true,
      },
    ],
  });
}

const seats = async () => {
  const docs = await Section.find({ _id: { $in: [SEC.lec._id, SEC.tut._id] } }).select('assignedCount').lean();
  return docs.reduce((sum, d) => sum + d.assignedCount, 0);
};

/* ------------------------------------------------------------------ */
before(async () => {
  await connectDb();
  const dbName = mongoose.connection.name;
  if (!dbName.startsWith('usms_')) {
    await disconnectDb();
    throw new Error(`Refusing to write test fixtures to "${dbName}": use your own usms_<name> database.`);
  }
  await startTestServer(app);
  await Schedule.syncIndexes();

  const year = 2100 + Math.floor(Math.random() * 800);
  T = await makeTerm('winter', year);
  lateTerm = await makeTerm('spring', year);

  advisor = await makeStaff(E.ROLES.ADVISOR, `QA Removal Advisor ${RUN}`, true);
  advisor2 = await makeStaff(E.ROLES.ADVISOR, `QA Second Advisor ${RUN}`, true);
  coordinator = await makeStaff(E.ROLES.COORDINATOR, `QA Coordinator ${RUN}`);
  admin = await makeStaff(E.ROLES.ADMINISTRATOR, `QA Admin ${RUN}`);

  await makeCourse('A', 'CSEN');
  await makeCourse('B', 'CSEN', { creditHours: 6 });
  SEC.offA = await publish(T, C.A);
  SEC.offB = await publish(T, C.B);
  await publish(lateTerm, C.A);
  await publish(lateTerm, C.B);
  SEC.lec = await makeSection(SEC.offA, C.A, T, E.COMPONENT_TYPES.LECTURE, 1, 'SUN');
  SEC.tut = await makeSection(SEC.offA, C.A, T, E.COMPONENT_TYPES.TUTORIAL, 1, 'MON');
});

after(async () => {
  if (mongoose.connection.readyState === 1 && mongoose.connection.name.startsWith('usms_')) {
    const users = created.users;
    const requests = await MandatoryCourseRemovalRequest.find({ student: { $in: users } }).select('_id').lean();
    await Notification.deleteMany({ 'entity.id': { $in: requests.map((r) => r._id) } });
    await Notification.deleteMany({ recipient: { $in: users } }); // e.g. students told about closed slot changes
    await MandatoryCourseRemovalRequest.deleteMany({ student: { $in: users } });
    await SlotChangeRequest.deleteMany({ student: { $in: users } });
    await ScheduleActivity.deleteMany({ student: { $in: users } }).setOptions({ allowMutation: true });
    await Schedule.deleteMany({ student: { $in: users } });
    await Section.updateMany({ _id: { $in: created.sections } }, { $set: { assignedCount: 0 } });
    await Section.deleteMany({ _id: { $in: created.sections } });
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

/* ================================================================== */
/* Req 65-68 access                                                    */
/* ================================================================== */
test('R65-R69 are Coordinator-only: 401 anonymous, 403 Advisor / Admin / student', async () => {
  const s = await mandatoryStudent();
  const r = await requestRemoval(s, C.A);
  for (const path of [R, `${R}/advisor-options`, `${R}/${r.id}`]) {
    assert.equal((await get(null, path)).status, 401, path);
    for (const who of [advisor, admin, s]) assert.equal((await get(who, path)).status, 403, `${path} as ${who.role}`);
    assert.equal((await get(coordinator, path)).status, 200, path);
  }
  assert.equal((await decide(null, r.id, 'approved')).status, 401);
  for (const who of [advisor, admin, s]) assert.equal((await decide(who, r.id, 'approved')).status, 403);
  const still = await MandatoryCourseRemovalRequest.findById(r.id).lean();
  assert.equal(still.decision.status, 'pending', 'refused decisions change nothing');
});

/* ================================================================== */
/* Req 65 list                                                         */
/* ================================================================== */
test('R65 list: newest first, R64 row shape with term name, pagination', async () => {
  const s = await mandatoryStudent();
  const first = await requestRemoval(s, C.A);
  const second = await requestRemoval(s, C.B, { by: advisor2 });
  const { status, body } = await get(coordinator, `${R}?search=${s.studentId}`);
  assert.equal(status, 200, body?.message);
  assert.equal(body.total, 2);
  assert.deepEqual(body.requests.map((r) => r.id), [second.id, first.id], 'newest first');
  const row = body.requests[1];
  assert.equal(row.termName, T.name);
  assert.equal(row.status, 'pending');
  assert.equal(row.decision, null);
  assert.equal(row.student.studentId, s.studentId);
  assert.equal(row.course.code, C.A.code);
  assert.equal(row.requestedBy.email, advisor.email);
  assert.ok(row.submittedAt);
  assert.equal(row.reasonLabel, 'Other');

  const page2 = await get(coordinator, `${R}?search=${s.studentId}&pageSize=1&page=2`);
  assert.equal(page2.body.requests.length, 1);
  assert.equal(page2.body.requests[0].id, first.id);
  assert.equal(page2.body.totalPages, 2);
  const beyond = await get(coordinator, `${R}?search=${s.studentId}&pageSize=1&page=5`);
  assert.equal(beyond.status, 200);
  assert.deepEqual(beyond.body.requests, []);
});

/* ================================================================== */
/* Req 66 search                                                       */
/* ================================================================== */
test('R66 search by student ID or email, course code (any spacing / case), Advisor name or email', async () => {
  const s = await mandatoryStudent();
  const mine = await requestRemoval(s, C.A, { by: advisor2 });
  const ids = async (search) => {
    const res = await get(coordinator, `${R}?termId=${T._id}&search=${encodeURIComponent(search)}`);
    assert.equal(res.status, 200, res.body?.message);
    return res.body.requests.map((r) => r.id);
  };
  assert.ok((await ids(s.studentId)).includes(mine.id), 'full student ID');
  assert.ok((await ids(s.studentId.slice(0, 6))).includes(mine.id), 'partial student ID');
  assert.ok((await ids(s.email.toUpperCase())).includes(mine.id), 'student GUC email');
  assert.ok((await ids(C.A.code.replace(' ', '').toLowerCase())).includes(mine.id), 'course code without space');
  assert.ok((await ids(C.A.code)).includes(mine.id), 'course code as stored');
  assert.ok((await ids(`qa   second advisor ${RUN}`)).includes(mine.id), 'Advisor name, extra spaces');
  assert.ok((await ids(advisor2.email.toUpperCase())).includes(mine.id), 'Advisor GUC email');
  assert.deepEqual(await ids(`nobody-${RUN}`), []);
  const meta = await get(coordinator, `${R}?search=${encodeURIComponent('(.*')}`);
  assert.equal(meta.status, 200, 'regex characters are searched literally');
  assert.equal((await get(coordinator, `${R}?search=${'x'.repeat(101)}`)).status, 400);
});

/* ================================================================== */
/* Req 67 filters                                                      */
/* ================================================================== */
test('R67 filter by Advisor, status and submission date (Cairo days, "to" inclusive); combined with search', async () => {
  const s = await mandatoryStudent();
  const byOne = await requestRemoval(s, C.A);
  const byTwo = await requestRemoval(s, C.B, { by: advisor2 });
  // 15 Nov 2026 00:30 in Cairo = 14 Nov 22:30 UTC: belongs to the 15th for a Coordinator in Cairo.
  await MandatoryCourseRemovalRequest.collection.updateOne(
    { _id: new mongoose.Types.ObjectId(byOne.id) }, { $set: { createdAt: new Date('2026-11-14T22:30:00Z') } },
  );
  await MandatoryCourseRemovalRequest.collection.updateOne(
    { _id: new mongoose.Types.ObjectId(byTwo.id) }, { $set: { createdAt: new Date('2026-11-14T21:59:00Z') } },
  );
  const ids = async (qs) => {
    const res = await get(coordinator, `${R}?search=${s.studentId}&${qs}`);
    assert.equal(res.status, 200, res.body?.message);
    return res.body.requests.map((r) => r.id).sort();
  };
  assert.deepEqual(await ids(`advisor=${advisor._id}`), [byOne.id]);
  assert.deepEqual(await ids(`advisor=${advisor2._id}`), [byTwo.id]);
  assert.deepEqual(await ids('to=2026-11-14'), [byTwo.id], '23:59 Cairo on the 14th is included; 00:30 on the 15th is not');
  assert.deepEqual(await ids('from=2026-11-15'), [byOne.id]);
  assert.deepEqual(await ids('from=2026-11-14&to=2026-11-15'), [byOne.id, byTwo.id].sort());
  assert.deepEqual(await ids('status=pending'), [byOne.id, byTwo.id].sort());
  assert.deepEqual(await ids('status=approved'), []);
  await decide(coordinator, byTwo.id, 'rejected');
  assert.deepEqual(await ids('status=rejected'), [byTwo.id]);
  assert.deepEqual(await ids(`status=pending&advisor=${advisor._id}&from=2026-11-15`), [byOne.id]);
  assert.deepEqual(await ids(`termId=${lateTerm._id}`), []);

  for (const qs of ['status=done', 'advisor=abc', 'from=2026-02-30', 'from=2026-11-15&to=2026-11-14', 'pageSize=500', 'page=0', 'termId=1']) {
    const res = await get(coordinator, `${R}?${qs}`);
    assert.equal(res.status, 400, qs);
    assert.ok(res.body.message, qs);
  }
});

test('R67 Advisor filter options list requesting Advisors, including one removed from the advising system', async () => {
  const s = await mandatoryStudent();
  const leaver = await makeStaff(E.ROLES.ADVISOR, `QA Leaving Advisor ${RUN}`, true);
  await requestRemoval(s, C.A, { by: leaver });
  await Staff.updateOne({ _id: leaver._id }, { $set: { 'advising.isMember': false } });
  const { status, body } = await get(coordinator, `${R}/advisor-options`);
  assert.equal(status, 200);
  const row = body.advisors.find((a) => String(a.id) === String(leaver._id));
  assert.ok(row, 'removed Advisor still listed');
  assert.equal(row.email, leaver.email);
  assert.equal(row.requestCount, 1);
  assert.ok(body.advisors.some((a) => String(a.id) === String(advisor._id)));
});

/* ================================================================== */
/* Req 68 details                                                      */
/* ================================================================== */
test('R68 details: 400 bad id, 404 unknown, history and what approval would change', async () => {
  assert.equal((await get(coordinator, `${R}/not-an-id`)).status, 400);
  assert.equal((await get(coordinator, `${R}/${new mongoose.Types.ObjectId()}`)).status, 404);
  const s = await mandatoryStudent();
  await draftWithSeats(s);
  const r = await requestRemoval(s, C.A, { reason: 'first_makeup_eligible', details: 'Entitled to the first makeup.' });
  const { status, body } = await get(coordinator, `${R}/${r.id}`);
  assert.equal(status, 200, body?.message);
  const d = body.request;
  assert.equal(d.id, r.id);
  assert.equal(d.details, 'Entitled to the first makeup.');
  assert.equal(d.reasonLabel, 'Wrongly mandatory: eligible for the first makeup');
  assert.deepEqual(d.mandatoryBecause, { result: 'failed', attemptType: 'regular', academicYear: '2024/2025', season: 'winter' });
  assert.equal(d.history.length, 1);
  assert.equal(d.history[0].to, 'pending');
  assert.equal(d.history[0].by.email, advisor.email);
  assert.equal(d.approvalEffect.removesFromSchedules.length, 1);
  assert.deepEqual(
    { state: d.approvalEffect.removesFromSchedules[0].state, creditHours: d.approvalEffect.removesFromSchedules[0].creditHours, slots: d.approvalEffect.removesFromSchedules[0].assignedSlots },
    { state: 'draft', creditHours: 4, slots: 2 },
  );
  assert.equal(d.approvalEffect.removesFromSchedules[0].pendingSlotChanges, 0, 'no pending slot change to close');
  // The same request appears in the list and opens from it.
  const list = await get(coordinator, `${R}?search=${s.studentId}`);
  const row = list.body.requests.find((x) => x.id === r.id);
  assert.ok(row);
  assert.equal((await get(coordinator, `${R}/${row.id}`)).status, 200);
});

/* ================================================================== */
/* Req 69 decision                                                     */
/* ================================================================== */
test('R69 body validation: decision and a 1-2000 character response note are required', async () => {
  const s = await mandatoryStudent();
  const r = await requestRemoval(s, C.A);
  const path = `${R}/${r.id}/decision`;
  const cases = [
    {}, { decision: 'approved' }, { decision: 'approved', note: '   ' }, { decision: 'approved', note: 'x'.repeat(2001) },
    { decision: 'pending', note: 'x' }, { decision: 'withdrawn', note: 'x' }, { decision: 'APPROVED', note: 'x' },
    { decision: 'approved', note: 42 },
  ];
  for (const json of cases) {
    const res = await patch(coordinator, path, json);
    assert.equal(res.status, 400, JSON.stringify(json));
  }
  assert.equal((await patch(coordinator, `${R}/bad/decision`, { decision: 'approved', note: 'x' })).status, 400);
  assert.equal((await patch(coordinator, `${R}/${new mongoose.Types.ObjectId()}/decision`, { decision: 'approved', note: 'x' })).status, 404);
  assert.equal((await MandatoryCourseRemovalRequest.findById(r.id).lean()).decision.status, 'pending');
  const max = await patch(coordinator, path, { decision: 'rejected', note: `  ${'n'.repeat(2000)}  ` });
  assert.equal(max.status, 200, 'exactly 2000 characters after trimming is accepted');
});

test('R69 approve: off the mandatory list, out of the draft, seats released, logged, Advisor notified, once only', async () => {
  const s = await mandatoryStudent();
  const draft = await draftWithSeats(s);
  const seatsBefore = await seats();
  const r = await requestRemoval(s, C.A, { reason: 'first_makeup_eligible', details: 'Makeup.' });
  const before = await get(coordinator, `/students/${s._id}/advising-profile?termId=${T._id}`);
  assert.equal(before.body.scheduleStatus.status, 'pending_approval');

  const res = await decide(coordinator, r.id, 'approved', '  Confirmed: first makeup applies.  ');
  assert.equal(res.status, 200, res.body?.message);
  assert.match(res.body.message, /Approved/);
  assert.equal(res.body.request.status, 'approved');
  assert.equal(res.body.request.decision.note, 'Confirmed: first makeup applies.', 'note trimmed');
  assert.equal(res.body.request.decision.decidedBy.email, coordinator.email);
  assert.equal(res.body.scheduleChanges.length, 1);
  assert.equal(res.body.scheduleChanges[0].releasedSlots, 2);
  assert.equal(res.body.scheduleChanges[0].removedCreditHours, 4);

  // Draft: A gone, B kept, hours recalculated, still a draft.
  const after = await Schedule.findById(draft._id).lean();
  assert.deepEqual(after.items.map((i) => i.courseCode), [C.B.code]);
  assert.equal(after.credit.selectedHours, 6);
  assert.equal(after.state, 'draft');
  assert.equal(await seats(), seatsBefore - 2, 'lecture and tutorial seats given back');

  // Stored decision + history.
  const stored = await MandatoryCourseRemovalRequest.findById(r.id).lean();
  assert.deepEqual(stored.history.map((h) => `${h.from || ''}>${h.to}`), ['>pending', 'pending>approved']);
  assert.equal(stored.history[1].by.email, coordinator.email);

  // Req 63 / 59 / 79: the course is no longer mandatory for this term.
  const list = await get(advisor, `${mandatoryPath(s)}?termId=${T._id}`);
  assert.equal(list.body.courses.some((c) => c.code === C.A.code), false);
  assert.equal((await post(advisor, mandatoryPath(s), { termId: String(T._id), courseIds: [String(C.A._id)] })).status, 409);
  const validation = await validateAdvisingSchedule(await populateForValidation(Schedule.findById(draft._id)));
  assert.equal(validation.issues.some((i) => i.code === 'missing_mandatory_course' && String(i.course) === String(C.A._id)), false);
  // Another term still treats it as mandatory.
  const other = await get(advisor, `${mandatoryPath(s)}?termId=${lateTerm._id}`);
  assert.equal(other.body.courses.some((c) => c.code === C.A.code), true);

  // Workflow: Pending Approval cleared.
  const profile = await get(coordinator, `/students/${s._id}/advising-profile?termId=${T._id}`);
  assert.equal(profile.body.scheduleStatus.status, 'draft');

  // Req 123 activity + Advisor notification.
  const activity = await ScheduleActivity.findOne({ schedule: draft._id, action: 'mandatory_course_removed' }).lean();
  assert.ok(activity, 'schedule history entry');
  assert.equal(activity.actor.email, coordinator.email);
  assert.equal(activity.details.courseCode, C.A.code);
  const note = await Notification.findOne({ recipient: advisor._id, type: 'mandatory_removal_decided', 'entity.id': stored._id }).lean();
  assert.ok(note, 'requesting Advisor notified');
  assert.match(note.message, /approved/);
  assert.match(note.message, /first makeup applies/);

  // Details now show the decision, no approval preview.
  const detail = await get(coordinator, `${R}/${r.id}`);
  assert.equal(detail.body.request.approvalEffect, null);
  assert.equal(detail.body.request.history.length, 2);

  // Once only.
  const again = await decide(coordinator, r.id, 'rejected');
  assert.equal(again.status, 409);
  assert.match(again.body.message, /already been approved/);
  assert.equal(await seats(), seatsBefore - 2, 'no second release');
});

test('R69 reject: course stays mandatory and in the draft; Pending Approval clears; Advisor notified', async () => {
  const s = await mandatoryStudent();
  const draft = await draftWithSeats(s);
  const seatsBefore = await seats();
  const r = await requestRemoval(s, C.A);
  const res = await decide(coordinator, r.id, 'rejected', 'Not eligible for a makeup.');
  assert.equal(res.status, 200, res.body?.message);
  assert.match(res.body.message, /stays mandatory/);
  assert.deepEqual(res.body.scheduleChanges, []);
  const after = await Schedule.findById(draft._id).lean();
  assert.deepEqual(after.items.map((i) => i.courseCode), [C.A.code, C.B.code]);
  assert.equal(await seats(), seatsBefore);
  const list = await get(advisor, `${mandatoryPath(s)}?termId=${T._id}`);
  assert.equal(list.body.courses.some((c) => c.code === C.A.code), true);
  const profile = await get(coordinator, `/students/${s._id}/advising-profile?termId=${T._id}`);
  assert.equal(profile.body.scheduleStatus.status, 'draft');
  const note = await Notification.findOne({ recipient: advisor._id, type: 'mandatory_removal_decided', 'entity.id': r.id }).lean();
  assert.match(note.message, /rejected/);
  // A new request may be submitted after a rejection (only one PENDING per course).
  await requestRemoval(s, C.A, { details: 'New evidence.' });
});

test('R69 approve on a Ready for Review schedule: item removed, state kept, pending slot changes on it closed (TA)', async () => {
  const s = await mandatoryStudent();
  const sched = await draftWithSeats(s, E.SCHEDULE_STATES.READY_FOR_REVIEW);
  const itemA = sched.items.find((i) => i.courseCode === C.A.code);
  const itemB = sched.items.find((i) => i.courseCode === C.B.code);
  const slotChange = (itemId, course, componentType, status = 'pending') => SlotChangeRequest.create({
    term: T._id, schedule: sched._id, scheduleItem: itemId, student: s._id, course: course._id, courseCode: course.code,
    componentType, currentSection: SEC.tut._id, status,
  });
  // Two pending on A (tutorial + lecture), one already decided on A, one pending on B (another course).
  const onATut = await slotChange(itemA._id, C.A, 'tutorial');
  const onALec = await slotChange(itemA._id, C.A, 'lecture');
  const oldOnA = await slotChange(itemA._id, C.A, 'tutorial', 'withdrawn');
  const onB = await slotChange(itemB._id, C.B, 'tutorial');
  const r = await requestRemoval(s, C.A);

  // R68: the Coordinator sees beforehand that approval closes the two pending requests.
  const preview = await get(coordinator, `${R}/${r.id}`);
  assert.equal(preview.body.request.approvalEffect.removesFromSchedules[0].pendingSlotChanges, 2);

  const res = await decide(coordinator, r.id, 'approved');
  assert.equal(res.status, 200, res.body?.message);
  assert.equal(res.body.closedSlotChangeRequests, 2);
  assert.match(res.body.message, /2 pending slot-change requests on it were closed as rejected and the student was notified/);
  const after = await Schedule.findById(sched._id).lean();
  assert.equal(after.state, 'ready_for_review');
  assert.deepEqual(after.items.map((i) => String(i._id)), [String(itemB._id)]);

  for (const id of [onATut._id, onALec._id]) {
    const closed = await SlotChangeRequest.findById(id).lean();
    assert.equal(closed.status, 'rejected');
    assert.match(closed.responseNote, /removed from the schedule/);
    assert.equal(closed.reviewedBy.email, coordinator.email);
    assert.deepEqual(closed.history.map((h) => `${h.from}>${h.to}`), ['pending>rejected']);
    // The student is told why their request was closed.
    const note = await Notification.findOne({ recipient: s._id, type: 'slot_change_decided', 'entity.id': id }).lean();
    assert.ok(note, 'student notified');
    assert.equal(note.entity.kind, 'SlotChangeRequest');
    assert.match(note.message, new RegExp(`${C.A.code} was removed from your schedule`));
    assert.equal(note.link, '/student/schedule');
  }
  // Other courses and already-decided requests are untouched; nobody else is notified about slot changes.
  assert.equal((await SlotChangeRequest.findById(onB._id).lean()).status, 'pending');
  const old = await SlotChangeRequest.findById(oldOnA._id).lean();
  assert.equal(old.status, 'withdrawn');
  assert.equal(old.history.length, 0);
  assert.equal(await Notification.countDocuments({ type: 'slot_change_decided', 'entity.id': { $in: [onB._id, oldOnA._id] } }), 0);
  assert.equal(await Notification.countDocuments({ recipient: s._id, type: 'slot_change_decided' }), 2);
});

test('R69 reject leaves pending slot changes on the course open and sends the student nothing', async () => {
  const s = await mandatoryStudent();
  const sched = await draftWithSeats(s, E.SCHEDULE_STATES.READY_FOR_REVIEW);
  const itemA = sched.items.find((i) => i.courseCode === C.A.code);
  const onA = await SlotChangeRequest.create({
    term: T._id, schedule: sched._id, scheduleItem: itemA._id, student: s._id, course: C.A._id, courseCode: C.A.code,
    componentType: 'tutorial', currentSection: SEC.tut._id, status: 'pending',
  });
  const r = await requestRemoval(s, C.A);
  const res = await decide(coordinator, r.id, 'rejected');
  assert.equal(res.status, 200, res.body?.message);
  assert.equal(res.body.closedSlotChangeRequests, 1);
  const after = await Schedule.findById(sched._id).lean();
  assert.equal(after.state, 'ready_for_review');
  assert.deepEqual(after.items.map((i) => String(i._id)), [String(itemB._id)]);
  const closed = await SlotChangeRequest.findById(onA._id).lean();
  assert.equal(closed.status, 'rejected');
  assert.match(closed.responseNote, /removed from the schedule/);
  assert.equal(closed.reviewedBy.email, coordinator.email);
  const notice = await Notification.findOne({ recipient: s._id, type: 'slot_change_decided', 'entity.id': onA._id }).lean();
  assert.match(notice.message, /rejected automatically.*course was removed/);
  assert.ok(notice.dedupeKey);
  assert.equal(res.body.closedSlotChangeRequests, 0);
  assert.doesNotMatch(res.body.message, /slot-change/);
  assert.equal((await SlotChangeRequest.findById(onA._id).lean()).status, 'pending');
  assert.equal(await Notification.countDocuments({ recipient: s._id, type: 'slot_change_decided' }), 0);
});

test('R69 approve when the course is not in the draft, or the schedule is processed: nothing else changes', async () => {
  // Not in the draft yet: only the mandatory list changes.
  const s = await mandatoryStudent();
  const empty = await Schedule.create({
    student: s._id, studentId: s.studentId, term: T._id, kind: E.SCHEDULE_KINDS.ADVISING, state: 'draft', items: [],
  });
  const r = await requestRemoval(s, C.A); // R64 itself bumps the version too
  const versionBefore = (await Schedule.findById(empty._id).lean()).__v;
  const res = await decide(coordinator, r.id, 'approved');
  assert.equal(res.status, 200, res.body?.message);
  assert.deepEqual(res.body.scheduleChanges, []);
  assert.doesNotMatch(res.body.message, /removed from/);
  const bumped = await Schedule.findById(empty._id).lean();
  assert.equal(bumped.items.length, 0);
  assert.equal(bumped.__v, versionBefore + 1, 'version bumped so a stale R63 save cannot re-add the course');

  // Processed schedule (legacy data: R64 / R81 normally prevent it) is never edited.
  const p = await mandatoryStudent();
  const processed = await draftWithSeats(p, E.SCHEDULE_STATES.PROCESSED);
  const seatsBefore = await seats();
  const legacy = await MandatoryCourseRemovalRequest.create({
    term: T._id, student: p._id, studentSnapshot: { fullName: p.fullName, studentId: p.studentId, email: p.email },
    course: C.A._id, courseCode: C.A.code, reason: 'other', details: 'legacy',
    requestedBy: { user: advisor._id, fullName: advisor.fullName, email: advisor.email },
    decision: { status: 'pending' }, history: [{ to: 'pending' }],
  });
  const legacyRes = await decide(coordinator, legacy._id, 'approved');
  assert.equal(legacyRes.status, 200, legacyRes.body?.message);
  const still = await Schedule.findById(processed._id).lean();
  assert.equal(still.items.length, 2);
  assert.equal(await seats(), seatsBefore);
});

test('R69 is not blocked by the advising deadline (R81 waits on it) and works without a schedule', async () => {
  const s = await mandatoryStudent();
  const r = await requestRemoval(s, C.A, { term: lateTerm });
  await AcademicTerm.collection.updateOne({ _id: lateTerm._id }, { $set: { advisingDeadline: new Date(now - DAY) } });
  try {
    const res = await decide(coordinator, r.id, 'approved');
    assert.equal(res.status, 200, res.body?.message);
    assert.equal(res.body.request.termName, lateTerm.name);
  } finally {
    await AcademicTerm.collection.updateOne({ _id: lateTerm._id }, { $set: { advisingDeadline: new Date(now + 30 * DAY) } });
  }
});

test('R69 concurrency: approve and reject at the same moment -> exactly one wins, seats released once', async (t) => {
  for (let round = 0; round < 3; round += 1) {
    const s = await mandatoryStudent();
    const draft = await draftWithSeats(s);
    const seatsBefore = await seats();
    const r = await requestRemoval(s, C.A);
    const results = await Promise.all([decide(coordinator, r.id, 'approved'), decide(coordinator, r.id, 'rejected')]);
    t.diagnostic(`round ${round}: ${results.map((x) => `${x.status} ${x.body?.message}`).join(' | ')}`);
    assert.deepEqual(results.map((x) => x.status).sort(), [200, 409]);
    const stored = await MandatoryCourseRemovalRequest.findById(r.id).lean();
    assert.equal(stored.history.length, 2, 'one decision recorded');
    const winner = results.find((x) => x.status === 200).body.request.status;
    assert.equal(stored.decision.status, winner);
    const items = (await Schedule.findById(draft._id).lean()).items.map((i) => i.courseCode);
    if (winner === 'approved') {
      assert.deepEqual(items, [C.B.code]);
      assert.equal(await seats(), seatsBefore - 2);
    } else {
      assert.deepEqual(items, [C.A.code, C.B.code]);
      assert.equal(await seats(), seatsBefore);
    }
  }
});

test('R69 x R63 race: a mandatory add loaded before the approval cannot re-add the removed course', async () => {
  const s = await mandatoryStudent();
  const draft = await Schedule.create({
    student: s._id, studentId: s.studentId, term: T._id, kind: E.SCHEDULE_KINDS.ADVISING, state: 'draft', items: [],
  });
  const r = await requestRemoval(s, C.A);
  const stale = await Schedule.findById(draft._id); // what R63 loaded before the decision
  assert.equal((await decide(coordinator, r.id, 'approved')).status, 200);
  stale.items.push({
    course: C.A._id, courseCode: C.A.code, creditHours: 4, offering: SEC.offA._id,
    source: E.SCHEDULE_ITEM_SOURCES.MANDATORY, isMandatory: true,
  });
  await assert.rejects(stale.save(), (e) => e.name === 'VersionError');
  assert.equal((await Schedule.findById(draft._id).lean()).items.length, 0);
});
