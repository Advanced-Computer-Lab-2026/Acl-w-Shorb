import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import app from '../app.js';
import {
  AcademicTerm, ExtraHoursRequest, FinancialRecord, Schedule, ScheduleActivity, Section, SlotChangeRequest, Staff,
  Student, WalletTransaction, Notification,
} from '../models/index.js';
import { reopenSchedule } from '../services/scheduleService.js';
import { generateFinancialReversalNotifications } from '../services/notificationJobs.js';
import { setAuthCookie } from '../utils/tokens.js';

test('extra-hours reversals commit wallet, financial, request and schedule changes together', {
  skip: process.env.FINANCIAL_REVERSAL_INTEGRATION !== '1',
  timeout: 120000,
}, async (t) => {
  const dbName = `acl_reversal_test_${randomBytes(8).toString('hex')}`;
  await mongoose.connect(process.env.MONGO_URI, { dbName, serverSelectionTimeoutMS: 15000 });
  t.after(async () => {
    try {
      assert.equal(mongoose.connection.name, dbName);
      await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });
  await Promise.all([ExtraHoursRequest, FinancialRecord, Schedule, ScheduleActivity, Section, WalletTransaction, Notification].map((model) => model.init()));
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'financial-reversal-isolated-test-only';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const [coordinator, admin, advisor] = await Staff.create(['coordinator', 'administrator', 'advisor'].map((role) => ({
    role, fullName: `Test ${role}`, email: `reversal.${role}@guc.edu.eg`, passwordHash: 'test-only',
  })));
  const term = await AcademicTerm.create({
    academicYear: '2026/2027', season: 'winter', termStart: '2026-08-25', termEnd: '2027-02-01',
    teachingStart: '2026-09-01', teachingEnd: '2027-01-15', advisingDeadline: '2026-09-10', swapDeadline: '2026-09-10',
    installment: { label: 'Spring installment', dueDate: '2027-02-01' }, isCurrent: true,
  });
  const api = async (user, id, method = 'GET', reason = 'The approved course was cancelled.') => {
    let cookie;
    if (user) setAuthCookie({ cookie: (name, value) => { cookie = `${name}=${value}`; } }, user);
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/financial-records/${id}${method === 'POST' ? '/reversal' : ''}`, {
      method,
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      ...(method === 'POST' ? { body: JSON.stringify({ reason }) } : {}),
    });
    return { status: response.status, body: await response.json() };
  };

  async function fixture(number, { state = 'draft', deferred = false } = {}) {
    const student = await Student.create({
      fullName: `Student ${number}`, email: `reversal.${number}@student.guc.edu.eg`, studentId: `62-${10000 + number}`,
      studentType: 'advising', major: 'CS', currentSemester: 7, walletBalance: 100, passwordHash: 'test-only',
    });
    const course = new mongoose.Types.ObjectId();
    const offering = new mongoose.Types.ObjectId();
    const recordId = new mongoose.Types.ObjectId();
    const section = await Section.create({
      offering, term: term._id, course, type: 'lecture', groupNumber: 1, capacity: 25, assignedCount: 1,
      meetings: [{ day: 'SUN', startMinute: 495, endMinute: 585, room: 'C1' }],
    });
    const request = await ExtraHoursRequest.create({
      term: term._id, student: student._id, decision: { status: 'approved' }, activatedAt: new Date(),
      courses: [{ course, courseCode: 'CSEN 915', creditHours: 3, pricePerHour: 800, isRepeated: false }],
      settlement: { option: deferred ? 'defer_to_installment' : 'pay_now', status: deferred ? 'deferred_to_next_installment' : 'paid', activeRecord: recordId },
    });
    const schedule = await Schedule.create({
      student: student._id, studentId: student.studentId, term: term._id, kind: 'advising', state,
      credit: { standardAllowance: 28, approvedExtraHours: 3 },
      items: [
        { course, offering, courseCode: 'CSEN 915', creditHours: 3, source: 'extra_hours', extraHoursRequest: request._id, sections: { lecture: section._id } },
        { course: new mongoose.Types.ObjectId(), offering: new mongoose.Types.ObjectId(), courseCode: 'CSEN 701', creditHours: 4, source: 'eligible' },
      ],
    });
    const record = await FinancialRecord.create({
      _id: recordId, reference: `REVERSAL-TEST-${number}`, student: student._id, term: term._id, extraHoursRequest: request._id,
      amount: request.totalCost, kind: deferred ? 'deferred_charge' : 'payment', status: deferred ? 'outstanding' : 'succeeded',
      ...(deferred
        ? { deferral: { installmentTerm: term._id, installmentLabel: term.installment.label, confirmedAt: new Date() } }
        : { payment: { method: 'gateway', paidAt: new Date() } }),
    });
    return { student, request, record, schedule, section };
  }

  async function assertRevoked(schedule, section) {
    const updated = await Schedule.findById(schedule._id);
    assert.deepEqual(updated.items.map((item) => item.state), ['revoked', 'active']);
    assert.equal(updated.items[0].sections.lecture, null);
    assert.equal(updated.credit.approvedExtraHours, 0);
    assert.equal(updated.credit.selectedHours, 4);
    assert.equal((await Section.findById(section._id)).assignedCount, 0);
    assert.equal(await ScheduleActivity.countDocuments({ schedule: schedule._id, action: 'extra_hours_revoked' }), 1);
  }

  await t.test('only staff may act, and simultaneous requests produce one full wallet credit', async () => {
    const { student, request, record, schedule, section } = await fixture(1);
    const slotChange = await SlotChangeRequest.create({
      term: term._id, schedule: schedule._id, scheduleItem: schedule.items[0]._id, student: student._id,
      course: section.course, courseCode: 'CSEN 915', componentType: 'lecture', currentSection: section._id,
    });
    for (const [user, expected] of [[null, 401], [student, 403], [advisor, 403]]) {
      assert.equal((await api(user, record.id, 'POST')).status, expected);
    }
    assert.equal((await api(coordinator, record.id, 'POST', '  ')).status, 400);
    assert.equal((await api(coordinator, record.id)).body.financialRecord.reversalAction, 'refund_to_wallet');
    const results = await Promise.all([api(coordinator, record.id, 'POST'), api(admin, record.id, 'POST')]);
    assert.deepEqual(results.map((result) => result.status).sort(), [200, 409], JSON.stringify(results));
    const updated = results.find((result) => result.status === 200).body.financialRecord;
    assert.equal(updated.status, 'refunded');
    assert.equal(updated.reversalAction, null);
    assert.equal(updated.reversal.kind, 'refund_to_wallet');
    assert.equal(updated.history.at(-1).to, 'refunded');
    const [refund] = await WalletTransaction.find({ financialRecord: record._id });
    assert.equal(refund.amount, 2400);
    assert.equal(refund.balanceAfter, 2500);
    assert.equal(await WalletTransaction.countDocuments({ financialRecord: record._id }), 1);
    assert.equal((await Student.findById(student._id)).walletBalance, 2500);
    const reversedRequest = await ExtraHoursRequest.findById(request._id);
    assert.equal(reversedRequest.settlement.status, 'refunded');
    assert.ok(reversedRequest.revokedAt);
    assert.ok(reversedRequest.cancellation.cancelledAt);
    assert.equal((await SlotChangeRequest.findById(slotChange._id)).status, 'rejected');
    assert.equal((await Student.findById(student._id)).workflow.status, 'draft');
    const refunds = await Notification.find({ recipient: student._id, type: 'refund_issued', 'entity.id': record._id }).lean();
    assert.equal(refunds.length, 1, 'simultaneous reversals send one outcome notification');
    assert.match(refunds[0].message, /2400 EGP.*wallet/);
    assert.ok(refunds[0].dedupeKey);
    const slotNotice = await Notification.findOne({ recipient: student._id, type: 'slot_change_decided', 'entity.id': slotChange._id }).lean();
    assert.match(slotNotice.message, /rejected automatically/);
    await assertRevoked(schedule, section);
  });

  await t.test('voiding an outstanding deferred charge preserves the wallet and history', async () => {
    const { student, request, record, schedule, section } = await fixture(2, { deferred: true });
    await ExtraHoursRequest.updateOne({ _id: request._id }, { $set: {
      'settlement.status': 'cancelled',
      'cancellation.cancelledAt': new Date('2026-11-01'),
      'cancellation.reason': 'Original cancellation reason.',
    } });
    assert.equal((await api(admin, record.id)).body.financialRecord.reversalAction, 'cancel_deferred_charge');
    const result = await api(admin, record.id, 'POST');
    assert.equal(result.status, 200, JSON.stringify(result.body));
    const updated = result.body.financialRecord;
    assert.equal(updated.status, 'voided');
    assert.equal(updated.reversal.kind, 'cancel_deferred_charge');
    assert.equal(updated.deferral.installmentLabel, 'Spring installment');
    assert.equal(updated.history.at(-1).to, 'voided');
    const reversedRequest = await ExtraHoursRequest.findById(request._id);
    assert.equal(reversedRequest.settlement.status, 'cancelled');
    assert.equal(reversedRequest.cancellation.reason, 'Original cancellation reason.');
    assert.equal((await Student.findById(student._id)).walletBalance, 100);
    assert.equal(await WalletTransaction.countDocuments({ financialRecord: record._id }), 0);
    assert.equal((await api(admin, record.id, 'POST')).status, 409);
    assert.equal(await Notification.countDocuments({ recipient: student._id, type: 'deferred_charge_cancelled', 'entity.id': record._id }), 1);
    await assertRevoked(schedule, section);
  });

  await t.test('processed schedule items are preserved until the schedule is reopened', async () => {
    const { record, schedule, section } = await fixture(3, { state: 'processed' });
    const result = await api(coordinator, record.id, 'POST');
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal((await Schedule.findById(schedule._id)).items[0].state, 'active');
    assert.equal((await Section.findById(section._id)).assignedCount, 1);
    await reopenSchedule(schedule.id, 'Review schedule after reversal.', coordinator);
    await assertRevoked(schedule, section);
  });

  await t.test('a settled installment cannot be voided as an unpaid charge', async () => {
    const { record } = await fixture(4, { deferred: true });
    await FinancialRecord.updateOne({ _id: record._id }, { $set: { status: 'settled' } });
    assert.equal((await api(admin, record.id)).body.financialRecord.reversalAction, null);
    assert.equal((await api(admin, record.id, 'POST')).status, 409);
  });

  await t.test('notification failure rolls back the refund, wallet and schedule together', async (subtest) => {
    const { student, request, record, schedule, section } = await fixture(5);
    subtest.mock.method(console, 'error', () => {});
    subtest.mock.method(Notification, 'updateOne', async () => { throw new Error('Notification storage unavailable'); });
    assert.equal((await api(coordinator, record.id, 'POST')).status, 500);
    assert.equal((await FinancialRecord.findById(record._id)).status, 'succeeded');
    assert.equal((await ExtraHoursRequest.findById(request._id)).settlement.status, 'paid');
    assert.equal((await Student.findById(student._id)).walletBalance, 100);
    assert.equal(await WalletTransaction.countDocuments({ financialRecord: record._id }), 0);
    assert.equal((await Schedule.findById(schedule._id)).items[0].state, 'active');
    assert.equal((await Section.findById(section._id)).assignedCount, 1);
    assert.equal(await Notification.countDocuments({ recipient: student._id }), 0);
  });

  await t.test('coordinators hear once about pending reversals and the inbox clears completed work', async () => {
    const { request, record } = await fixture(6, { deferred: true });
    await ExtraHoursRequest.updateOne({ _id: request._id }, { $set: {
      'settlement.status': 'cancelled', 'cancellation.cancelledAt': new Date(), 'cancellation.reason': 'Awaiting charge cancellation.',
    } });
    await generateFinancialReversalNotifications();
    await generateFinancialReversalNotifications();
    const notices = await Notification.find({ type: 'financial_reversal_requested', 'entity.id': record._id }).lean();
    assert.equal(notices.length, 1);
    assert.equal(String(notices[0].recipient), coordinator.id, 'only the active coordinator gets the action alert');
    assert.equal(notices[0].link, `/financial-records/${record.id}`);
    let cookie;
    setAuthCookie({ cookie: (name, value) => { cookie = `${name}=${value}`; } }, coordinator);
    const inbox = async () => {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/notifications`, { headers: { cookie } });
      assert.equal(response.status, 200);
      const body = await response.json();
      return body.notifications.find((n) => n.id === String(notices[0]._id));
    };
    assert.equal((await inbox()).actionRequired, true);
    assert.equal((await api(admin, record.id, 'POST')).status, 200);
    assert.equal((await inbox()).actionRequired, false);
    await generateFinancialReversalNotifications();
    assert.equal(await Notification.countDocuments({ type: 'financial_reversal_requested', 'entity.id': record._id }), 1);
  });
});
