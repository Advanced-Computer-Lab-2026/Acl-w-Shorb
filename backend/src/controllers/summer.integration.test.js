// Summer course registration (Sprint 3 extra feature), end to end through the API on the developer's own
// usms_<name> database. Fixtures use a far-away academic year and are removed afterwards.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import app from '../app.js';
import {
  AcademicTerm, Course, CourseAttempt, CourseOffering, Instructor, Notification, Schedule, ScheduleActivity, ScheduleGroup, Section, Staff, Student,
  SummerOffering, SummerRegistration, WalletTransaction,
} from '../models/index.js';
import { setGatewayClientForTests } from '../services/paymentGatewayService.js';
import { setAcademicYearForTests } from '../services/summerYear.js';
import { assignStudentsToGroup, groupCandidates, saveTemplateAndSyncSchedules } from '../services/scheduleAssignmentService.js';
import { loadTemplate } from '../services/scheduleGroupService.js';
import { swapBlockedReason } from '../services/swapRequestService.js';
import { api, connectDb, disconnectDb, startTestServer, stopTestServer, tokenFor } from './swapRequestTestUtils.js';

const RUN = Math.random().toString(36).slice(2, 7).replace(/\d/g, 'q');
const created = { users: [], terms: [], courses: [], attempts: [] };
let seq = 0;
// Five digits, never the same twice in a run (course codes and student IDs are unique).
let lastNum = 10000 + Math.floor(Math.random() * 80000);
const num = () => { lastNum += 1; return String(lastNum); };
let term; let admin; const C = {};

async function makeCourse(key, { creditHours = 4, seasons = ['spring', 'summer'], prerequisites = [], major = 'CS' } = {}) {
  const doc = await Course.create({
    code: `CSEN ${num()}`, name: `QA Summer ${key} ${RUN}`, creditHours, contactHours: { lecture: 2, tutorial: 2, lab: 0 },
    courseType: 'core', placements: [{ major, semester: 6 }], offeringSeasons: seasons, prerequisites,
  });
  created.courses.push(doc._id);
  C[key] = doc;
  return doc;
}

async function makeStudent(over = {}) {
  seq += 1;
  const doc = await Student.create({
    fullName: `QA Summer ${RUN} ${seq}`, email: `qasum${RUN}${seq}@student.guc.edu.eg`, passwordHash: 'test-only-hash',
    studentId: `97-${num()}`, studentType: E.STUDENT_TYPES.NORMAL, major: 'CS', currentSemester: 6, gpa: 2.0,
    academicStanding: 'good', walletBalance: 0, ...over,
  });
  created.users.push(doc._id);
  return doc;
}

async function passed(student, course) {
  const doc = await CourseAttempt.create({
    student: student._id, course: course._id, courseCode: course.code, creditHours: course.creditHours,
    academicYear: '2024/2025', season: 'winter', result: 'passed', grade: { numeric: 2.0, letter: 'B' },
  });
  created.attempts.push(doc._id);
}

const as = (user) => tokenFor(user);
const get = (user, path) => api(path, { token: as(user) });
const post = (user, path, json = {}) => api(path, { token: as(user), method: 'POST', json });
// Every summer course needs a doctor and a TA: these two are used unless a test passes its own.
let staff;
const staffIds = async () => { staff ??= [await instructor('doctor', 'any'), await instructor('ta', 'anyta')].map((i) => String(i._id)); return staff; };
const open = async (json) => post(admin, '/summer/admin/offerings', { termId: String(term._id), instructors: await staffIds(), ...json });

before(async () => {
  await connectDb();
  if (!mongoose.connection.name.startsWith('usms_')) throw new Error('Use your own usms_<name> database for tests.');
  await startTestServer(app);
  await SummerRegistration.syncIndexes();
  await SummerOffering.syncIndexes();
  const year = 2100 + Math.floor(Math.random() * 800);
  const now = Date.now();
  const { insertedId } = await AcademicTerm.collection.insertOne({
    academicYear: `${year}/${year + 1}`, season: 'summer', name: `Summer ${year}/${year + 1}`,
    termStart: new Date(now + 10 * 864e5), teachingStart: new Date(now + 12 * 864e5), teachingEnd: new Date(now + 40 * 864e5),
    termEnd: new Date(now + 50 * 864e5), advisingDeadline: new Date(now + 11 * 864e5), swapDeadline: new Date(now + 20 * 864e5),
    timezone: 'Africa/Cairo', isCurrent: false,
  });
  created.terms.push(insertedId);
  term = await AcademicTerm.findById(insertedId);
  setAcademicYearForTests(term.academicYear);
  seq += 1;
  admin = await Staff.create({ fullName: `QA Admin ${RUN}`, email: `qasumadmin${RUN}@guc.edu.eg`, passwordHash: 'test-only-hash', role: E.ROLES.ADMINISTRATOR });
  created.users.push(admin._id);
  await makeCourse('PRE', { seasons: ['winter'] });
  await makeCourse('A', { creditHours: 4, prerequisites: [C.PRE._id] });
  await makeCourse('B', { creditHours: 6 });
  await makeCourse('BIG', { creditHours: 8 });
  await makeCourse('NOSUMMER', { seasons: ['spring'] });
  await makeCourse('DMET', { major: 'DMET' });
});

after(async () => {
  setGatewayClientForTests(null);
  setAcademicYearForTests(null);
  try {
    const regs = await SummerRegistration.find({ term: { $in: created.terms } }).select('_id').lean();
    await WalletTransaction.deleteMany({ summerRegistration: { $in: regs.map((r) => r._id) } });
    await Notification.deleteMany({ recipient: { $in: created.users } });
    // The "course full" notice also goes to the real Administrators of the database.
    const offerings = await SummerOffering.find({ term: { $in: created.terms } }).distinct('_id');
    await Notification.deleteMany({ 'entity.id': { $in: offerings } });
    await SummerRegistration.deleteMany({ term: { $in: created.terms } });
    await SummerOffering.deleteMany({ term: { $in: created.terms } });
    await Section.collection.deleteMany({ term: { $in: created.terms } }); // skips the assigned-students guard
    await Instructor.deleteMany({ email: new RegExp(`^qasum${RUN}`) });
    await CourseOffering.deleteMany({ term: { $in: created.terms } });
    await Schedule.deleteMany({ term: { $in: created.terms } });
    await ScheduleActivity.deleteMany({ term: { $in: created.terms } }).setOptions({ allowMutation: true });
    await ScheduleGroup.deleteMany({ term: { $in: created.terms } });
    await CourseAttempt.deleteMany({ $or: [{ _id: { $in: created.attempts } }, { student: { $in: created.users } }] });
    await Course.deleteMany({ _id: { $in: created.courses } });
    await Staff.deleteMany({ _id: { $in: created.users } });
    await Student.deleteMany({ _id: { $in: created.users } });
    await AcademicTerm.deleteMany({ _id: { $in: created.terms } });
  } finally {
    await stopTestServer();
    await disconnectDb();
  }
});

test('Admin opens a summer course: price is 3000 per credit hour, the deposit half; only summer courses; one per round', async () => {
  const r = await open({ round: 1, courseId: String(C.B._id), maxStudents: 30 });
  assert.equal(r.status, 201, r.body?.message);
  assert.equal(r.body.price, 6 * 3000);
  assert.equal(r.body.deposit, 9000);
  assert.equal(r.body.seatsLeft, 30);
  assert.equal((await open({ round: 1, courseId: String(C.B._id), maxStudents: 5 })).status, 409, 'same course twice in a round');
  assert.equal((await open({ round: 2, courseId: String(C.B._id), maxStudents: 5 })).status, 201, 'the other round is fine');
  assert.equal((await open({ round: 1, courseId: String(C.NOSUMMER._id), maxStudents: 5 })).status, 409);
  assert.equal((await open({ round: 3, courseId: String(C.A._id), maxStudents: 5 })).status, 400);
  const student = await makeStudent();
  assert.equal((await post(student, '/summer/admin/offerings', { termId: String(term._id), round: 1, courseId: String(C.A._id), maxStudents: 5 })).status, 403);
});

test('Students see only the courses they can take; register with the wallet; full course notifies the Administrator', async () => {
  const a = await open({ round: 1, courseId: String(C.A._id), maxStudents: 2 });
  await open({ round: 1, courseId: String(C.DMET._id), maxStudents: 5 });
  const s1 = await makeStudent({ walletBalance: 20000 });
  const s2 = await makeStudent({ walletBalance: 6000 });
  const s3 = await makeStudent({ walletBalance: 50000 });
  const noPre = await makeStudent({ walletBalance: 50000 });
  for (const s of [s1, s2, s3]) await passed(s, C.PRE); // eslint-disable-line no-await-in-loop

  const mine = await get(s1, '/summer/mine');
  assert.equal(mine.status, 200);
  const round1 = mine.body.rounds.find((r) => r.termId === String(term._id) && r.round === 1);
  const codes = round1.offerings.map((o) => o.courseCode);
  assert.ok(codes.includes(C.A.code), 'prerequisite passed');
  assert.ok(!codes.includes(C.DMET.code), 'another major');
  assert.equal(round1.cap, 10);
  assert.equal(mine.body.walletBalance, 20000);
  const other = await get(noPre, '/summer/mine');
  assert.ok(!other.body.rounds.flatMap((r) => r.offerings).some((o) => o.courseCode === C.A.code), 'prerequisite missing: hidden');
  assert.equal((await post(noPre, '/summer/registrations', { summerOfferingId: a.body.id, method: 'wallet' })).status, 409);

  const poor = await makeStudent({ walletBalance: 100 });
  await passed(poor, C.PRE);
  assert.equal((await post(poor, '/summer/registrations', { summerOfferingId: a.body.id, method: 'wallet' })).status, 402);

  const r1 = await post(s1, '/summer/registrations', { summerOfferingId: a.body.id, method: 'wallet' });
  assert.equal(r1.status, 201, r1.body?.message);
  assert.equal(r1.body.registration.status, 'registered');
  assert.equal((await Student.findById(s1._id).lean()).walletBalance, 20000 - 6000);
  assert.equal((await post(s1, '/summer/registrations', { summerOfferingId: a.body.id, method: 'wallet' })).status, 409, 'twice');
  assert.equal((await get(s1, '/summer/mine')).body.walletBalance, 14000);

  assert.equal((await post(s2, '/summer/registrations', { summerOfferingId: a.body.id, method: 'wallet' })).status, 201);
  const full = await Notification.findOne({ recipient: admin._id, type: E.NOTIFICATION_TYPES.SUMMER_COURSE_FULL }).lean();
  assert.ok(full, 'Administrator told the course is full');
  assert.match(full.message, /2 of 2/);
  const third = await post(s3, '/summer/registrations', { summerOfferingId: a.body.id, method: 'wallet' });
  assert.equal(third.status, 409);
  assert.match(third.body.message, /full/);
  assert.equal((await Student.findById(s3._id).lean()).walletBalance, 50000, 'not charged');

  // Withdraw: the seat is freed and the deposit goes back to the wallet, once.
  const s2Registration = await SummerRegistration.findOne({ student: s2._id, summerOffering: a.body.id }).lean();
  const w = await post(s2, `/summer/registrations/${s2Registration._id}/withdraw`);
  assert.equal(w.status, 200, w.body?.message);
  assert.match(w.body.message, /EGP 6,000\.00 is back in your wallet/);
  assert.equal((await Student.findById(s2._id).lean()).walletBalance, 6000);
  assert.ok(await WalletTransaction.exists({ student: s2._id, reason: 'refund', amount: 6000, balanceAfter: 6000 }));
  assert.equal((await post(s2, `/summer/registrations/${s2Registration._id}/withdraw`)).status, 409, 'only once');
  assert.equal((await post(s1, `/summer/registrations/${s2Registration._id}/withdraw`)).status, 404, 'own registrations only');
  assert.equal((await SummerOffering.findById(a.body.id).lean()).registeredCount, 1);
  assert.equal((await post(s3, '/summer/registrations', { summerOfferingId: a.body.id, method: 'wallet' })).status, 201, 'freed seat');

  // Admin sees who registered.
  const detail = await get(admin, `/summer/admin/offerings/${a.body.id}`);
  assert.equal(detail.status, 200);
  assert.deepEqual(detail.body.registrations.map((r) => r.status).sort(), ['registered', 'registered', 'withdrawn']);
});

test('Hour cap per round: 10, 12 in the last summer (semester 8), 8 on probation', async () => {
  const big = await open({ round: 2, courseId: String(C.BIG._id), maxStudents: 10 });
  const b2 = (await SummerOffering.findOne({ term: term._id, round: 2, course: C.B._id }).lean())._id;
  const normal = await makeStudent({ walletBalance: 100000 });
  const last = await makeStudent({ walletBalance: 100000, currentSemester: 8 });
  const probation = await makeStudent({ walletBalance: 100000, academicStanding: 'probation' });
  assert.equal((await post(normal, '/summer/registrations', { summerOfferingId: big.body.id, method: 'wallet' })).status, 201); // 8 h
  const over = await post(normal, '/summer/registrations', { summerOfferingId: String(b2), method: 'wallet' }); // + 6 > 10
  assert.equal(over.status, 409);
  assert.match(over.body.message, /allows 10 credit hours/);
  assert.equal((await post(last, '/summer/registrations', { summerOfferingId: big.body.id, method: 'wallet' })).status, 201);
  const lastOver = await post(last, '/summer/registrations', { summerOfferingId: String(b2), method: 'wallet' }); // 14 > 12
  assert.match(lastOver.body.message, /allows 12 credit hours/);
  assert.equal((await post(probation, '/summer/registrations', { summerOfferingId: big.body.id, method: 'wallet' })).status, 201); // 8 = 8
  const probOver = await post(probation, '/summer/registrations', { summerOfferingId: String(b2), method: 'wallet' });
  assert.match(probOver.body.message, /allows 8 credit hours/);
  assert.equal((await get(probation, '/summer/mine')).body.rounds.find((r) => r.round === 2 && r.termId === String(term._id)).cap, 8);
});

test('Cancel refunds every deposit to the wallet; confirm makes a draft offering and the second half is paid', async () => {
  const course = await makeCourse('CANCEL', { creditHours: 2 });
  const toCancel = await open({ round: 2, courseId: String(course._id), maxStudents: 5 });
  const s = await makeStudent({ walletBalance: 10000 });
  assert.equal((await post(s, '/summer/registrations', { summerOfferingId: toCancel.body.id, method: 'wallet' })).status, 201);
  assert.equal((await Student.findById(s._id).lean()).walletBalance, 10000 - 3000);
  assert.equal((await post(admin, `/summer/admin/offerings/${toCancel.body.id}/cancel`, {})).status, 400, 'reason required');
  const cancelled = await post(admin, `/summer/admin/offerings/${toCancel.body.id}/cancel`, { reason: 'Too few students.' });
  assert.equal(cancelled.status, 200, cancelled.body?.message);
  assert.equal((await Student.findById(s._id).lean()).walletBalance, 10000, 'deposit refunded');
  assert.equal((await SummerRegistration.findOne({ student: s._id, summerOffering: toCancel.body.id }).lean()).status, 'refunded');
  assert.ok(await WalletTransaction.exists({ student: s._id, reason: 'refund', amount: 3000 }));
  assert.ok(await Notification.exists({ recipient: s._id, type: E.NOTIFICATION_TYPES.SUMMER_COURSE_CANCELLED }));

  const runs = await makeCourse('RUNS', { creditHours: 2 });
  const toRun = await open({ round: 2, courseId: String(runs._id), maxStudents: 5 });
  assert.equal((await post(admin, `/summer/admin/offerings/${toRun.body.id}/confirm`)).status, 409, 'nobody registered');
  const s2 = await makeStudent({ walletBalance: 6000 });
  const reg = await post(s2, '/summer/registrations', { summerOfferingId: toRun.body.id, method: 'wallet' });
  const confirmed = await post(admin, `/summer/admin/offerings/${toRun.body.id}/confirm`);
  assert.equal(confirmed.status, 200, confirmed.body?.message);
  assert.ok(await CourseOffering.exists({ term: term._id, course: runs._id, status: E.PUBLICATION_STATUS.DRAFT }));
  const paid = await post(s2, `/summer/registrations/${reg.body.registration.id}/pay`, { method: 'wallet' });
  assert.equal(paid.status, 200, paid.body?.message);
  assert.equal(paid.body.registration.status, 'paid');
  assert.equal((await Student.findById(s2._id).lean()).walletBalance, 0);

  // Once the course is confirmed the student stays in: no withdrawing.
  const late = await post(s2, `/summer/registrations/${reg.body.registration.id}/withdraw`);
  assert.equal(late.status, 409);
  assert.match(late.body.message, /is confirmed, so you can no longer withdraw/);
  assert.equal((await get(s2, '/summer/mine')).body.registrations[0].canWithdraw, false);
  assert.equal((await Student.findById(s2._id).lean()).walletBalance, 0, 'nothing refunded');
  assert.equal((await SummerOffering.findById(toRun.body.id).lean()).registeredCount, 1);
});

test('A student who withdraws and registers again has one row for the course', async () => {
  const course = await makeCourse('AGAIN', { creditHours: 2 });
  const o = await open({ round: 2, courseId: String(course._id), maxStudents: 5 });
  const s = await makeStudent({ walletBalance: 6000 });
  const rows = async () => (await get(s, '/summer/mine')).body.registrations.filter((r) => r.courseCode === course.code);
  const first = await post(s, '/summer/registrations', { summerOfferingId: o.body.id, method: 'wallet' });
  assert.equal((await post(s, `/summer/registrations/${first.body.registration.id}/withdraw`)).status, 200);
  const again = await post(s, '/summer/registrations', { summerOfferingId: o.body.id, method: 'wallet' });
  assert.equal(again.status, 201, again.body?.message);
  let mine = await rows();
  assert.equal(mine.length, 1, 'only the latest attempt is listed');
  assert.equal(mine[0].id, again.body.registration.id);
  assert.equal(mine[0].canWithdraw, true);
  assert.equal((await post(s, `/summer/registrations/${again.body.registration.id}/withdraw`)).status, 200);
  mine = await rows();
  assert.deepEqual(mine.map((r) => [r.id, r.status]), [[again.body.registration.id, 'withdrawn']]);
  assert.equal((await Student.findById(s._id).lean()).walletBalance, 6000, 'both deposits came back');
  assert.equal(await SummerRegistration.countDocuments({ student: s._id, summerOffering: o.body.id }), 2, 'each attempt is still kept');
});

test('After confirming, a student still owing the second half cannot withdraw either', async () => {
  const gateway = fakeGateway();
  const course = await makeCourse('LEAVE', { creditHours: 2 });
  const o = await open({ round: 2, courseId: String(course._id), maxStudents: 5 });
  const s = await makeStudent({ walletBalance: 3000 });
  const { id } = (await post(s, '/summer/registrations', { summerOfferingId: o.body.id, method: 'wallet' })).body.registration;
  assert.equal((await post(admin, `/summer/admin/offerings/${o.body.id}/confirm`)).status, 200);
  assert.equal((await get(s, '/summer/mine')).body.registrations[0].canWithdraw, false);
  const second = await post(s, `/summer/registrations/${id}/pay`, { method: 'gateway' });
  const left = await post(s, `/summer/registrations/${id}/withdraw`);
  assert.equal(left.status, 409);
  assert.equal(gateway.stateOf(second.body.checkoutUrl), 'open', 'the second-half payment stays open');
  assert.equal((await SummerRegistration.findById(id).lean()).status, 'balance_due');
});

test('Price per credit hour: set by the Administrator for each summer, fixed once it has a course', async () => {
  const price = (user, termId, pricePerHour) => api(`/summer/admin/terms/${termId}/price`, { token: as(user), method: 'PATCH', json: { pricePerHour } });
  const { _id, ...copy } = await AcademicTerm.findById(term._id).lean();
  const year = Number(term.academicYear.slice(0, 4)) + 40; // a summer far away, so it is never the one shown by default
  const { insertedId: later } = await AcademicTerm.collection.insertOne({ ...copy, academicYear: `${year}/${year + 1}`, name: `Summer ${year}/${year + 1}`, isCurrent: false });
  created.terms.push(later);
  assert.equal((await price(await makeStudent(), later, 3500)).status, 403);
  for (const bad of [0, -5, 10.5, 'abc', null]) assert.equal((await price(admin, later, bad)).status, 400, String(bad)); // eslint-disable-line no-await-in-loop
  assert.equal((await get(admin, `/summer/admin/rounds?term=${later}`)).body.term.pricePerHour, 3000, 'the usual price until it is set');
  assert.equal((await price(admin, later, 3500)).status, 200);

  const course = await makeCourse('PRICE', { creditHours: 4 });
  const options = (await get(admin, `/summer/admin/options?term=${later}`)).body;
  assert.equal(options.pricePerHour, 3500);
  assert.deepEqual(options.rounds.map((r) => r.round), [1, 2]);
  const added = await post(admin, '/summer/admin/offerings', { termId: String(later), round: 2, courseId: String(course._id), maxStudents: 5, pricePerHour: 1, instructors: await staffIds() });
  assert.equal(added.status, 201, added.body?.message);
  assert.deepEqual([added.body.round, added.body.pricePerHour, added.body.price, added.body.deposit], [2, 3500, 14000, 7000], 'a price sent with the course is ignored');
  const locked = await price(admin, later, 4000);
  assert.equal(locked.status, 409);
  assert.match(locked.body.message, /already has courses/);
  const overview = (await get(admin, `/summer/admin/rounds?term=${later}`)).body.term;
  assert.deepEqual([overview.pricePerHour, overview.priceLocked], [3500, true]);
  assert.equal((await get(admin, `/summer/admin/rounds?term=${term._id}`)).body.term.pricePerHour, 3000, 'other summers keep theirs');
});

test('Card deposit: registered only once Stripe confirms, captured inside the transaction', async () => {
  const sessions = new Map();
  let captured = 0;
  setGatewayClientForTests({
    createCheckoutSession: async (params) => {
      const id = `cs_test_${sessions.size + 1}`;
      sessions.set(id, { amount: params.line_items[0].price_data.unit_amount, state: 'open' });
      return { id, url: `https://checkout.test/${id}` };
    },
    retrieveCheckoutSession: async (id) => {
      const s = sessions.get(id);
      return {
        id, status: s.state === 'paid' ? 'complete' : s.state, amount_total: s.amount, currency: 'egp', metadata: {},
        payment_intent: s.state === 'paid' ? { id: `pi_${id}`, status: 'requires_capture' } : null,
      };
    },
    expireCheckoutSession: async (id) => { sessions.get(id).state = 'expired'; },
    capturePaymentIntent: async () => { captured += 1; },
    cancelPaymentIntent: async () => {},
  });
  const course = await makeCourse('CARD', { creditHours: 2 });
  const offering = await open({ round: 1, courseId: String(course._id), maxStudents: 5 });
  const s = await makeStudent();
  const started = await post(s, '/summer/registrations', { summerOfferingId: offering.body.id, method: 'gateway' });
  assert.equal(started.status, 201, started.body?.message);
  assert.match(started.body.checkoutUrl, /checkout\.test/);
  assert.equal((await SummerOffering.findById(offering.body.id).lean()).registeredCount, 0, 'no seat while paying');
  const pending = await post(s, `/summer/registrations/${started.body.registration.id}/confirm-payment`);
  assert.equal(pending.body.pending, true);
  sessions.get('cs_test_1').state = 'paid';
  const done = await post(s, `/summer/registrations/${started.body.registration.id}/confirm-payment`);
  assert.equal(done.status, 200, done.body?.message);
  assert.equal(done.body.registration.status, 'registered');
  assert.equal(captured, 1);
  assert.equal((await SummerOffering.findById(offering.body.id).lean()).registeredCount, 1);
});

// A card gateway whose checkouts are "paid" as soon as the test says so.
function fakeGateway() {
  const sessions = new Map();
  const log = { captured: 0, released: 0 };
  setGatewayClientForTests({
    createCheckoutSession: async (params) => {
      const id = `cs_test_${Math.random().toString(36).slice(2)}`;
      sessions.set(id, { amount: params.line_items[0].price_data.unit_amount, state: 'open' });
      return { id, url: `https://checkout.test/${id}` };
    },
    retrieveCheckoutSession: async (id) => {
      const s = sessions.get(id);
      return {
        id, status: s.state === 'paid' ? 'complete' : s.state, amount_total: s.amount, currency: 'egp', metadata: {},
        payment_intent: s.state === 'paid' ? { id: `pi_${id}`, status: 'requires_capture' } : null,
      };
    },
    expireCheckoutSession: async (id) => { sessions.get(id).state = 'expired'; },
    capturePaymentIntent: async () => { log.captured += 1; },
    cancelPaymentIntent: async () => { log.released += 1; },
  });
  const at = (url) => sessions.get(url.split('/').at(-1));
  return {
    log,
    payAll: () => sessions.forEach((s) => { if (s.state === 'open') s.state = 'paid'; }),
    pay: (url) => { at(url).state = 'paid'; },
    stateOf: (url) => at(url).state,
  };
}

test('The same course cannot be taken in both rounds of a summer', async () => {
  const course = await makeCourse('TWICE', { creditHours: 2 });
  const r1 = await open({ round: 1, courseId: String(course._id), maxStudents: 5 });
  const r2 = await open({ round: 2, courseId: String(course._id), maxStudents: 5 });
  const s = await makeStudent({ walletBalance: 20000 });
  assert.equal((await post(s, '/summer/registrations', { summerOfferingId: r1.body.id, method: 'wallet' })).status, 201);
  const again = await post(s, '/summer/registrations', { summerOfferingId: r2.body.id, method: 'wallet' });
  assert.equal(again.status, 409);
  assert.match(again.body.message, /Round 1/);
  assert.equal((await Student.findById(s._id).lean()).walletBalance, 17000, 'charged once');
  const round2 = (await get(s, '/summer/mine')).body.rounds.find((r) => r.termId === String(term._id) && r.round === 2);
  assert.ok(!round2.offerings.some((o) => o.courseCode === course.code), 'hidden in the other round');
});

test('Two card payments finishing together cannot pass the hour cap', async () => {
  const gateway = fakeGateway();
  const one = await makeCourse('CAP1', { creditHours: 6 });
  const two = await makeCourse('CAP2', { creditHours: 6 });
  const a = await open({ round: 1, courseId: String(one._id), maxStudents: 5 });
  const b = await open({ round: 1, courseId: String(two._id), maxStudents: 5 });
  const s = await makeStudent();
  const ra = await post(s, '/summer/registrations', { summerOfferingId: a.body.id, method: 'gateway' });
  const rb = await post(s, '/summer/registrations', { summerOfferingId: b.body.id, method: 'gateway' });
  gateway.payAll();
  const results = await Promise.all([ra, rb].map((r) => post(s, `/summer/registrations/${r.body.registration.id}/confirm-payment`)));
  assert.deepEqual(results.map((r) => r.body.registration?.status).sort(), ['failed', 'registered'], JSON.stringify(results.map((r) => r.body)));
  assert.equal(gateway.log.released, 1, 'the second card is released, never charged');
});

test('Two students racing for the last seat: one gets it, the other is not charged', async () => {
  const course = await makeCourse('LAST', { creditHours: 2 });
  const o = await open({ round: 1, courseId: String(course._id), maxStudents: 1 });
  const pair = [await makeStudent({ walletBalance: 3000 }), await makeStudent({ walletBalance: 3000 })];
  const res = await Promise.all(pair.map((s) => post(s, '/summer/registrations', { summerOfferingId: o.body.id, method: 'wallet' })));
  assert.deepEqual(res.map((r) => r.status).sort(), [201, 409]);
  const balances = (await Student.find({ _id: { $in: pair.map((s) => s._id) } }).lean()).map((s) => s.walletBalance).sort();
  assert.deepEqual(balances, [0, 3000]);
});

test('Cancelling a course closes a card payment still in progress and words the reason cleanly', async () => {
  fakeGateway();
  const course = await makeCourse('INPROG', { creditHours: 2 });
  const o = await open({ round: 2, courseId: String(course._id), maxStudents: 5 });
  const paying = await makeStudent();
  const registered = await makeStudent({ walletBalance: 3000 });
  const started = await post(paying, '/summer/registrations', { summerOfferingId: o.body.id, method: 'gateway' });
  assert.equal((await post(registered, '/summer/registrations', { summerOfferingId: o.body.id, method: 'wallet' })).status, 201);
  assert.equal((await post(admin, `/summer/admin/offerings/${o.body.id}/cancel`, { reason: 'Too few students' })).status, 200);
  const note = await Notification.findOne({ recipient: registered._id, type: E.NOTIFICATION_TYPES.SUMMER_COURSE_CANCELLED }).lean();
  assert.match(note.message, /will not run: Too few students\. Your deposit of EGP 3,000\.00 was refunded/);
  assert.equal((await SummerRegistration.findById(started.body.registration.id).lean()).status, 'failed', 'not left as "payment in progress"');
});

test('Confirming Round 2 adds its students\' groups to the offering Round 1 made; open courses are listed first', async () => {
  const course = await makeCourse('BOTH', { creditHours: 2, major: 'ALL' });
  const r1 = await open({ round: 1, courseId: String(course._id), maxStudents: 5 });
  const r2 = await open({ round: 2, courseId: String(course._id), maxStudents: 5 });
  const cs = await makeStudent({ walletBalance: 3000 });
  const dmet = await makeStudent({ walletBalance: 3000, major: 'DMET', currentSemester: 4 });
  assert.equal((await post(cs, '/summer/registrations', { summerOfferingId: r1.body.id, method: 'wallet' })).status, 201);
  assert.equal((await post(dmet, '/summer/registrations', { summerOfferingId: r2.body.id, method: 'wallet' })).status, 201);
  assert.equal((await post(admin, `/summer/admin/offerings/${r1.body.id}/confirm`)).status, 200);
  assert.equal((await post(admin, `/summer/admin/offerings/${r2.body.id}/confirm`)).status, 200);
  const made = await CourseOffering.findOne({ term: term._id, course: course._id }).lean();
  assert.deepEqual(made.eligibleGroups.map((g) => `${g.major}|${g.semester}`).sort(), ['CS|6', 'DMET|4']);
  // Both majors (and both rounds) attend the same classes, whatever study group a slot is tagged with.
  const base = { offering: made._id, term: term._id, course: course._id, capacity: 2 };
  const lecture = await Section.create({ ...base, type: 'lecture', groupNumber: 1, major: 'CS', semester: 6, studyGroup: 1, meetings: [{ day: 'MON', startMinute: 510, endMinute: 600, room: `QB${RUN}` }] });
  const tutorial = await Section.create({ ...base, type: 'tutorial', groupNumber: 1, major: 'DMET', semester: 4, studyGroup: 1, meetings: [{ day: 'TUE', startMinute: 510, endMinute: 600, room: `QB${RUN}` }] });
  await CourseOffering.collection.updateOne({ _id: made._id }, { $set: { status: 'published' } });
  const paid = await post(admin, `/summer/admin/offerings/${r1.body.id}/assign-classes`);
  assert.equal(paid.status, 200, paid.body?.message);
  assert.equal((await post(admin, `/summer/admin/offerings/${r2.body.id}/assign-classes`)).status, 200);
  for (const s of [cs, dmet]) {
    const reg = await SummerRegistration.findOne({ student: s._id, summerOffering: { $in: [r1.body.id, r2.body.id] } }).lean();
    assert.deepEqual([String(reg.sections.lecture), String(reg.sections.tutorial)], [String(lecture._id), String(tutorial._id)]);
  }
  assert.equal((await Section.findById(lecture._id).lean()).assignedCount, 2, 'CS and DMET in the same lecture');
  const statuses = (await get(admin, `/summer/admin/rounds?term=${term._id}`)).body.rounds[1].offerings.map((o) => o.status);
  const lastOpen = statuses.lastIndexOf('open');
  assert.ok(statuses.slice(0, lastOpen).every((s) => s === 'open'), statuses.join());
});

const dayFrom = (days) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
// A summer some academic years after the test one, with dates a real term has.
async function laterSummer(years) {
  const first = Number(term.academicYear.slice(0, 4)) + years;
  const day = (text) => new Date(`${first + 1}-${text}T00:00:00Z`);
  const { insertedId } = await AcademicTerm.collection.insertOne({
    academicYear: `${first}/${first + 1}`, season: 'summer', name: `Summer ${first}/${first + 1}`,
    termStart: day('07-07'), teachingStart: day('07-10'), teachingEnd: day('08-07'), termEnd: day('08-21'),
    advisingDeadline: day('07-12'), swapDeadline: day('07-14'), timezone: 'Africa/Cairo', isCurrent: false,
  });
  created.terms.push(insertedId);
  return AcademicTerm.findById(insertedId).lean();
}
const instructor = (kind, name) => Instructor.create({ fullName: `QA ${name} ${RUN}`, email: `qasum${RUN}${name}@guc.edu.eg`, kind });

test('Each round has its own deadline: Round 1 before the term starts, Round 2 after Round 1; it blocks registration', async () => {
  const later = await laterSummer(1);
  const year = later.academicYear.slice(5);
  const path = (round) => `/summer/admin/terms/${later._id}/rounds/${round}`;
  const patch = (user, round, deadline) => api(path(round), { token: as(user), method: 'PATCH', json: { deadline } });
  const coordinator = await Staff.create({ fullName: `QA Coord ${RUN}`, email: `qasumcoord${RUN}@guc.edu.eg`, passwordHash: 'x', role: E.ROLES.COORDINATOR });
  created.users.push(coordinator._id);
  assert.equal((await get(coordinator, `/summer/admin/rounds?term=${term._id}`)).status, 200, 'Coordinator can look');
  assert.equal((await patch(coordinator, 1, `${year}-06-15`)).status, 403, 'only the Administrator changes it');
  assert.equal((await patch(admin, 1, `${year}-07-07`)).status, 400, 'the day the term starts is too late');
  assert.equal((await patch(admin, 1, dayFrom(-2))).status, 400, 'in the past');
  assert.equal((await patch(admin, 1, 'soon')).status, 400);
  assert.equal((await patch(admin, 1, `${year}-02-31`)).status, 400);
  const yearBefore = await patch(admin, 1, `${year - 1}-12-31`);
  assert.equal(yearBefore.status, 400);
  assert.equal(yearBefore.body.message, `Summer ${year} deadlines must be in ${year}.`);
  assert.equal((await patch(admin, 1, `${year}-06-15`)).status, 200);
  assert.equal((await patch(admin, 2, `${year}-06-15`)).status, 400, 'Round 2 closes after Round 1');
  assert.equal((await patch(admin, 2, `${year}-08-20`)).status, 400, 'after teaching ends');
  const second = await patch(admin, 2, `${year}-07-20`);
  assert.equal(second.status, 200, second.body?.message);
  assert.equal(second.body.deadlineDay, `${year}-07-20`);

  const course = await makeCourse('DEADLINE', { creditHours: 2 });
  const o = await open({ round: 1, courseId: String(course._id), maxStudents: 5 });
  const late = await makeStudent({ walletBalance: 3000 });
  const gateway = fakeGateway();
  const inTime = await makeStudent();
  const started = await post(inTime, '/summer/registrations', { summerOfferingId: o.body.id, method: 'gateway' });
  gateway.payAll();
  const wait = new Date(Date.now() - 1000);
  await AcademicTerm.collection.updateOne({ _id: term._id }, { $set: { 'summerDeadlines.round1': new Date(Date.now() - 2 * 864e5) } });
  const refused = await post(late, '/summer/registrations', { summerOfferingId: o.body.id, method: 'wallet' });
  assert.equal(refused.status, 409);
  assert.match(refused.body.message, /Round 1 registration closed on/);
  assert.equal((await open({ round: 1, courseId: String(C.DMET._id), maxStudents: 5 })).status, 409, 'no new course after the deadline');
  // Paid on Stripe before the deadline, back on the site after it: still registered.
  await SummerRegistration.collection.updateOne({ _id: new mongoose.Types.ObjectId(started.body.registration.id) }, { $set: { createdAt: new Date(wait - 3 * 864e5) } });
  assert.equal((await post(inTime, `/summer/registrations/${started.body.registration.id}/confirm-payment`)).body.registration.status, 'registered');
  // After the deadline the student can no longer withdraw.
  const stay = await post(inTime, `/summer/registrations/${started.body.registration.id}/withdraw`);
  assert.equal(stay.status, 409);
  assert.match(stay.body.message, /Round 1 registration has closed, so you can no longer withdraw/);
  assert.equal((await get(inTime, '/summer/mine')).body.registrations[0].canWithdraw, false);
  await AcademicTerm.collection.updateOne({ _id: term._id }, { $unset: { summerDeadlines: '' } });
});

test('Registration of one course can be closed early and opened again', async () => {
  const course = await makeCourse('CLOSE', { creditHours: 2 });
  const o = await open({ round: 1, courseId: String(course._id), maxStudents: 5 });
  const s = await makeStudent({ walletBalance: 3000 });
  assert.equal((await post(admin, `/summer/admin/offerings/${o.body.id}/registration`, {})).status, 400);
  const closed = await post(admin, `/summer/admin/offerings/${o.body.id}/registration`, { open: false });
  assert.equal(closed.body.registrationOpen, false);
  assert.ok(!(await get(s, '/summer/mine')).body.rounds.flatMap((r) => r.offerings).some((x) => x.id === o.body.id), 'hidden from students');
  assert.match((await post(s, '/summer/registrations', { summerOfferingId: o.body.id, method: 'wallet' })).body.message, /is closed/);
  assert.equal((await post(admin, `/summer/admin/offerings/${o.body.id}/registration`, { open: true })).body.registrationOpen, true);
  assert.equal((await post(s, '/summer/registrations', { summerOfferingId: o.body.id, method: 'wallet' })).status, 201);
});

test('Seats change at any time but never below the registered students, counting those still paying', async () => {
  fakeGateway();
  const course = await makeCourse('SEATS', { creditHours: 2 });
  const o = await open({ round: 1, courseId: String(course._id), maxStudents: 5 });
  const edit = (json) => api(`/summer/admin/offerings/${o.body.id}`, { token: as(admin), method: 'PATCH', json });
  const paid = await makeStudent({ walletBalance: 3000 });
  const paying = await makeStudent();
  assert.equal((await post(paid, '/summer/registrations', { summerOfferingId: o.body.id, method: 'wallet' })).status, 201);
  assert.equal((await post(paying, '/summer/registrations', { summerOfferingId: o.body.id, method: 'gateway' })).status, 201);
  const low = await edit({ maxStudents: 1 });
  assert.equal(low.status, 409);
  assert.match(low.body.message, /^1 student has registered and 1 is still paying the deposit, so the maximum cannot be lower than 2\./);
  assert.equal((await edit({ maxStudents: 2 })).body.maxStudents, 2);
  assert.equal((await edit({ maxStudents: 0 })).status, 400);
  const noStaff = await edit({ instructors: [] });
  assert.equal(noStaff.status, 400);
  assert.equal(noStaff.body.message, 'Choose at least one doctor and one TA.');
  assert.equal((await post(admin, `/summer/admin/offerings/${o.body.id}/confirm`)).status, 200);
  assert.equal((await edit({ maxStudents: 9 })).body.maxStudents, 9, 'after confirming too');
  assert.equal((await edit({ instructors: [] })).status, 409, 'staff then belong to the course offering');
});

test('Doctors and TAs: the ones who already teach the course are listed; they follow the course to its offering', async () => {
  const course = await makeCourse('STAFF', { creditHours: 2 });
  const doctor = await instructor('doctor', 'doc');
  const ta = await instructor('ta', 'ta');
  const everyone = await get(admin, `/summer/admin/courses/${course._id}/instructors`);
  assert.equal(everyone.body.doctors.everyone, true, 'nobody taught it yet: all doctors');
  const otherTerm = await AcademicTerm.findOne({ _id: { $ne: term._id } }).select('_id').lean();
  const past = await CourseOffering.create({ term: otherTerm._id, course: course._id, courseCode: course.code, instructors: [{ instructorId: doctor._id, kind: 'doctor', fullName: doctor.fullName, email: doctor.email }] });
  try {
    const own = (await get(admin, `/summer/admin/courses/${course._id}/instructors`)).body;
    assert.deepEqual(own.doctors.people.map((p) => p.id), [String(doctor._id)]);
    assert.equal(own.tas.everyone, true);
  } finally { await CourseOffering.deleteOne({ _id: past._id }); }
  assert.equal((await open({ round: 1, courseId: String(course._id), maxStudents: 5, instructors: [String(admin._id)] })).status, 400, 'not a doctor or TA');
  const none = await open({ round: 1, courseId: String(course._id), maxStudents: 5, instructors: [] });
  assert.equal(none.status, 400);
  assert.equal(none.body.message, 'Choose at least one doctor and one TA.');
  assert.equal((await open({ round: 1, courseId: String(course._id), maxStudents: 5, instructors: [String(doctor._id)] })).body.message, 'Choose at least one TA.');
  const o = await open({ round: 1, courseId: String(course._id), maxStudents: 5, instructors: [String(doctor._id), String(ta._id)] });
  assert.deepEqual(o.body.instructors.map((i) => i.kind), ['doctor', 'ta']);
  const s = await makeStudent({ walletBalance: 3000 });
  await post(s, '/summer/registrations', { summerOfferingId: o.body.id, method: 'wallet' });
  assert.equal((await post(admin, `/summer/admin/offerings/${o.body.id}/confirm`)).status, 200);
  assert.equal((await CourseOffering.findOne({ term: term._id, course: course._id }).lean()).instructors.length, 2);
});

test('After confirming: reminders, classes for students who paid (second half due or not), and cancelling refunds everything and frees the seats', async () => {
  const course = await makeCourse('CLASSES', { creditHours: 2 });
  const doctor = await instructor('doctor', 'doc2');
  const ta = await instructor('ta', 'ta2');
  const o = await open({ round: 2, courseId: String(course._id), maxStudents: 5, instructors: [String(doctor._id), String(ta._id)] });
  const [full, half] = [await makeStudent({ walletBalance: 6000 }), await makeStudent({ walletBalance: 6000 })];
  const regs = [];
  for (const s of [full, half]) regs.push((await post(s, '/summer/registrations', { summerOfferingId: o.body.id, method: 'wallet' })).body.registration.id); // eslint-disable-line no-await-in-loop
  const at = (action) => `/summer/admin/offerings/${o.body.id}/${action}`;
  assert.equal((await post(admin, at('remind'))).status, 409, 'nothing due yet');
  assert.equal((await post(admin, at('confirm'))).status, 200);
  assert.equal((await post(full, `/summer/registrations/${regs[0]}/pay`, { method: 'wallet' })).status, 200);
  assert.equal((await post(admin, at('remind'))).body.reminded, 1);
  assert.equal((await post(admin, at('remind'))).status, 409, 'once a day');
  assert.ok(await Notification.exists({ recipient: half._id, type: E.NOTIFICATION_TYPES.SUMMER_BALANCE_REMINDER }));

  assert.equal((await post(admin, at('assign-classes'))).status, 409, 'offering not published');
  const made = await CourseOffering.findOne({ term: term._id, course: course._id });
  const base = { offering: made._id, term: term._id, course: course._id, capacity: 2 };
  const meet = (day, startMinute) => [{ day, startMinute, endMinute: startMinute + 90, room: `QA${RUN}` }];
  const lecture = await Section.create({ ...base, type: 'lecture', groupNumber: 1, meetings: meet('SAT', 495) });
  await Section.create({ ...base, type: 'tutorial', groupNumber: 1, meetings: meet('SAT', 495) }); // clashes with the lecture
  // Tagged for another major: in summer the tag does not matter.
  const good = await Section.create({ ...base, type: 'tutorial', groupNumber: 2, meetings: meet('SUN', 495), major: 'DMET', semester: 4, studyGroup: 1 });
  await CourseOffering.collection.updateOne({ _id: made._id }, { $set: { status: 'published' } });
  const assigned = await post(admin, at('assign-classes'));
  assert.equal(assigned.status, 200, assigned.body?.message);
  assert.equal(assigned.body.assigned, 2, 'the fully paid student and the one who still owes the second half');
  const reg = await SummerRegistration.findById(regs[0]).lean();
  assert.equal(String(reg.sections.lecture), String(lecture._id));
  assert.equal(String(reg.sections.tutorial), String(good._id), 'the tutorial that does not clash');
  assert.equal((await Section.findById(good._id).lean()).assignedCount, 2);
  const mine = (await get(full, '/summer/mine')).body.registrations.find((r) => r.id === regs[0]);
  assert.deepEqual(mine.classes.map((c) => c.type), ['lecture', 'tutorial']);
  assert.equal((await post(full, `/summer/registrations/${regs[0]}/withdraw`)).status, 409, 'confirmed: no withdrawing');
  assert.equal((await post(admin, at('assign-classes'))).status, 409, 'everyone has classes');
  const owes = await SummerRegistration.findById(regs[1]).lean();
  assert.equal(owes.status, 'balance_due');
  assert.equal(String(owes.sections.tutorial), String(good._id));
  assert.equal((await post(half, `/summer/registrations/${regs[1]}/pay`, { method: 'wallet' })).status, 200);
  assert.equal(String((await SummerRegistration.findById(regs[1]).lean()).sections.tutorial), String(good._id), 'paying keeps the classes');

  const cancelled = await post(admin, at('cancel'), { reason: 'The doctor is away.' });
  assert.equal(cancelled.status, 200, cancelled.body?.message);
  assert.equal(cancelled.body.refunded, 2);
  for (const s of [full, half]) assert.equal((await Student.findById(s._id).lean()).walletBalance, 6000, 'both halves refunded'); // eslint-disable-line no-await-in-loop
  assert.equal((await Section.findById(good._id).lean()).assignedCount, 0, 'seat released');
  assert.equal((await CourseOffering.findById(made._id).lean()).status, 'draft', 'the unused course offering is unpublished');
  assert.match(cancelled.body.message, /back to draft/);
});

test('A later summer can be prepared, but students register only for the summer of their own academic year', async () => {
  const later = await laterSummer(2);
  const mine = term.academicYear.slice(5);
  const course = await makeCourse('LATER', { creditHours: 2 });
  const o = await open({ termId: String(later._id), round: 1, courseId: String(course._id), maxStudents: 5 });
  assert.equal(o.status, 201, o.body?.message);
  const view = (await get(admin, `/summer/admin/rounds?term=${later._id}`)).body;
  assert.equal(view.term.name, `Summer ${later.academicYear.slice(5)}`);
  assert.equal(view.term.upcoming, true);
  assert.ok(view.terms.some((t) => t.name === `Summer ${mine}`), 'every summer can be chosen');
  assert.equal((await get(admin, `/summer/admin/rounds?term=${term._id}`)).body.term.upcoming, false);

  const s = await makeStudent({ walletBalance: 5000 });
  const page = (await get(s, '/summer/mine')).body;
  assert.equal(page.summer, `Summer ${mine}`);
  assert.ok(page.rounds.every((r) => r.termId === String(term._id)), 'only their own summer is listed');
  const refused = await post(s, '/summer/registrations', { summerOfferingId: o.body.id, method: 'wallet' });
  assert.equal(refused.status, 409);
  assert.match(refused.body.message, new RegExp(`You can only register for Summer ${mine}`));
  assert.equal((await Student.findById(s._id).lean()).walletBalance, 5000, 'not charged');

  setAcademicYearForTests(later.academicYear); // that academic year starts
  try {
    assert.equal((await post(s, '/summer/registrations', { summerOfferingId: o.body.id, method: 'wallet' })).status, 201);
  } finally { setAcademicYearForTests(term.academicYear); }
});

test('When a course fills up, students who have not paid can no longer pay; the last seat can also be taken by card', async () => {
  const gateway = fakeGateway();
  for (const method of ['wallet', 'gateway']) { // how the last seat is paid for
    const course = await makeCourse(`FILL${method}`, { creditHours: 2 }); // eslint-disable-line no-await-in-loop
    const o = await open({ round: 1, courseId: String(course._id), maxStudents: 1 }); // eslint-disable-line no-await-in-loop
    const [unpaid, buyer] = [await makeStudent(), await makeStudent({ walletBalance: 3000 })]; // eslint-disable-line no-await-in-loop
    const started = await post(unpaid, '/summer/registrations', { summerOfferingId: o.body.id, method: 'gateway' }); // eslint-disable-line no-await-in-loop
    assert.equal(started.status, 201, started.body?.message);
    const bought = await post(buyer, '/summer/registrations', { summerOfferingId: o.body.id, method }); // eslint-disable-line no-await-in-loop
    assert.equal(bought.status, 201, bought.body?.message);
    if (method === 'gateway') {
      gateway.pay(bought.body.checkoutUrl);
      const done = await post(buyer, `/summer/registrations/${bought.body.registration.id}/confirm-payment`); // eslint-disable-line no-await-in-loop
      assert.equal(done.body.registration.status, 'registered');
    }
    assert.equal(gateway.stateOf(started.body.checkoutUrl), 'expired', 'the payment page is closed');
    const back = await post(unpaid, `/summer/registrations/${started.body.registration.id}/confirm-payment`, { cancelled: true }); // eslint-disable-line no-await-in-loop
    assert.equal(back.body.registration.status, 'failed');
    assert.match(back.body.error, /Course limit reached: .* is full\. Nothing was charged\./);
    const row = (await get(unpaid, '/summer/mine')).body.rounds.flatMap((r) => r.offerings).find((x) => x.id === o.body.id); // eslint-disable-line no-await-in-loop
    assert.equal(row.seatsLeft, 0);
    assert.equal(row.myRegistration, null);
    const again = await post(unpaid, '/summer/registrations', { summerOfferingId: o.body.id, method: 'gateway' }); // eslint-disable-line no-await-in-loop
    assert.equal(again.status, 409);
    assert.match(again.body.message, /^Course limit reached/);
  }
});

test('Cancelling refunds the deposit, or both halves once paid, and closes a second half in progress; not once summer starts', async () => {
  const gateway = fakeGateway();
  const course = await makeCourse('REFUND', { creditHours: 2 });
  const o = await open({ round: 2, courseId: String(course._id), maxStudents: 5 });
  const [inFull, paying, depositOnly] = [await makeStudent({ walletBalance: 6000 }), await makeStudent({ walletBalance: 3000 }), await makeStudent({ walletBalance: 3000 })];
  const ids = [];
  for (const s of [inFull, paying, depositOnly]) ids.push((await post(s, '/summer/registrations', { summerOfferingId: o.body.id, method: 'wallet' })).body.registration.id); // eslint-disable-line no-await-in-loop
  assert.equal((await post(inFull, `/summer/registrations/${ids[0]}/pay`, { method: 'wallet' })).status, 409, 'the second half only once confirmed');
  assert.equal((await post(admin, `/summer/admin/offerings/${o.body.id}/confirm`)).status, 200);
  assert.equal((await post(inFull, `/summer/registrations/${ids[0]}/pay`, { method: 'wallet' })).status, 200);
  const second = await post(paying, `/summer/registrations/${ids[1]}/pay`, { method: 'gateway' });
  assert.match(second.body.checkoutUrl, /checkout\.test/);

  // The summer term has started: too late.
  const { termStart } = await AcademicTerm.findById(term._id).lean();
  await AcademicTerm.collection.updateOne({ _id: term._id }, { $set: { termStart: new Date(Date.now() - 864e5) } });
  const late = await post(admin, `/summer/admin/offerings/${o.body.id}/cancel`, { reason: 'Too late' });
  const detail = (await get(admin, `/summer/admin/offerings/${o.body.id}`)).body;
  await AcademicTerm.collection.updateOne({ _id: term._id }, { $set: { termStart } });
  assert.equal(late.status, 409);
  assert.match(late.body.message, /has started, so .* can no longer be cancelled/);
  assert.equal(detail.summerStarted, true);

  assert.equal((await post(admin, `/summer/admin/offerings/${o.body.id}/cancel`, { reason: 'The doctor is away' })).status, 200);
  const balances = [];
  for (const s of [inFull, paying, depositOnly]) balances.push((await Student.findById(s._id).lean()).walletBalance); // eslint-disable-line no-await-in-loop
  assert.deepEqual(balances, [6000, 3000, 3000], 'full price, deposit, deposit');
  assert.equal(gateway.stateOf(second.body.checkoutUrl), 'expired', 'the second payment page is closed');
  const back = await post(paying, `/summer/registrations/${ids[1]}/confirm-payment`);
  assert.equal(back.body.registration.status, 'refunded');
  assert.match(back.body.error, /was cancelled\. Nothing was charged\./);
  assert.equal((await post(depositOnly, `/summer/registrations/${ids[2]}/pay`, { method: 'wallet' })).status, 409, 'nothing more to pay');
  const notice = async (s) => (await Notification.findOne({ recipient: s._id, type: E.NOTIFICATION_TYPES.SUMMER_COURSE_CANCELLED }).lean()).message;
  assert.match(await notice(inFull), /The full EGP 6,000\.00 was refunded/);
  assert.match(await notice(paying), /Your deposit of EGP 3,000\.00 was refunded/);
});

test('A course passed in summer is left out of the group schedule assigned afterwards, seat and swaps included', async () => {
  const inSummer = await makeCourse('RESULT', { creditHours: 4 });
  const other = await makeCourse('OTHER', { creditHours: 3 });
  const [passer, failer] = [await makeStudent(), await makeStudent()];
  // Results are not entered in the app: they come from the database.
  const result = async (s, value) => created.attempts.push((await CourseAttempt.create({
    student: s._id, course: inSummer._id, courseCode: inSummer.code, creditHours: 4, academicYear: term.academicYear, season: 'summer',
    result: value, grade: { letter: value === 'passed' ? 'P' : 'F' }, countsInGpa: false,
  }))._id);

  // The next winter: one study group with two tutorials of both courses.
  const year = Number(term.academicYear.slice(0, 4)) + 1;
  const now = Date.now();
  const { insertedId: winterId } = await AcademicTerm.collection.insertOne({
    academicYear: `${year}/${year + 1}`, season: 'winter', name: `Winter ${year}/${year + 1}`,
    termStart: new Date(now - 5 * 864e5), teachingStart: new Date(now - 3 * 864e5), teachingEnd: new Date(now + 80 * 864e5),
    termEnd: new Date(now + 90 * 864e5), advisingDeadline: new Date(now + 864e5), swapDeadline: new Date(now + 864e5),
    timezone: 'Africa/Cairo', isCurrent: false,
  });
  created.terms.push(winterId);
  const entries = [];
  const lectures = {};
  for (const [c, course] of [inSummer, other].entries()) {
    const offering = await CourseOffering.create({ term: winterId, course: course._id, courseCode: course.code }); // eslint-disable-line no-await-in-loop
    const section = (type, groupNumber, period) => Section.create({
      offering: offering._id, term: winterId, course: course._id, type, groupNumber, capacity: 2, meetings: [{ day: 'SAT', startMinute: 495 + period * 105, endMinute: 585 + period * 105, room: `QA${c}${period}` }],
    });
    const lecture = await section('lecture', 1, c); // eslint-disable-line no-await-in-loop
    lectures[course.code] = lecture._id;
    for (const tutorialNumber of [1, 2]) {
      const tutorial = await section('tutorial', tutorialNumber, 2 + c); // eslint-disable-line no-await-in-loop
      entries.push({ course: course._id, courseCode: course.code, offering: offering._id, tutorialNumber, sections: { lecture: lecture._id, tutorial: tutorial._id } });
    }
  }
  const { _id: groupId } = await ScheduleGroup.create({ term: winterId, major: 'CS', semester: 6, groupNumber: 1, entries, status: 'published' });
  const assign = async (n, students) => assignStudentsToGroup(await loadTemplate(groupId), n, students, admin);
  const codes = async (s) => (await Schedule.findOne({ student: s._id, term: winterId }).lean()).items.map((i) => i.courseCode).sort();
  const seats = async (code) => (await Section.findById(lectures[code]).lean()).assignedCount;
  const both = [inSummer.code, other.code].sort();

  await assign(1, [failer]);
  assert.deepEqual(await codes(failer), both);

  await result(passer, 'passed');
  await result(failer, 'failed');

  // Assigned to the group: the passed course is left out and takes no seat.
  const candidate = (await groupCandidates(await loadTemplate(groupId), passer.studentId)).students[0];
  assert.deepEqual(candidate.passedCourses, [inSummer.code]);
  await assign(1, [passer]);
  assert.deepEqual(await codes(passer), [other.code]);
  assert.deepEqual(await codes(failer), both, 'a failed course stays');
  assert.deepEqual([await seats(inSummer.code), await seats(other.code)], [1, 2]);
  await assign(2, [passer]);
  assert.deepEqual(await codes(passer), [other.code], 'also after moving to another tutorial');

  // Editing the template does not put it back.
  const group = await loadTemplate(groupId);
  group.entries.filter((e) => e.courseCode === other.code && e.tutorialNumber === 2).forEach((e) => { e.sections.lecture = null; });
  assert.equal(await saveTemplateAndSyncSchedules(group, admin), 1);
  assert.deepEqual(await codes(passer), [other.code]);

  assert.match(await swapBlockedReason(passer._id, winterId), new RegExp(`^You passed ${inSummer.code} in summer, so your schedule`));
  assert.equal(await swapBlockedReason(failer._id, winterId), null);
});
