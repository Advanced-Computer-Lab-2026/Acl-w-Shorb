// Summer course registration (Sprint 3 extra feature), end to end through the API on the developer's own
// usms_<name> database. Fixtures use a far-away academic year and are removed afterwards.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import app from '../app.js';
import {
  AcademicTerm, Course, CourseAttempt, CourseOffering, Notification, Staff, Student, SummerOffering, SummerRegistration,
  WalletTransaction,
} from '../models/index.js';
import { setGatewayClientForTests } from '../services/paymentGatewayService.js';
import { api, connectDb, disconnectDb, startTestServer, stopTestServer, tokenFor } from './swapRequestTestUtils.js';

const RUN = Math.random().toString(36).slice(2, 7).replace(/\d/g, 'q');
const created = { users: [], terms: [], courses: [], attempts: [] };
let seq = 0;
const num = () => String(10000 + Math.floor(Math.random() * 89999));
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
const open = (json) => post(admin, '/summer/admin/offerings', { termId: String(term._id), ...json });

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
  try {
    const regs = await SummerRegistration.find({ term: { $in: created.terms } }).select('_id').lean();
    await WalletTransaction.deleteMany({ summerRegistration: { $in: regs.map((r) => r._id) } });
    await Notification.deleteMany({ recipient: { $in: created.users } });
    await SummerRegistration.deleteMany({ term: { $in: created.terms } });
    await SummerOffering.deleteMany({ term: { $in: created.terms } });
    await CourseOffering.deleteMany({ term: { $in: created.terms } });
    await CourseAttempt.deleteMany({ _id: { $in: created.attempts } });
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
  assert.equal(mine.body.wallet, null, 'no wallet before a registration');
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
  const withWallet = await get(s1, '/summer/mine');
  assert.equal(withWallet.body.wallet.balance, 14000);
  assert.equal(withWallet.body.wallet.transactions[0].amount, 6000);

  assert.equal((await post(s2, '/summer/registrations', { summerOfferingId: a.body.id, method: 'wallet' })).status, 201);
  const full = await Notification.findOne({ recipient: admin._id, type: E.NOTIFICATION_TYPES.SUMMER_COURSE_FULL }).lean();
  assert.ok(full, 'Administrator told the course is full');
  assert.match(full.message, /2 of 2/);
  const third = await post(s3, '/summer/registrations', { summerOfferingId: a.body.id, method: 'wallet' });
  assert.equal(third.status, 409);
  assert.match(third.body.message, /full/);
  assert.equal((await Student.findById(s3._id).lean()).walletBalance, 50000, 'not charged');

  // Withdraw: the seat is freed, the deposit is kept.
  const s2Registration = await SummerRegistration.findOne({ student: s2._id, summerOffering: a.body.id }).lean();
  const w = await post(s2, `/summer/registrations/${s2Registration._id}/withdraw`);
  assert.equal(w.status, 200, w.body?.message);
  assert.equal((await Student.findById(s2._id).lean()).walletBalance, 0);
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
  assert.equal((await post(s2, `/summer/registrations/${reg.body.registration.id}/withdraw`)).status, 409, 'decided');
  const paid = await post(s2, `/summer/registrations/${reg.body.registration.id}/pay`, { method: 'wallet' });
  assert.equal(paid.status, 200, paid.body?.message);
  assert.equal(paid.body.registration.status, 'paid');
  assert.equal((await Student.findById(s2._id).lean()).walletBalance, 0);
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
  return { log, payAll: () => sessions.forEach((s) => { if (s.state === 'open') s.state = 'paid'; }) };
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
  assert.match(note.message, /will not run: Too few students\. Your deposit/);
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
  const statuses = (await get(admin, '/summer/admin/offerings')).body.map((o) => o.status);
  const lastOpen = statuses.lastIndexOf('open');
  assert.ok(statuses.slice(0, lastOpen).every((s) => s === 'open'), statuses.join());
});
