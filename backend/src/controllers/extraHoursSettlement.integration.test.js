// R88, R90-R94, R97 end to end over HTTP with real transactions, on a throwaway database
// (acl_extra_test_<random>, dropped afterwards). Needs MONGO_URI (a replica set, e.g. Atlas).
// Run from backend/: EXTRA_HOURS_INTEGRATION=1 node --test src/controllers/extraHoursSettlement.integration.test.js
import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { once } from 'node:events';
import mongoose from 'mongoose';
import app from '../app.js';
import models, {
  AcademicTerm, Course, CourseOffering, ExtraHoursRequest, FinancialRecord, Notification, Schedule, ScheduleActivity, Section,
  Staff, Student, WalletTransaction,
} from '../models/index.js';
import { setAuthCookie } from '../utils/tokens.js';
import { unresolvedSettlementFilter } from '../services/extraHoursSettlementRules.js';
import { setGatewayClientForTests } from '../services/paymentGatewayService.js';
import createStripeFake from '../services/stripeFakeTestUtils.js';

test('R88, R90-R94, R97 extra-hours settlement', { skip: process.env.EXTRA_HOURS_INTEGRATION !== '1', timeout: 300000 }, async (t) => {
  const dbName = `acl_extra_test_${crypto.randomBytes(8).toString('hex')}`;
  await mongoose.connect(process.env.MONGO_URI, { dbName, serverSelectionTimeoutMS: 15000 });
  t.after(async () => {
    if (mongoose.connection.name !== dbName || !dbName.startsWith('acl_extra_test_')) throw new Error('Refusing to drop a non-test database');
    await mongoose.connection.dropDatabase(); await mongoose.disconnect();
  });
  await Promise.all([...new Set(Object.values(models))].map((model) => model.init()));
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'extra-hours-settlement-test-only';
  t.after(() => { if (previousSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previousSecret; });
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  // R91: Stripe Checkout is replaced by an in-memory fake (no network); see stripeFakeTestUtils.js.
  const stripe = createStripeFake();
  setGatewayClientForTests(stripe);
  t.after(() => setGatewayClientForTests(null));
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const call = async (user, method, path, body) => {
    let cookie;
    if (user) setAuthCookie({ cookie: (name, value) => { cookie = `${name}=${value}`; } }, user);
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/extra-hours-requests${path}`, {
      method, headers: { ...(cookie ? { cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json(), headers: response.headers };
  };

  /* ---------------- fixtures ---------------- */
  const [advisor, coordinator] = await Staff.create([
    { role: 'advisor', advising: { isMember: true }, fullName: 'Settle Advisor', email: 'settle.advisor@guc.edu.eg', passwordHash: 'test-only' },
    { role: 'coordinator', fullName: 'Settle Coordinator', email: 'settle.coordinator@guc.edu.eg', passwordHash: 'test-only' },
  ]);
  const year = Math.max(2026, new Date().getUTCFullYear());
  const installmentDue = new Date(`${year + 1}-02-01T00:00:00Z`);
  const term = await AcademicTerm.create({
    academicYear: `${year}/${year + 1}`, season: 'winter', termStart: `${year}-08-25`, termEnd: `${year + 1}-02-01`,
    teachingStart: `${year}-09-01`, teachingEnd: `${year + 1}-01-15`, advisingDeadline: `${year}-09-10`, swapDeadline: `${year}-09-10`,
    installment: { label: `Spring ${year + 1} installment`, dueDate: installmentDue }, isCurrent: true,
  });
  // c0 fills the 30-hour allowance; c1 + c2 are the extra hours; c3 has no free seat anywhere.
  const courses = await Course.create([30, 1, 2, 1].map((creditHours, i) => ({
    code: `CSEN ${700 + i}`, name: `Settlement course ${i}`, creditHours, courseType: 'core',
    placements: [{ major: 'CS', semester: 5 }], offeringSeasons: ['winter'],
  })));
  const offerings = await CourseOffering.create(courses.map((course) => ({
    course: course._id, courseCode: course.code, term: term._id, status: 'published', eligibleGroups: [{ major: 'CS', semester: 5 }],
  })));
  const section = (i, type, groupNumber, capacity, assignedCount = 0, extra = {}) => ({
    offering: offerings[i]._id, term: term._id, course: courses[i]._id, type, groupNumber, capacity, assignedCount,
    meetings: [{ day: 'SUN', startMinute: 510 + groupNumber * 100, endMinute: 600 + groupNumber * 100, room: `C7.${groupNumber}` }], ...extra,
  });
  const [c1Lec1, c1Lec2, c1Tut] = await Section.create([
    section(1, 'lecture', 1, 1, 1),                                      // full: the next group is used
    section(1, 'lecture', 2, 50),
    section(1, 'tutorial', 1, 50, 0, { major: 'CS', semester: 5 }),
    section(1, 'tutorial', 2, 50, 0, { major: 'DMET', semester: 5 }), // another cohort: never used
    section(2, 'lecture', 1, 50),
    section(3, 'lecture', 1, 0),                                       // no seat at all
  ]);

  let counter = 0;
  const makeStudent = async ({ walletBalance = 0, courseIdx = [1, 2] } = {}) => {
    counter += 1;
    const student = await Student.create({
      fullName: `Settle Student ${counter}`, email: `settle.s${counter}@student.guc.edu.eg`, studentId: `61-${20000 + counter}`,
      studentType: 'advising', major: 'CS', currentSemester: 5, assignedAdvisor: advisor._id, passwordHash: 'test-only', walletBalance,
    });
    const schedule = await Schedule.create({
      student: student._id, studentId: student.studentId, term: term._id, kind: 'advising', state: 'draft', credit: { standardAllowance: 30 },
      items: [{ course: courses[0]._id, courseCode: courses[0].code, creditHours: 30, offering: offerings[0]._id, source: 'eligible', state: 'active' }],
    });
    const body = { student: String(student._id), courses: courseIdx.map((i) => String(courses[i]._id)), requestedHours: courseIdx.reduce((s, i) => s + courses[i].creditHours, 0) };
    const created = await call(advisor, 'POST', '', body);
    assert.equal(created.status, 201, created.body.message);
    const decided = await call(coordinator, 'POST', `/${created.body._id}/decision`, { status: 'approved', note: 'Confirmed.' });
    assert.equal(decided.status, 200, decided.body.message);
    return { student, schedule, requestId: created.body._id, cost: decided.body.totalCost };
  };
  const reload = (id) => ExtraHoursRequest.findById(id).lean();
  // R117 settlement notifications only (the Coordinator's approval also notifies the student: extra_hours_decided).
  const SETTLEMENT_TYPES = ['payment_succeeded', 'payment_failed', 'deferred_charge_created'];
  const notificationsOf = (student) => Notification.find({ recipient: student._id, type: { $in: SETTLEMENT_TYPES } })
    .sort({ createdAt: 1, _id: 1 }).lean();
  const balanceOf = async (student) => (await Student.findById(student._id).select('walletBalance').lean()).walletBalance;

  /* ---------------- R88 ---------------- */
  await t.test('R88: the student sees the approved request with lines, rates, subtotals and total', async () => {
    const { student, requestId } = await makeStudent();
    const list = await call(student, 'GET', '/mine');
    assert.equal(list.status, 200);
    assert.equal(list.body.length, 1);
    assert.equal(list.body[0].id, requestId);
    assert.equal(list.body[0].settlement.status, 'awaiting_payment_choice');
    const detail = await call(student, 'GET', `/mine/${requestId}`);
    assert.equal(detail.status, 200);
    assert.deepEqual(detail.body.courses.map((c) => [c.courseCode, c.creditHours, c.pricePerHour, c.subtotal]), [
      ['CSEN 701', 1, 800, 800], ['CSEN 702', 2, 800, 1600],
    ]);
    assert.equal(detail.body.totalCost, 2400);
    assert.equal(detail.body.requestedHours, 3);
    // Pending (unapproved) and other students' requests are invisible.
    const other = await makeStudent();
    assert.equal((await call(student, 'GET', `/mine/${other.requestId}`)).status, 404);
  });

  /* ---------------- R90 ---------------- */
  await t.test('R90: choosing keeps Awaiting Payment Choice, can be changed, and is owner-scoped', async () => {
    const { student, requestId } = await makeStudent();
    let r = await call(student, 'POST', `/${requestId}/settlement-choice`, { option: 'pay_now' });
    assert.equal(r.status, 200);
    assert.deepEqual([r.body.settlement.option, r.body.settlement.status], ['pay_now', 'awaiting_payment_choice']);
    r = await call(student, 'POST', `/${requestId}/settlement-choice`, { option: 'defer_to_installment' });
    assert.equal(r.body.settlement.option, 'defer_to_installment');
    assert.equal((await call(student, 'POST', `/${requestId}/settlement-choice`, { option: 'later' })).status, 400);
    const stranger = await makeStudent();
    assert.equal((await call(stranger.student, 'POST', `/${requestId}/settlement-choice`, { option: 'pay_now' })).status, 404);
    assert.equal((await call(advisor, 'POST', `/${requestId}/settlement-choice`, { option: 'pay_now' })).status, 403);
    const saved = await reload(requestId);
    assert.equal(saved.settlement.status, 'awaiting_payment_choice');
    assert.equal(saved.activatedAt, undefined);
    assert.equal(await FinancialRecord.countDocuments({ extraHoursRequest: requestId }), 0);
  });

  /* ---------------- R91 wallet ---------------- */
  await t.test('R91: wallet needs pay now and enough balance; a refusal writes nothing', async () => {
    const { student, requestId } = await makeStudent({ walletBalance: 1000 });
    let r = await call(student, 'POST', `/${requestId}/pay`, { method: 'wallet' });
    assert.equal(r.status, 409); assert.match(r.body.message, /Choose pay now/);
    await call(student, 'POST', `/${requestId}/settlement-choice`, { option: 'pay_now' });
    r = await call(student, 'POST', `/${requestId}/pay`, { method: 'wallet' });
    assert.equal(r.status, 402); assert.match(r.body.message, /not sufficient/);
    r = await call(student, 'POST', `/${requestId}/pay`, { method: 'wallet', gatewayOutcome: 'failed' });
    assert.equal(r.status, 400); assert.match(r.body.message, /comes from the payment gateway/);
    assert.equal(await balanceOf(student), 1000);
    assert.equal(await FinancialRecord.countDocuments({ extraHoursRequest: requestId }), 0);
    assert.equal(await WalletTransaction.countDocuments({ student: student._id }), 0);
    assert.equal((await reload(requestId)).settlement.status, 'awaiting_payment_choice');
    assert.equal((await notificationsOf(student)).length, 0); // R117: refused attempts notify nobody
  });

  let paid;
  await t.test('R91: a wallet payment debits once, records it and activates the hours and courses', async () => {
    paid = await makeStudent({ walletBalance: 5000 });
    const { student, requestId, schedule } = paid;
    const before = { lec1: (await Section.findById(c1Lec1._id)).assignedCount, lec2: (await Section.findById(c1Lec2._id)).assignedCount, tut: (await Section.findById(c1Tut._id)).assignedCount };
    await call(student, 'POST', `/${requestId}/settlement-choice`, { option: 'pay_now' });
    const r = await call(student, 'POST', `/${requestId}/pay`, { method: 'wallet', cardNumber: '4111111111111111', cvv: '123' });
    assert.equal(r.status, 200, r.body.message);
    assert.equal(r.body.payment.status, 'paid');
    assert.equal(r.body.payment.method, 'wallet');
    assert.equal(r.body.payment.retryable, false);
    assert.equal(await balanceOf(student), 2600);
    const tx = await WalletTransaction.find({ student: student._id }).lean();
    assert.equal(tx.length, 1);
    assert.deepEqual([tx[0].type, tx[0].reason, tx[0].amount, tx[0].balanceAfter], ['debit', 'payment', 2400, 2600]);
    const record = await FinancialRecord.findById(r.body.payment.recordId).lean();
    assert.equal(record.status, 'succeeded');
    assert.equal(String(record.payment.walletTransaction), String(tx[0]._id));
    assert.equal(String(tx[0].financialRecord), String(record._id));
    // R91: no card data is ever stored.
    assert.doesNotMatch(JSON.stringify(record), /4111|cvv|cardNumber/i);
    const request = await reload(requestId);
    assert.equal(request.settlement.status, 'paid');
    assert.ok(request.activatedAt);
    assert.deepEqual(request.history.at(-1).to, 'paid');
    const saved = await Schedule.findById(schedule._id).lean();
    assert.deepEqual(saved.items.map((i) => i.courseCode), ['CSEN 700', 'CSEN 701', 'CSEN 702']);
    assert.equal(saved.credit.approvedExtraHours, 3);
    assert.equal(saved.credit.selectedHours, 33);
    const c1Item = saved.items.find((i) => i.courseCode === 'CSEN 701');
    // Group 1 lecture is full, so group 2 is used; the DMET tutorial is never picked.
    assert.equal(String(c1Item.sections.lecture), String(c1Lec2._id));
    assert.equal(String(c1Item.sections.tutorial), String(c1Tut._id));
    assert.equal((await Section.findById(c1Lec1._id)).assignedCount, before.lec1);
    assert.equal((await Section.findById(c1Lec2._id)).assignedCount, before.lec2 + 1);
    assert.equal((await Section.findById(c1Tut._id)).assignedCount, before.tut + 1);
    assert.equal(await ScheduleActivity.countDocuments({ schedule: schedule._id, action: 'extra_hours_applied' }), 1);
    assert.equal(await ExtraHoursRequest.exists({ _id: requestId, ...unresolvedSettlementFilter() }), null);
    // R117: the student is told, with a link to the request.
    const [note] = await notificationsOf(student);
    assert.equal(note.type, 'payment_succeeded');
    assert.equal(note.link, `/extra-hours/${requestId}`);
    assert.deepEqual([note.entity.kind, String(note.entity.id)], ['FinancialRecord', String(record._id)]);
    assert.ok(note.dedupeKey); // sent through notificationService.notify (R117)
    assert.match(note.message, new RegExp(record.reference));
    assert.equal(note.readAt, null);
  });

  await t.test('R91/R92: a paid request cannot be paid, deferred or re-chosen again', async () => {
    const { student, requestId } = paid;
    assert.equal((await call(student, 'POST', `/${requestId}/pay`, { method: 'wallet' })).status, 409);
    assert.equal((await call(student, 'POST', `/${requestId}/pay`, { method: 'gateway' })).status, 409);
    assert.equal((await call(student, 'POST', `/${requestId}/settlement-choice`, { option: 'defer_to_installment' })).status, 409);
    assert.equal((await call(student, 'POST', `/${requestId}/deferred-confirmation`)).status, 409);
    assert.equal(await balanceOf(student), 2600);
    assert.equal(await FinancialRecord.countDocuments({ extraHoursRequest: requestId }), 1);
  });

  /* ---------------- R91 / R93: card payments through Stripe Checkout (fake Stripe) ---------------- */
  const startCard = async (student, requestId) => {
    const r = await call(student, 'POST', `/${requestId}/pay`, { method: 'gateway' });
    assert.equal(r.status, 200, r.body.message);
    assert.equal(r.body.payment.status, 'redirect');
    return { recordId: r.body.payment.recordId, sessionId: r.body.payment.checkoutUrl.split('/').pop(), url: r.body.payment.checkoutUrl };
  };
  const confirmCard = (student, requestId, recordId, cancelled = false) => call(student, 'POST', `/${requestId}/pay/confirm`, { recordId, ...(cancelled ? { cancelled: true } : {}) });

  let retried;
  await t.test('R91/R93: declined and cancelled card payments change nothing and can be retried; success captures once', async () => {
    retried = await makeStudent();
    const { student, requestId, schedule } = retried;
    await call(student, 'POST', `/${requestId}/settlement-choice`, { option: 'pay_now' });

    let c = await startCard(student, requestId);
    assert.match(c.url, /^https:\/\/checkout\.stripe\.test\//);
    const params = stripe.sessions.get(c.sessionId).params;
    assert.match(params.success_url, new RegExp(`/extra-hours/${requestId}\\?checkout=return&record=${c.recordId}$`));
    assert.match(params.cancel_url, new RegExp(`/extra-hours/${requestId}\\?checkout=cancel&record=${c.recordId}$`));
    assert.equal(params.line_items[0].price_data.unit_amount, 240000);
    // While the student is on Stripe's page nothing is settled, and it still blocks processing (R81).
    assert.equal((await FinancialRecord.findById(c.recordId).lean()).status, 'initiated');
    assert.equal((await reload(requestId)).settlement.status, 'awaiting_payment_choice');
    assert.equal((await confirmCard(student, requestId, c.recordId)).body.pending, true);
    assert.ok(await ExtraHoursRequest.exists({ _id: requestId, ...unresolvedSettlementFilter() }));

    stripe.decline(c.sessionId, 'Your card was declined.');
    let r = await confirmCard(student, requestId, c.recordId, true);
    assert.equal(r.status, 200, r.body.message);
    assert.deepEqual([r.body.payment.status, r.body.payment.retryable, r.body.payment.attempt], ['failed', true, 1]);
    assert.match(r.body.payment.failureReason, /declined/);
    let request = await reload(requestId);
    assert.equal(request.settlement.status, 'failed');
    assert.equal(request.activatedAt, undefined);
    assert.equal((await Schedule.findById(schedule._id).lean()).items.length, 1);
    assert.ok(await ExtraHoursRequest.exists({ _id: requestId, ...unresolvedSettlementFilter() }));

    c = await startCard(student, requestId);
    r = await confirmCard(student, requestId, c.recordId, true); // left Stripe's page without paying
    assert.deepEqual([r.status, r.body.payment.status, r.body.payment.attempt], [200, 'cancelled', 2]);
    assert.equal(stripe.sessions.get(c.sessionId).status, 'expired');

    c = await startCard(student, requestId);
    stripe.pay(c.sessionId);
    r = await confirmCard(student, requestId, c.recordId);
    assert.deepEqual([r.status, r.body.payment.status, r.body.payment.attempt], [200, 'paid', 3]);
    assert.equal(r.body.payment.transactionReference, `pi_test_${c.sessionId}`);
    assert.equal(stripe.intents.get(`pi_test_${c.sessionId}`).status, 'succeeded'); // captured
    // Coming back again (refresh) reports the same result and never captures twice.
    const again = await confirmCard(student, requestId, c.recordId);
    assert.equal(again.body.payment.status, 'paid');
    assert.equal(stripe.calls.filter(([name]) => name === 'capture').length, 1);

    request = await reload(requestId);
    assert.equal(request.settlement.status, 'paid');
    assert.deepEqual(request.history.map((h) => h.to).slice(-3), ['failed', 'cancelled', 'paid']);
    const saved = await Schedule.findById(schedule._id).lean();
    assert.equal(saved.items.length, 3);
    assert.equal(saved.credit.approvedExtraHours, 3);
    const records = await FinancialRecord.find({ extraHoursRequest: requestId }).sort({ 'payment.attempt': 1 }).lean();
    assert.deepEqual(records.map((x) => [x.payment.attempt, x.status]), [[1, 'failed'], [2, 'cancelled'], [3, 'succeeded']]);
    assert.ok(records.every((x) => x.payment.gatewayProvider === 'stripe_test' && x.payment.gatewaySessionId));
    assert.doesNotMatch(JSON.stringify(records), /card_number|cvc|cvv/i); // R91: nothing about the card is stored
    assert.equal(String(request.settlement.activeRecord), String(records[2]._id));
    // R117: one notification per attempt, in order.
    assert.deepEqual((await notificationsOf(student)).map((n) => n.type), ['payment_failed', 'payment_failed', 'payment_succeeded']);
    assert.match((await notificationsOf(student))[1].title, /cancelled/);
  });

  await t.test('R90/R93: after a failed card payment the student may switch to wallet or the installment', async () => {
    const { student, requestId } = await makeStudent({ walletBalance: 3000 });
    await call(student, 'POST', `/${requestId}/settlement-choice`, { option: 'pay_now' });
    const c = await startCard(student, requestId);
    stripe.decline(c.sessionId);
    await confirmCard(student, requestId, c.recordId, true);
    const r = await call(student, 'POST', `/${requestId}/pay`, { method: 'wallet' });
    assert.equal(r.status, 200, r.body.message);
    assert.equal(r.body.payment.attempt, 2);
    assert.equal(await balanceOf(student), 600);

    const other = await makeStudent();
    await call(other.student, 'POST', `/${other.requestId}/settlement-choice`, { option: 'pay_now' });
    const oc = await startCard(other.student, other.requestId);
    await confirmCard(other.student, other.requestId, oc.recordId, true);
    assert.equal((await call(other.student, 'POST', `/${other.requestId}/settlement-choice`, { option: 'defer_to_installment' })).status, 200);
    const d = await call(other.student, 'POST', `/${other.requestId}/deferred-confirmation`);
    assert.equal(d.status, 200, d.body.message);
    assert.equal((await reload(other.requestId)).settlement.status, 'deferred_to_next_installment');
  });

  await t.test('R93: an unfinished card payment is settled before a new one starts; a paid one is never paid twice', async () => {
    // Paid on Stripe but the tab was closed before returning: the next attempt finds and applies it.
    const { student, requestId } = await makeStudent();
    await call(student, 'POST', `/${requestId}/settlement-choice`, { option: 'pay_now' });
    const first = await startCard(student, requestId);
    stripe.pay(first.sessionId);
    const sessionsBefore = stripe.sessions.size;
    const r = await call(student, 'POST', `/${requestId}/pay`, { method: 'gateway' });
    assert.equal(r.status, 200, r.body.message);
    assert.equal(r.body.payment.status, 'paid');
    assert.equal(r.body.payment.recordId, first.recordId);
    assert.equal(stripe.sessions.size, sessionsBefore); // no second payment page
    assert.equal(await FinancialRecord.countDocuments({ extraHoursRequest: requestId }), 1);

    // Still open on Stripe: it is closed (cancelled) before a new page opens.
    const other = await makeStudent();
    await call(other.student, 'POST', `/${other.requestId}/settlement-choice`, { option: 'pay_now' });
    const open = await startCard(other.student, other.requestId);
    const next = await startCard(other.student, other.requestId);
    assert.notEqual(next.sessionId, open.sessionId);
    assert.equal(stripe.sessions.get(open.sessionId).status, 'expired');
    assert.equal((await FinancialRecord.findById(open.recordId).lean()).status, 'cancelled');
    assert.equal((await FinancialRecord.findById(next.recordId).lean()).payment.attempt, 2);
  });

  await t.test('R91: two returns from Stripe at once apply and capture the payment once', async () => {
    const { student, requestId, schedule } = await makeStudent();
    await call(student, 'POST', `/${requestId}/settlement-choice`, { option: 'pay_now' });
    const c = await startCard(student, requestId);
    stripe.pay(c.sessionId);
    const results = await Promise.all([confirmCard(student, requestId, c.recordId), confirmCard(student, requestId, c.recordId)]);
    assert.deepEqual(results.map((x) => x.status), [200, 200], JSON.stringify(results.map((x) => x.body)));
    assert.ok(results.every((x) => x.body.payment.status === 'paid'));
    assert.equal(await FinancialRecord.countDocuments({ extraHoursRequest: requestId, status: 'succeeded' }), 1);
    assert.equal((await Schedule.findById(schedule._id).lean()).credit.approvedExtraHours, 3);
    assert.equal(stripe.intents.get(`pi_test_${c.sessionId}`).status, 'succeeded');
    assert.equal((await notificationsOf(student)).length, 1);
  });

  await t.test('R91: an authorized card is released, never charged, when the hours cannot be applied', async () => {
    const { student, requestId, schedule } = await makeStudent({ courseIdx: [3] }); // CSEN 703 has no free seat
    await call(student, 'POST', `/${requestId}/settlement-choice`, { option: 'pay_now' });
    const c = await startCard(student, requestId);
    stripe.pay(c.sessionId);
    const r = await confirmCard(student, requestId, c.recordId);
    assert.equal(r.status, 200, r.body.message);
    assert.equal(r.body.payment.status, 'failed');
    assert.match(r.body.payment.failureReason, /No lecture seat is available for CSEN 703.*not charged/);
    assert.equal(stripe.intents.get(`pi_test_${c.sessionId}`).status, 'canceled'); // authorization released
    assert.equal((await Schedule.findById(schedule._id).lean()).items.length, 1);
    assert.equal((await reload(requestId)).settlement.status, 'failed');
    const [note] = await notificationsOf(student);
    assert.match(note.message, /not charged/);
  });

  await t.test('R91: card payments need the Stripe test gateway; the browser never sets the outcome', async () => {
    const { student, requestId } = await makeStudent();
    await call(student, 'POST', `/${requestId}/settlement-choice`, { option: 'pay_now' });
    let r = await call(student, 'POST', `/${requestId}/pay`, { method: 'gateway', gatewayOutcome: 'success' });
    assert.equal(r.status, 400); assert.match(r.body.message, /comes from the payment gateway/);
    assert.equal((await call(student, 'GET', '/payment-gateway')).body.configured, true);

    const savedKey = process.env.STRIPE_SECRET_KEY;
    setGatewayClientForTests(null);
    delete process.env.STRIPE_SECRET_KEY;
    try {
      assert.equal((await call(student, 'GET', '/payment-gateway')).body.configured, false);
      r = await call(student, 'POST', `/${requestId}/pay`, { method: 'gateway' });
      assert.equal(r.status, 503); assert.match(r.body.message, /not configured/);
    } finally {
      if (savedKey !== undefined) process.env.STRIPE_SECRET_KEY = savedKey;
      setGatewayClientForTests(stripe);
    }
    assert.equal(await FinancialRecord.countDocuments({ extraHoursRequest: requestId }), 0);

    // Another student's attempt, and malformed ids.
    const c = await startCard(student, requestId);
    const stranger = await makeStudent();
    assert.equal((await confirmCard(stranger.student, requestId, c.recordId)).status, 404);
    assert.equal((await confirmCard(stranger.student, stranger.requestId, c.recordId)).status, 404);
    assert.equal((await confirmCard(student, requestId, 'nope')).status, 400);
  });

  /* ---------------- R92 ---------------- */
  let deferred;
  await t.test('R92: confirming the deferral creates an outstanding charge on the term installment and activates now', async () => {
    deferred = await makeStudent({ walletBalance: 9000 });
    const { student, requestId, schedule } = deferred;
    assert.equal((await call(student, 'POST', `/${requestId}/deferred-confirmation`)).status, 409); // no choice yet
    await call(student, 'POST', `/${requestId}/settlement-choice`, { option: 'defer_to_installment' });
    assert.equal((await call(student, 'POST', `/${requestId}/pay`, { method: 'wallet' })).status, 409);
    const r = await call(student, 'POST', `/${requestId}/deferred-confirmation`);
    assert.equal(r.status, 200, r.body.message);
    assert.equal(r.body.settlement.status, 'deferred_to_next_installment');
    assert.equal(r.body.confirmation.installment.label, `Spring ${year + 1} installment`);
    assert.equal(new Date(r.body.confirmation.installment.dueDate).getTime(), installmentDue.getTime());
    assert.equal(r.body.confirmation.amountDue, 2400);
    const record = await FinancialRecord.findById(r.body.confirmation.recordId).lean();
    assert.deepEqual([record.kind, record.status, record.amount], ['deferred_charge', 'outstanding', 2400]);
    assert.equal(record.deferral.installmentLabel, `Spring ${year + 1} installment`);
    assert.equal(String(record.deferral.installmentTerm), String(term._id));
    assert.ok(record.deferral.confirmedAt);
    // Never also charged to the wallet or gateway.
    assert.equal(await balanceOf(student), 9000);
    assert.equal(await WalletTransaction.countDocuments({ student: student._id }), 0);
    assert.equal(record.payment?.method, undefined);
    const saved = await Schedule.findById(schedule._id).lean();
    assert.equal(saved.items.length, 3);
    assert.equal(saved.credit.approvedExtraHours, 3);
    // No second deferral, payment or choice.
    assert.equal((await call(student, 'POST', `/${requestId}/deferred-confirmation`)).status, 409);
    assert.equal((await call(student, 'POST', `/${requestId}/settlement-choice`, { option: 'pay_now' })).status, 409);
    assert.equal(await FinancialRecord.countDocuments({ extraHoursRequest: requestId }), 1);
    const notes = await notificationsOf(student);
    assert.deepEqual(notes.map((n) => n.type), ['deferred_charge_created']);
    assert.match(notes[0].message, new RegExp(`Spring ${year + 1} installment`));
  });

  await t.test('R92: an installment removed after choice prevents deferral without applying courses', async () => {
    const { student, requestId, schedule } = await makeStudent({ walletBalance: 5000 });
    assert.equal((await call(student, 'POST', `/${requestId}/settlement-choice`, { option: 'defer_to_installment' })).status, 200);
    await AcademicTerm.collection.updateOne({ _id: term._id }, { $unset: { installment: '' } });
    try {
      const result = await call(student, 'POST', `/${requestId}/deferred-confirmation`);
      assert.equal(result.status, 409);
      assert.match(result.body.message, /No university installment/);
      assert.equal(await FinancialRecord.countDocuments({ extraHoursRequest: requestId }), 0);
      assert.equal((await Schedule.findById(schedule._id)).items.length, 1);
      assert.equal(await balanceOf(student), 5000);
      assert.equal((await call(student, 'POST', `/${requestId}/settlement-choice`, { option: 'pay_now' })).status, 200);
    } finally {
      await AcademicTerm.collection.updateOne({ _id: term._id }, { $set: { installment: { label: term.installment.label, dueDate: installmentDue } } });
    }
  });

  /* ---------------- seats ---------------- */
  await t.test('R91: with no free seat the payment is refused and rolled back completely', async () => {
    const { student, requestId, schedule } = await makeStudent({ walletBalance: 5000, courseIdx: [3] });
    await call(student, 'POST', `/${requestId}/settlement-choice`, { option: 'pay_now' });
    const r = await call(student, 'POST', `/${requestId}/pay`, { method: 'wallet' });
    assert.equal(r.status, 409);
    assert.match(r.body.message, /No lecture seat is available for CSEN 703/);
    assert.equal(await balanceOf(student), 5000);
    assert.equal(await WalletTransaction.countDocuments({ student: student._id }), 0);
    assert.equal(await FinancialRecord.countDocuments({ extraHoursRequest: requestId }), 0);
    assert.equal((await reload(requestId)).settlement.status, 'awaiting_payment_choice');
    assert.equal((await Schedule.findById(schedule._id).lean()).items.length, 1);
    assert.equal((await notificationsOf(student)).length, 0); // rolled back with the payment
  });

  /* ---------------- concurrency ---------------- */
  await t.test('R91: two simultaneous wallet payments charge once', async () => {
    const { student, requestId } = await makeStudent({ walletBalance: 10000 });
    await call(student, 'POST', `/${requestId}/settlement-choice`, { option: 'pay_now' });
    const results = await Promise.all([1, 2, 3].map(() => call(student, 'POST', `/${requestId}/pay`, { method: 'wallet' })));
    const statuses = results.map((x) => x.status).sort();
    assert.deepEqual(statuses, [200, 409, 409], JSON.stringify(results.map((x) => x.body)));
    assert.equal(await balanceOf(student), 7600);
    assert.equal(await WalletTransaction.countDocuments({ student: student._id }), 1);
    assert.equal(await FinancialRecord.countDocuments({ extraHoursRequest: requestId, status: 'succeeded' }), 1);
    assert.equal((await notificationsOf(student)).length, 1);
  });

  await t.test('R91/R92: a simultaneous payment and deferral settle the request only once', async () => {
    const { student, requestId, schedule } = await makeStudent({ walletBalance: 10000 });
    await call(student, 'POST', `/${requestId}/settlement-choice`, { option: 'defer_to_installment' });
    const results = await Promise.all([
      call(student, 'POST', `/${requestId}/deferred-confirmation`),
      call(student, 'POST', `/${requestId}/deferred-confirmation`),
    ]);
    assert.deepEqual(results.map((x) => x.status).sort(), [200, 409], JSON.stringify(results.map((x) => x.body)));
    assert.equal(await FinancialRecord.countDocuments({ extraHoursRequest: requestId }), 1);
    assert.equal((await Schedule.findById(schedule._id).lean()).credit.approvedExtraHours, 3);
  });

  /* ---------------- R94 ---------------- */
  await t.test('R94: receipt vs deferred-payment confirmation, owner-scoped, downloadable', async () => {
    const paidRecord = await FinancialRecord.findOne({ extraHoursRequest: paid.requestId }).lean();
    let r = await call(paid.student, 'GET', `/${paid.requestId}/financial-records/${paidRecord._id}/document`);
    assert.equal(r.status, 200);
    assert.deepEqual([r.body.type, r.body.isPaidReceipt, r.body.paymentMethod], ['payment_receipt', true, 'wallet']);
    assert.equal(r.body.transactionReference, paidRecord.reference);
    assert.ok(r.body.documentNumber.startsWith('RCPT-'));
    assert.equal(r.body.student.studentId, paid.student.studentId);
    assert.equal(r.body.courses.length, 2);

    const gatewayRecord = await FinancialRecord.findOne({ extraHoursRequest: retried.requestId, status: 'succeeded' }).lean();
    r = await call(retried.student, 'GET', `/${retried.requestId}/financial-records/${gatewayRecord._id}/document?download=true`);
    assert.equal(r.body.transactionReference, gatewayRecord.payment.gatewayTransactionId);
    assert.match(r.headers.get('content-disposition'), /attachment; filename="payment_receipt-TXN-/);

    const failedRecord = await FinancialRecord.findOne({ extraHoursRequest: retried.requestId, status: 'failed' }).lean();
    assert.equal((await call(retried.student, 'GET', `/${retried.requestId}/financial-records/${failedRecord._id}/document`)).status, 404);

    const defRecord = await FinancialRecord.findOne({ extraHoursRequest: deferred.requestId }).lean();
    r = await call(deferred.student, 'GET', `/${deferred.requestId}/financial-records/${defRecord._id}/document`);
    assert.equal(r.status, 200);
    assert.deepEqual([r.body.type, r.body.isPaidReceipt, r.body.amountDue], ['deferred_payment_confirmation', false, 2400]);
    assert.doesNotMatch(r.body.title, /receipt/i);
    assert.equal(r.body.installment.label, `Spring ${year + 1} installment`);
    assert.ok(r.body.confirmationDate);
    assert.equal(r.body.paymentMethod, undefined);

    // Another student's record, even through their own request id, and malformed ids.
    assert.equal((await call(paid.student, 'GET', `/${deferred.requestId}/financial-records/${defRecord._id}/document`)).status, 404);
    assert.equal((await call(paid.student, 'GET', `/${paid.requestId}/financial-records/${defRecord._id}/document`)).status, 404);
    assert.equal((await call(paid.student, 'GET', `/${paid.requestId}/financial-records/nope/document`)).status, 400);
  });

  /* ---------------- R97 ---------------- */
  await t.test('R97: the student sees all own payment and deferred-charge records with option and status', async () => {
    const r = await call(retried.student, 'GET', '/mine/financial-history');
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.map((x) => [x.attempt, x.status, x.option]), [[3, 'succeeded', 'pay_now'], [2, 'cancelled', 'pay_now'], [1, 'failed', 'pay_now']]);
    assert.ok(r.body.every((x) => x.settlementStatus === 'paid' && x.requestId === retried.requestId));
    assert.deepEqual(r.body.map((x) => x.hasDocument), [true, false, false]);
    assert.deepEqual(r.body[0].courseCodes, ['CSEN 701', 'CSEN 702']);
    assert.equal(r.body[0].term.name, term.name);

    const d = await call(deferred.student, 'GET', '/mine/financial-history');
    assert.equal(d.body.length, 1);
    assert.deepEqual([d.body[0].option, d.body[0].status, d.body[0].settlementStatus], ['defer_to_installment', 'outstanding', 'deferred_to_next_installment']);
    assert.equal(d.body[0].installment.label, `Spring ${year + 1} installment`);

    // Per-request history agrees, and nothing leaks across students or roles.
    assert.equal((await call(retried.student, 'GET', `/${retried.requestId}/financial-history`)).body.length, 3);
    assert.equal((await call(deferred.student, 'GET', `/${retried.requestId}/financial-history`)).status, 404);
    assert.equal((await call(coordinator, 'GET', '/mine/financial-history')).status, 403);
    assert.equal((await call(null, 'GET', '/mine/financial-history')).status, 401);
  });

  await t.test('a request whose term has ended cannot be chosen, paid (even a failed attempt) or deferred', async () => {
    const pastTerm = await AcademicTerm.create({
      academicYear: `${year - 1}/${year}`, season: 'winter', termStart: `${year - 1}-08-25`, termEnd: `${year}-02-01`,
      teachingStart: `${year - 1}-09-01`, teachingEnd: `${year}-01-15`, advisingDeadline: `${year - 1}-09-10`, swapDeadline: `${year - 1}-09-10`,
    });
    const { student, requestId } = await makeStudent({ walletBalance: 9000 });
    await call(student, 'POST', `/${requestId}/settlement-choice`, { option: 'pay_now' });
    // An unsettled request left over from a finished term (e.g. a failed attempt never retried).
    await ExtraHoursRequest.updateOne({ _id: requestId }, { $set: { term: pastTerm._id, 'settlement.status': 'failed' } });
    const ended = new RegExp(`${pastTerm.name} has ended`);
    for (const [path, body] of [
      ['settlement-choice', { option: 'defer_to_installment' }],
      ['pay', { method: 'gateway' }],
      ['pay', { method: 'wallet' }],
    ]) {
      const r = await call(student, 'POST', `/${requestId}/${path}`, body);
      assert.equal(r.status, 409, `${path} ${JSON.stringify(body)}`);
      assert.match(r.body.message, ended);
    }
    await ExtraHoursRequest.updateOne({ _id: requestId }, { $set: { 'settlement.option': 'defer_to_installment' } });
    const d = await call(student, 'POST', `/${requestId}/deferred-confirmation`);
    assert.equal(d.status, 409); assert.match(d.body.message, ended);
    assert.equal(await FinancialRecord.countDocuments({ extraHoursRequest: requestId }), 0);
    assert.equal(await balanceOf(student), 9000);
    assert.equal((await notificationsOf(student)).length, 0);
    // Still visible in R88 and R97 as history.
    assert.equal((await call(student, 'GET', `/mine/${requestId}`)).status, 200);
    assert.equal((await call(student, 'GET', '/mine/financial-history')).status, 200);
  });

  await t.test('normal students have no settlement access', async () => {
    const normal = await Student.create({ fullName: 'Normal', email: 'settle.normal@student.guc.edu.eg', studentId: '61-29999', studentType: 'normal', major: 'CS', currentSemester: 5, passwordHash: 'test-only' });
    for (const path of ['/mine', '/mine/financial-history', `/mine/${paid.requestId}`]) {
      assert.equal((await call(normal, 'GET', path)).status, 403, path);
    }
    assert.equal((await call(normal, 'POST', `/${paid.requestId}/pay`, { method: 'wallet' })).status, 403);
  });
});
