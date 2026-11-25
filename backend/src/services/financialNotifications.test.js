import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { ExtraHoursRequest, FinancialRecord, Notification, Schedule, SlotChangeRequest, Staff, Student, WalletTransaction, ScheduleActivity } from '../models/index.js';
import { reverseFinancialRecord, financialReversalNeedsAction } from './financialReversalService.js';
import { generateFinancialReversalNotifications } from './notificationJobs.js';
import { revokeUnprocessedExtraHours } from './extraHoursRevocationService.js';
import { WorkflowService } from './workflowService.js';

const studentId = '000000000000000000000001';
const recordId = '000000000000000000000002';
const termId = '000000000000000000000003';
const requestId = '000000000000000000000004';
const coordinator = { _id: '000000000000000000000005', fullName: 'Coordinator', role: 'coordinator' };
const student = { _id: studentId, studentType: 'advising', accountStatus: 'active', fullName: 'Student', studentId: '64-12345' };
const query = (value) => ({ session() { return this; }, select() { return this; }, lean() { return this; },
  then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); }, async *cursor() { yield* value; } });

function fixture(t, deferred = false) {
  const session = {};
  t.mock.method(mongoose.connection, 'transaction', async (work) => work(session));
  const record = { _id: recordId, student: studentId, term: termId, extraHoursRequest: requestId,
    reference: 'TEST-REF-1', amount: 2400, currency: 'EGP', kind: deferred ? 'deferred_charge' : 'payment',
    status: deferred ? 'outstanding' : 'succeeded', history: [],
    async save(options) { assert.equal(options.session, session); } };
  const request = { _id: requestId, student: studentId, term: termId, decision: { status: 'approved' },
    settlement: { activeRecord: recordId, status: deferred ? 'deferred_to_next_installment' : 'paid' }, history: [],
    async save(options) { assert.equal(options.session, session); } };
  t.mock.method(FinancialRecord, 'findById', () => query(record));
  t.mock.method(ExtraHoursRequest, 'findById', () => query(request));
  t.mock.method(Student, 'findById', () => query(student));
  t.mock.method(Schedule, 'find', () => query([]));
  const rows = new Map();
  t.mock.method(Notification, 'updateOne', async (filter, update, options) => {
    assert.equal(options.session, session);
    if (!rows.has(filter.dedupeKey)) rows.set(filter.dedupeKey, update.$setOnInsert);
  });
  return { session, record, request, rows };
}

test('refund commits an own-student notification with amount, wallet destination and reason', async (t) => {
  const { session, record, rows } = fixture(t);
  t.mock.method(Student, 'findOneAndUpdate', (filter, update, options) => {
    assert.equal(filter._id, studentId); assert.equal(update.$inc.walletBalance, 2400); assert.equal(options.session, session);
    return query({ walletBalance: 2500 });
  });
  t.mock.method(WalletTransaction, 'create', async () => [{ _id: 'wallet-transaction' }]);
  await reverseFinancialRecord(recordId, 'Course cancelled.', coordinator);
  assert.equal(record.status, 'refunded');
  assert.equal(rows.size, 1);
  const [notice] = rows.values();
  assert.equal(notice.recipient, studentId);
  assert.equal(notice.type, 'refund_issued');
  assert.match(notice.message, /TEST-REF-1.*2400 EGP.*wallet.*Course cancelled/);
  assert.equal(notice.link, '/student/transaction-history');
  assert.equal(notice.email, undefined);
  await assert.rejects(reverseFinancialRecord(recordId, 'Retry.', coordinator), { status: 409 });
  assert.equal(rows.size, 1);
});

test('deferred cancellation notifies the owner once without crediting a wallet', async (t) => {
  const { rows } = fixture(t, true);
  t.mock.method(Student, 'findOneAndUpdate', () => assert.fail('deferred charges have no wallet refund'));
  await reverseFinancialRecord(recordId, 'Approved course removed.', coordinator);
  const [notice] = rows.values();
  assert.equal(notice.type, 'deferred_charge_cancelled');
  assert.equal(notice.recipient, studentId);
  assert.equal(notice.link, `/extra-hours/${requestId}`);
  assert.match(notice.message, /2400 EGP.*will not be collected.*Approved course removed/);
  assert.equal(notice.email, undefined);
});

test('failed notification writes abort the reversal transaction', async (t) => {
  fixture(t, true);
  t.mock.method(Notification, 'updateOne', async () => { throw new Error('notification write failed'); });
  await assert.rejects(reverseFinancialRecord(recordId, 'Cancel.', coordinator), /notification write failed/);
});

test('only cancelled, unreversed, active charges require coordinator action', () => {
  const record = { _id: recordId, student: studentId, term: termId, amount: 2400, kind: 'payment', status: 'succeeded' };
  const request = { student: studentId, term: termId, decision: { status: 'approved' },
    cancellation: { cancelledAt: new Date() }, settlement: { status: 'cancelled', activeRecord: recordId } };
  assert.equal(financialReversalNeedsAction(record, request), true);
  assert.equal(financialReversalNeedsAction(record, { ...request, cancellation: null }), false, 'gateway cancellation is not a reversal request');
  assert.equal(financialReversalNeedsAction(record, { ...request, settlement: { ...request.settlement, status: 'paid' } }), false);
  assert.equal(financialReversalNeedsAction(record, { ...request, revokedAt: new Date() }), false);
  assert.equal(financialReversalNeedsAction({ ...record, reversal: { reversedAt: new Date() } }, request), false);
  assert.equal(financialReversalNeedsAction({ ...record, student: 'someone-else' }, request), false);
  assert.equal(financialReversalNeedsAction(null, request), false);
});

test('action-required sweep alerts active coordinators once and excludes already reversed charges', async (t) => {
  const request = { _id: requestId, student: studentId, term: termId, decision: { status: 'approved' },
    cancellation: { cancelledAt: new Date(), reason: 'Course cancelled.' }, settlement: { status: 'cancelled', activeRecord: recordId } };
  t.mock.method(ExtraHoursRequest, 'find', (filter) => {
    assert.equal(filter['settlement.status'], 'cancelled'); assert.deepEqual(filter['cancellation.cancelledAt'], { $ne: null });
    return query([request]);
  });
  let record = { _id: recordId, student: studentId, term: termId, amount: 2400, kind: 'payment', status: 'succeeded', reference: 'REF-1' };
  t.mock.method(FinancialRecord, 'findById', () => query(record));
  t.mock.method(Student, 'findById', () => query(student));
  t.mock.method(Staff, 'find', (filter) => {
    assert.deepEqual(filter, { role: 'coordinator', accountStatus: 'active' }); return query([coordinator]);
  });
  const rows = new Map();
  t.mock.method(Notification, 'updateOne', async (filter, update) => rows.set(filter.dedupeKey, update.$setOnInsert));
  await generateFinancialReversalNotifications();
  await generateFinancialReversalNotifications();
  assert.equal(rows.size, 1);
  const [notice] = rows.values();
  assert.equal(notice.recipient, coordinator._id);
  assert.equal(notice.type, 'financial_reversal_requested');
  assert.equal(notice.link, `/financial-records/${recordId}`);
  record = { ...record, status: 'refunded' };
  const writes = t.mock.method(Notification, 'updateOne', async () => assert.fail('completed reversal must not create a new alert'));
  await generateFinancialReversalNotifications();
  assert.equal(writes.mock.callCount(), 0);
});

test('revoked extra hours notify students about automatically rejected pending slot changes', async (t) => {
  const { session, request, rows } = fixture(t, true);
  const item = { _id: 'item', source: 'extra_hours', state: 'active', extraHoursRequest: requestId, sections: {} };
  const schedule = { _id: 'schedule', student: studentId, term: termId, state: 'draft', revision: 1,
    credit: { approvedExtraHours: 3 }, items: [item], save: async () => {} };
  request.requestedHours = 3;
  t.mock.method(Schedule, 'find', () => query([schedule]));
  t.mock.method(SlotChangeRequest, 'find', (filter) => {
    assert.equal(filter.status, 'pending');
    return query([{ _id: 'slot-request', student: studentId, courseCode: 'CSEN 915' }]);
  });
  t.mock.method(SlotChangeRequest, 'updateMany', async () => ({ modifiedCount: 1 }));
  t.mock.method(ScheduleActivity, 'create', async () => {});
  t.mock.method(WorkflowService, 'recomputeForTerm', async () => {});
  await revokeUnprocessedExtraHours(request, coordinator, 'Course removed.', new Date(), session);
  assert.equal(item.state, 'revoked');
  const [notice] = rows.values();
  assert.equal(notice.type, 'slot_change_decided');
  assert.equal(notice.recipient, studentId);
  assert.match(notice.message, /CSEN 915.*rejected automatically.*revoked/);
  assert.equal(notice.link, '/student/slot-changes/new?tab=history');
});
