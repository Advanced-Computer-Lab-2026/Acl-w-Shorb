// Reqs 36, 38 — endpoint tests for GET /api/swap-requests/eligible and /mine.
// Run from the backend/ folder:  node --test src/controllers/swapRequestController.test.js
// Fixtures are created in `before` and deleted (only those) in `after`; collections are never wiped.
import 'dotenv/config';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';

import app from '../app.js';
import * as E from '../constants/index.js';
import { buildCourseSignature } from '../models/_shared.js';
import {
  AcademicTerm, Course, CourseOffering, Schedule, ScheduleGroup, Section,
  Staff, Student, SwapRequest, User,
} from '../models/index.js';

const RUN = Math.random().toString(36).slice(2, 8);
const SID_BASE = Date.now() % 100000;
const studentIdFor = (i) => `99-${String((SID_BASE + i) % 100000).padStart(5, '0')}`;
const emailFor = (i) => `swap${RUN}${i}@student.guc.edu.eg`;

let server;
let base;

const created = {
  users: [], terms: [], courses: [], offerings: [], sections: [], groups: [], schedules: [], requests: [],
};
const fx = {};

function tokenFor(user) {
  return jwt.sign(
    { id: user._id, role: user.role, kind: user.kind, tokenVersion: user.tokenVersion ?? 0 },
    process.env.JWT_SECRET,
    { expiresIn: '1h' },
  );
}

async function api(path, { token } = {}) {
  const res = await fetch(`${base}${path}`, { headers: token ? { cookie: `token=${token}` } : {} });
  const raw = await res.text();
  let body = null;
  try { body = JSON.parse(raw); } catch { /* non-JSON body */ }
  return { status: res.status, body, raw };
}

const inHours = (h) => new Date(Date.now() + h * 60 * 60 * 1000);

/* ------------------------------------------------------------------ *
 * DB connect. Some networks block DNS TXT records; mongodb+srv:// needs
 * one (cluster metadata) and then hangs for ~50s before failing, while
 * A/SRV lookups still work. We probe TXT with a 4s budget and, when it
 * is blocked, connect through an equivalent direct URI instead: resolve
 * the same SRV record ourselves, set dbName explicitly, then reconnect
 * once with the replicaSet name read from hello so transactions work.
 * ------------------------------------------------------------------ */
async function txtReachable(host) {
  const { resolveTxt } = await import('node:dns');
  return new Promise((resolve) => {
    let settled = false;
    const done = (v) => { if (!settled) { settled = true; resolve(v); } };
    const timer = setTimeout(() => done(false), 4000);
    resolveTxt(`_mongodb-clusters.${host}`, (err) => { clearTimeout(timer); done(!err); });
  });
}

async function connectDb() {
  const uri = process.env.MONGO_URI;
  const srvHost = uri.match(/^mongodb\+srv:\/\/[^@]+@([^/?]+)/)?.[1];
  if (!uri.startsWith('mongodb+srv://') || !srvHost || (await txtReachable(srvHost))) {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000, connectTimeoutMS: 15000 });
    return 'srv';
  }

  const m = uri.match(/^mongodb\+srv:\/\/([^:]+):([^@]+)@([^/?]+)(\/([^?]*))?(\?.*)?$/);
  if (!m) throw new Error('MONGO_URI has an unexpected shape');
  const [, user, pass, , rawDb] = m;
  const dbName = (rawDb || 'test').replace(/^\//, '');
  const { resolveSrv } = await import('node:dns');
  const hosts = await new Promise((resolve, reject) =>
    resolveSrv(`_mongodb._tcp.${srvHost}`, (err, addrs) =>
      (err ? reject(err) : resolve(addrs.map((a) => `${a.name}:${a.port}`).join(',')))));
  // Same query params as the original URI (retryWrites, w, appName) plus tls/auth.
  const direct = (extra = '') =>
    `mongodb://${user}:${pass}@${hosts}/${dbName}?ssl=true&authSource=admin${(m[6] || '').replace(/^\?/, '&')}${extra}`;

  await mongoose.connect(direct(), { dbName, serverSelectionTimeoutMS: 15000, connectTimeoutMS: 15000 });
  const { setName } = await mongoose.connection.db.admin().command({ hello: 1 });
  await mongoose.disconnect();
  await mongoose.connect(direct(`&replicaSet=${setName}`), {
    dbName, serverSelectionTimeoutMS: 15000, connectTimeoutMS: 15000,
  });
  return 'direct';
}

async function makeStudent(i, { studentType = E.STUDENT_TYPES.NORMAL } = {}) {
  const user = await Student.create({
    fullName: `Swap Tester ${RUN} ${i}`,
    email: emailFor(i),
    passwordHash: 'test-only-hash',
    role: E.ROLES.STUDENT,
    studentId: studentIdFor(i),
    studentType,
    major: E.MAJORS.CS,
    currentSemester: 4,
  });
  created.users.push(user._id);
  return user;
}

async function makeTerm({ academicYear, season, isCurrent }) {
  const year = Number(academicYear.slice(0, 4));
  const doc = await AcademicTerm.create({
    academicYear,
    season,
    termStart: new Date(`${year}-01-01`),
    teachingStart: new Date(`${year}-01-05`),
    teachingEnd: new Date(`${year}-03-01`),
    termEnd: new Date(`${year}-03-10`),
    advisingDeadline: new Date(`${year}-03-10`),
    swapDeadline: new Date(`${year}-03-10`),
    isCurrent,
  });
  created.terms.push(doc._id);
  return doc;
}

async function makeCourse(code, n) {
  const doc = await Course.create({
    code,
    name: `Swap Course ${RUN} ${n}`,
    creditHours: 3,
    courseType: E.COURSE_TYPES.CORE,
    discipline: E.DISCIPLINES.CS,
    offeringSeasons: [E.SEASONS.WINTER],
  });
  created.courses.push(doc._id);
  return doc;
}

async function makeGroup(term, i) {
  const doc = await ScheduleGroup.create({
    term: term._id,
    major: E.MAJORS.CS,
    semester: 1,
    groupNumber: 7000 + i * 3 + Math.floor(Math.random() * 3),
    label: `GRP ${RUN} ${i}`,
  });
  created.groups.push(doc._id);
  return doc;
}

async function makeOffering(term, course) {
  const doc = await CourseOffering.create({ term: term._id, course: course._id, courseCode: course.code });
  created.offerings.push(doc._id);
  return doc;
}

const itemFor = (course, offering, sections = {}) => ({
  course: course._id,
  courseCode: course.code,
  creditHours: course.creditHours,
  offering: offering._id,
  source: E.SCHEDULE_ITEM_SOURCES.TEMPLATE,
  sections,
});

async function makeSchedule(student, term, { state, standardGroup, items }) {
  const doc = await Schedule.create({
    student: student._id,
    studentId: student.studentId,
    term: term._id,
    kind: E.SCHEDULE_KINDS.STANDARD,
    state,
    standardGroup: standardGroup?._id ?? standardGroup ?? null,
    items,
  });
  created.schedules.push(doc._id);
  return doc;
}

async function makeRequest(over) {
  const doc = await SwapRequest.create(over);
  created.requests.push(doc._id);
  return doc;
}

before(async () => {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is not set — run these tests from the backend/ folder with a backend/.env.');
  }
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not set (see backend/.env.example).');
  const via = await connectDb();
  console.log(`  (connected via ${via})`);

  // Current term: reuse the existing one so the "one current term" index is never violated.
  let currentTerm = await AcademicTerm.findOne({ isCurrent: true });
  if (!currentTerm) {
    const year = 2050 + (Date.now() % 400);
    currentTerm = await makeTerm({ academicYear: `${year}/${year + 1}`, season: E.SEASONS.WINTER, isCurrent: true });
  }
  fx.T1 = currentTerm;
  const otherYear = 1950 + (Date.now() % 50);
  fx.T2 = await makeTerm({ academicYear: `${otherYear}/${otherYear + 1}`, season: E.SEASONS.SPRING, isCurrent: false });

  const randCode = () => {
    const letters = Array.from({ length: 3 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join('');
    return `${letters} ${9000 + Math.floor(Math.random() * 900)}`;
  };
  fx.cA = await makeCourse(randCode(), 1);
  let codeB = randCode();
  while (codeB === fx.cA.code) codeB = randCode();
  fx.cB = await makeCourse(codeB, 2);
  fx.sigA = buildCourseSignature([fx.cA.code, fx.cB.code]);
  fx.sigB = buildCourseSignature([fx.cA.code]);

  fx.offA = await makeOffering(fx.T1, fx.cA);
  fx.offB = await makeOffering(fx.T1, fx.cB);
  fx.offA2 = await makeOffering(fx.T2, fx.cA);
  fx.offB2 = await makeOffering(fx.T2, fx.cB);

  fx.secA = await Section.create({
    offering: fx.offA._id,
    term: fx.T1._id,
    course: fx.cA._id,
    type: E.COMPONENT_TYPES.LECTURE,
    groupNumber: 1,
    meetings: [{ day: 'SAT', startMinute: 510, endMinute: 600, room: 'LAB-101' }],
    capacity: 30,
  });
  created.sections.push(fx.secA._id);
  fx.secB = await Section.create({
    offering: fx.offB._id,
    term: fx.T1._id,
    course: fx.cB._id,
    type: E.COMPONENT_TYPES.LECTURE,
    groupNumber: 1,
    meetings: [{ day: 'SUN', startMinute: 630, endMinute: 720, room: 'LAB-102' }],
    capacity: 30,
  });
  created.sections.push(fx.secB._id);

  // Groups (indices only matter for unique groupNumbers within T1).
  fx.gA = await makeGroup(fx.T1, 1);
  fx.gB = await makeGroup(fx.T1, 2);
  fx.gC = await makeGroup(fx.T1, 3);
  fx.gX = await makeGroup(fx.T1, 4);
  fx.gY = await makeGroup(fx.T1, 5);
  fx.gW = await makeGroup(fx.T1, 6);
  fx.gZ = await makeGroup(fx.T1, 7);
  fx.gD = await makeGroup(fx.T2, 8);

  fx.viewer = await makeStudent(1);
  fx.viewerNoSchedule = await makeStudent(2);
  fx.viewerDraft = await makeStudent(3);
  fx.advisingViewer = await makeStudent(4, { studentType: E.STUDENT_TYPES.ADVISING });
  fx.r1 = await makeStudent(5);
  fx.r2 = await makeStudent(6);
  fx.r3 = await makeStudent(7);
  fx.r4 = await makeStudent(8);
  fx.r5 = await makeStudent(9);
  fx.advisor = await Staff.create({
    fullName: `Swap Advisor ${RUN}`,
    email: `swapadv${RUN}@guc.edu.eg`,
    passwordHash: 'test-only-hash',
    role: E.ROLES.ADVISOR,
  });
  created.users.push(fx.advisor._id);

  const itemsAB = [itemFor(fx.cA, fx.offA), itemFor(fx.cB, fx.offB)];
  fx.SV = await makeSchedule(fx.viewer, fx.T1, { state: E.SCHEDULE_STATES.PROCESSED, standardGroup: fx.gB, items: itemsAB });
  await makeSchedule(fx.viewerDraft, fx.T1, { state: E.SCHEDULE_STATES.DRAFT, standardGroup: fx.gB, items: itemsAB });
  fx.SR1 = await makeSchedule(fx.r1, fx.T1, {
    state: E.SCHEDULE_STATES.PROCESSED,
    standardGroup: fx.gA,
    items: [itemFor(fx.cA, fx.offA, { lecture: fx.secA._id }), itemFor(fx.cB, fx.offB, { lecture: fx.secB._id })],
  });
  await makeSchedule(fx.r2, fx.T1, { state: E.SCHEDULE_STATES.PROCESSED, standardGroup: fx.gX, items: itemsAB });
  // r3 registers a different subject set -> different courseSignature.
  await makeSchedule(fx.r3, fx.T1, { state: E.SCHEDULE_STATES.PROCESSED, standardGroup: fx.gY, items: [itemFor(fx.cA, fx.offA)] });
  // r4 lives in another term.
  await makeSchedule(fx.r4, fx.T2, {
    state: E.SCHEDULE_STATES.PROCESSED,
    standardGroup: fx.gD,
    items: [itemFor(fx.cA, fx.offA2), itemFor(fx.cB, fx.offB2)],
  });
  // r5's schedule is no longer processed.
  await makeSchedule(fx.r5, fx.T1, { state: E.SCHEDULE_STATES.READY_FOR_REVIEW, standardGroup: fx.gZ, items: itemsAB });

  // The one request the viewer should see.
  fx.req1 = await makeRequest({
    term: fx.T1._id,
    requester: fx.r1._id,
    requesterStudentId: fx.r1.studentId,
    requesterSchedule: fx.SR1._id,
    currentGroup: fx.gA._id,
    desiredGroups: [fx.gB._id],
    courseSignature: fx.sigA,
    expiresAt: inHours(24),
  });
  // Viewer's group is not in the desired groups.
  fx.req2 = await makeRequest({
    term: fx.T1._id,
    requester: fx.r2._id,
    requesterStudentId: fx.r2.studentId,
    requesterSchedule: (await Schedule.findOne({ student: fx.r2._id }))._id,
    currentGroup: fx.gX._id,
    desiredGroups: [fx.gC._id],
    courseSignature: fx.sigA,
    expiresAt: inHours(24),
  });
  // Different subject set.
  fx.req3 = await makeRequest({
    term: fx.T1._id,
    requester: fx.r3._id,
    requesterStudentId: fx.r3.studentId,
    requesterSchedule: (await Schedule.findOne({ student: fx.r3._id }))._id,
    currentGroup: fx.gY._id,
    desiredGroups: [fx.gB._id],
    courseSignature: fx.sigB,
    expiresAt: inHours(24),
  });
  // Another term.
  fx.req4 = await makeRequest({
    term: fx.T2._id,
    requester: fx.r4._id,
    requesterStudentId: fx.r4.studentId,
    requesterSchedule: (await Schedule.findOne({ student: fx.r4._id }))._id,
    currentGroup: fx.gD._id,
    desiredGroups: [fx.gB._id],
    courseSignature: fx.sigA,
    expiresAt: inHours(24),
  });
  // Requester schedule no longer processed.
  fx.req5 = await makeRequest({
    term: fx.T1._id,
    requester: fx.r5._id,
    requesterStudentId: fx.r5.studentId,
    requesterSchedule: (await Schedule.findOne({ student: fx.r5._id }))._id,
    currentGroup: fx.gZ._id,
    desiredGroups: [fx.gB._id],
    courseSignature: fx.sigA,
    expiresAt: inHours(24),
  });
  // The viewer's own request (must never appear in their eligible list).
  fx.req7 = await makeRequest({
    term: fx.T1._id,
    requester: fx.viewer._id,
    requesterStudentId: fx.viewer.studentId,
    requesterSchedule: fx.SV._id,
    currentGroup: fx.gB._id,
    desiredGroups: [fx.gB._id, fx.gC._id],
    courseSignature: fx.sigA,
    expiresAt: inHours(24),
  });
  // A request the viewer completed as the other party.
  fx.req8 = await makeRequest({
    term: fx.T1._id,
    requester: fx.r1._id,
    requesterStudentId: fx.r1.studentId,
    requesterSchedule: fx.SR1._id,
    currentGroup: fx.gA._id,
    desiredGroups: [fx.gB._id],
    courseSignature: fx.sigA,
    expiresAt: inHours(24),
    status: E.SWAP_STATUS.COMPLETED,
    completedBy: fx.viewer._id,
    completedWithGroup: fx.gB._id,
    completedAt: inHours(-1),
  });

  server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  await SwapRequest.deleteMany({ _id: { $in: created.requests } });
  await Schedule.deleteMany({ _id: { $in: created.schedules } });
  await Section.deleteMany({ _id: { $in: created.sections } });
  await CourseOffering.deleteMany({ _id: { $in: created.offerings } });
  await ScheduleGroup.deleteMany({ _id: { $in: created.groups } });
  await Course.deleteMany({ _id: { $in: created.courses } });
  await User.deleteMany({ _id: { $in: created.users } });
  await AcademicTerm.deleteMany({ _id: { $in: created.terms } });
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
});

test('36: eligible returns one anonymous, revalidated request with the full weekly schedule', async () => {
  const { status, body, raw } = await api('/swap-requests/eligible', { token: tokenFor(fx.viewer) });
  assert.equal(status, 200);
  assert.ok(Array.isArray(body));
  assert.equal(body.length, 1);

  const item = body[0];
  assert.equal(String(item.requestId), String(fx.req1._id));
  assert.equal(String(item.currentGroup._id), String(fx.gA._id));
  assert.equal(item.currentGroup.groupNumber, fx.gA.groupNumber);
  assert.ok(item.desiredGroups.some((g) => String(g._id) === String(fx.gB._id)));

  const codes = item.schedule.items.map((i) => i.courseCode).sort();
  assert.deepEqual(codes, [fx.cA.code, fx.cB.code].sort());
  const first = item.schedule.items.find((i) => i.courseCode === fx.cA.code);
  assert.equal(first.courseName, fx.cA.name);
  const lecture = first.sections.lecture;
  assert.equal(lecture.type, 'lecture');
  assert.equal(lecture.meetings[0].day, 'SAT');
  assert.equal(lecture.meetings[0].startTime, '08:30');
  assert.equal(lecture.meetings[0].endTime, '10:00');
  assert.equal(lecture.meetings[0].room, 'LAB-101');

  // Req 36: the requester must be unidentifiable.
  assert.ok(!raw.includes(String(fx.r1._id)), 'requester user id leaked');
  assert.ok(!raw.includes(fx.r1.email), 'requester email leaked');
  assert.ok(!raw.includes(fx.r1.fullName), 'requester name leaked');
  assert.ok(!raw.includes(fx.r1.studentId), 'requester student id leaked');
  assert.ok(!raw.includes('requester'), 'a requester* field name leaked');
  assert.ok(!raw.includes('studentId'), 'a studentId field name leaked');
});

test('36: excludes other signatures, other terms, other groups and my own request', async () => {
  const { body } = await api('/swap-requests/eligible', { token: tokenFor(fx.viewer) });
  const ids = body.map((r) => String(r.requestId));
  assert.ok(ids.includes(String(fx.req1._id)), 'the matching request must be visible');
  assert.ok(!ids.includes(String(fx.req2._id)), 'my group is not among their desired groups');
  assert.ok(!ids.includes(String(fx.req3._id)), 'different course signature');
  assert.ok(!ids.includes(String(fx.req4._id)), 'different term');
  assert.ok(!ids.includes(String(fx.req7._id)), 'my own request');
});

test('36: excludes requests whose requester schedule is no longer processed', async () => {
  const { body } = await api('/swap-requests/eligible', { token: tokenFor(fx.viewer) });
  assert.ok(!body.some((r) => String(r.requestId) === String(fx.req5._id)));
});

test('36: returns an empty list without a processed standard schedule', async () => {
  const draft = await api('/swap-requests/eligible', { token: tokenFor(fx.viewerDraft) });
  assert.equal(draft.status, 200);
  assert.deepEqual(draft.body, []);

  const none = await api('/swap-requests/eligible', { token: tokenFor(fx.viewerNoSchedule) });
  assert.equal(none.status, 200);
  assert.deepEqual(none.body, []);
});

test('guards: advising student and staff advisor get 403', async () => {
  const advising = await api('/swap-requests/eligible', { token: tokenFor(fx.advisingViewer) });
  assert.equal(advising.status, 403);
  assert.ok(advising.body.message);

  const advisingMine = await api('/swap-requests/mine', { token: tokenFor(fx.advisingViewer) });
  assert.equal(advisingMine.status, 403);

  const advisor = await api('/swap-requests/eligible', { token: tokenFor(fx.advisor) });
  assert.equal(advisor.status, 403);
  assert.ok(advisor.body.message);
});

test('38: mine shows submitter and completer entries without the other student identity', async () => {
  const { status, body, raw } = await api('/swap-requests/mine', { token: tokenFor(fx.viewer) });
  assert.equal(status, 200);
  assert.equal(body.length, 2);

  const submitted = body.find((r) => String(r.requestId) === String(fx.req7._id));
  assert.equal(submitted.role, 'submitter');
  assert.equal(submitted.status, E.SWAP_STATUS.OPEN);
  assert.equal(String(submitted.currentGroup._id), String(fx.gB._id));
  assert.deepEqual(
    submitted.desiredGroups.map((g) => String(g._id)).sort(),
    [String(fx.gB._id), String(fx.gC._id)].sort(),
  );
  assert.equal(submitted.previousGroup, null);
  assert.equal(submitted.newGroup, null);

  const completed = body.find((r) => String(r.requestId) === String(fx.req8._id));
  assert.equal(completed.role, 'completer');
  assert.equal(completed.status, E.SWAP_STATUS.COMPLETED);
  assert.equal(String(completed.previousGroup._id), String(fx.gB._id)); // my group before the swap
  assert.equal(String(completed.newGroup._id), String(fx.gA._id)); // requester's group I moved into

  // The requester of the completed swap must stay anonymous.
  assert.ok(!raw.includes(String(fx.r1._id)), 'other student user id leaked');
  assert.ok(!raw.includes(fx.r1.email), 'other student email leaked');
  assert.ok(!raw.includes(fx.r1.fullName), 'other student name leaked');
  assert.ok(!raw.includes(fx.r1.studentId), 'other student id leaked');
  assert.ok(!raw.includes('requester'), 'a requester* field name leaked');
});

test('38: status filter and invalid status', async () => {
  const open = await api('/swap-requests/mine?status=open', { token: tokenFor(fx.viewer) });
  assert.equal(open.status, 200);
  assert.equal(open.body.length, 1);
  assert.equal(String(open.body[0].requestId), String(fx.req7._id));

  const completed = await api('/swap-requests/mine?status=completed', { token: tokenFor(fx.viewer) });
  assert.equal(completed.status, 200);
  assert.equal(completed.body.length, 1);
  assert.equal(String(completed.body[0].requestId), String(fx.req8._id));

  const bad = await api('/swap-requests/mine?status=nope', { token: tokenFor(fx.viewer) });
  assert.equal(bad.status, 400);
  assert.ok(bad.body.message);
});

test('lazy expiry: stale open requests are persisted as expired before reads', async () => {
  // r4 has no open request in T1, so the one-open-per-student index allows this.
  const staleOther = await makeRequest({
    term: fx.T1._id,
    requester: fx.r4._id,
    requesterStudentId: fx.r4.studentId,
    requesterSchedule: (await Schedule.findOne({ student: fx.r4._id }))._id,
    currentGroup: fx.gD._id,
    desiredGroups: [fx.gB._id], // everything visible except the past expiry
    courseSignature: fx.sigA,
    expiresAt: inHours(-1),
  });
  // My open request (req7) becomes stale — a second open one for the viewer would
  // violate the same index, so mutate instead of creating.
  await SwapRequest.updateOne({ _id: fx.req7._id }, { $set: { expiresAt: inHours(-1) } });

  const eligible = await api('/swap-requests/eligible', { token: tokenFor(fx.viewer) });
  assert.equal(eligible.status, 200);
  assert.ok(!eligible.body.some((r) => String(r.requestId) === String(staleOther._id)));
  const persistedOther = await SwapRequest.findById(staleOther._id);
  assert.equal(persistedOther.status, E.SWAP_STATUS.EXPIRED);
  assert.ok(persistedOther.expiredAt instanceof Date);

  const mine = await api('/swap-requests/mine', { token: tokenFor(fx.viewer) });
  assert.equal(mine.status, 200);
  const mineStale = mine.body.find((r) => String(r.requestId) === String(fx.req7._id));
  assert.ok(mineStale, 'my expired request is still listed, with a truthful status');
  assert.equal(mineStale.status, E.SWAP_STATUS.EXPIRED);
  const persistedMine = await SwapRequest.findById(fx.req7._id);
  assert.equal(persistedMine.status, E.SWAP_STATUS.EXPIRED);
});
