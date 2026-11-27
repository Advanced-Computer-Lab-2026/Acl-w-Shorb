import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Student, Staff, Notification, FinancialRecord, ExtraHoursRequest, SwapRequest } from '../models/index.js';
import { notify, createNotification, resolveNotificationLinks } from './notificationService.js';

const query = (value) => ({ session() { return this; }, select() { return this; }, lean: async () => value });
const owner = { _id: '000000000000000000000001', fullName: 'Student', studentId: '64-12345', studentType: 'advising', accountStatus: 'active', assignedAdvisor: '000000000000000000000002' };
const context = { studentId: owner._id, entity: { kind: 'ExtraHoursRequest', id: '000000000000000000000003' }, message: 'Your request was approved.' };

test('student events use the persisted owner and suppress wrong student types', async (t) => {
  let student = owner;
  t.mock.method(Student, 'findById', (id) => { assert.equal(id, owner._id); return query(student); });
  const writes = t.mock.method(Notification, 'updateOne', async (filter, update) => {
    assert.equal(update.$setOnInsert.recipient, owner._id);
    assert.equal(update.$setOnInsert.message, context.message);
    assert.equal(update.$setOnInsert.email, undefined, 'ordinary events do not request email');
  });
  await notify('extra_hours_decided', context);
  await notify('swap_opened', context);
  student = { ...owner, studentType: 'normal' };
  await notify('extra_hours_decided', context);
  student = { ...owner, accountStatus: 'deactivated' };
  await notify('extra_hours_decided', context);
  student = null;
  await notify('extra_hours_decided', context);
  assert.equal(writes.mock.callCount(), 1);
});

test('staff events select only the current active advisor or active coordinators', async (t) => {
  t.mock.method(Student, 'findById', () => query(owner));
  const filters = [];
  t.mock.method(Staff, 'find', (filter) => { filters.push(filter); return query([{ _id: owner.assignedAdvisor }]); });
  const writes = t.mock.method(Notification, 'updateOne', async () => {});
  await notify('slot_change_submitted', context);
  await notify('extra_hours_requested', context);
  await notify('advisor_assigned_student', { ...context, advisorId: owner.assignedAdvisor, occurrence: 'assignment-2' });
  assert.deepEqual(filters[0], { _id: owner.assignedAdvisor, role: 'advisor', 'advising.isMember': true, accountStatus: 'active' });
  assert.deepEqual(filters[1], { role: 'coordinator', accountStatus: 'active' });
  assert.equal(writes.mock.callCount(), 3);
});

test('occurrence keys preserve read status on replay and allow subsequent transitions', async (t) => {
  t.mock.method(Student, 'findById', () => query(owner));
  const rows = new Map();
  const session = {};
  t.mock.method(Notification, 'updateOne', async (filter, update, options) => {
    assert.equal(options.session, session);
    assert.equal(update.$set, undefined);
    if (!rows.has(filter.dedupeKey)) rows.set(filter.dedupeKey, { ...update.$setOnInsert, readAt: new Date() });
  });
  await notify('schedule_reopened', { ...context, occurrence: 2 }, { session });
  await notify('schedule_reopened', { ...context, occurrence: 2 }, { session });
  await notify('schedule_reopened', { ...context, occurrence: 3 }, { session });
  assert.equal(rows.size, 2);
  assert.ok([...rows.values()].every((row) => row.readAt && row.link === null));
});

test('legacy reopen notices are text-only and reminders keep their destinations', async () => {
  const notices = await resolveNotificationLinks([
    { type: 'schedule_reopened', link: '/student/schedule' },
    { type: 'advising_deadline_reminder', link: '/students?studentType=advising' },
    { type: 'probation_warning', link: '/student/academic-history' },
  ]);
  assert.deepEqual(notices.map((notice) => notice.link), [null, '/students?studentType=advising', '/student/academic-history']);
});

test('swap notifications link only to the recipient’s still-open request', async (t) => {
  const ids = ['open', 'completed', 'withdrawn', 'revoked', 'expired', 'pastDue', 'otherOwner', 'missing'];
  const notices = ids.map((id) => ({
    type: 'swap_opened',
    entity: { kind: 'SwapRequest', id },
    link: '/student/swaps',
  }));
  const requests = ids.slice(0, -1).map((_id) => ({
    _id,
    requester: _id === 'otherOwner' ? 'another student' : owner._id,
    status: ['pastDue', 'otherOwner'].includes(_id) ? 'open' : _id,
    expiresAt: _id === 'pastDue' ? new Date(0) : new Date(Date.now() + 60_000),
  }));
  const find = t.mock.method(SwapRequest, 'find', (filter) => {
    assert.deepEqual(filter._id.$in, ids);
    return query(requests.filter((request) => request.requester === filter.requester
      && request.status === filter.status && request.expiresAt > filter.expiresAt.$gt));
  });

  const linked = await resolveNotificationLinks(notices, { user: owner });

  assert.deepEqual(linked, notices.map((notice, index) => ({
    ...notice, link: index === 0 ? '/student/swaps?tab=mine' : null,
  })));
  assert.equal(find.mock.callCount(), 1);
});

test('notification write failures propagate to the transaction', async (t) => {
  t.mock.method(Student, 'findById', () => query(owner));
  t.mock.method(Notification, 'updateOne', async () => { throw new Error('write failed'); });
  await assert.rejects(notify('schedule_processed', context, { session: {} }), /write failed/);
  await assert.rejects(createNotification({}), /occurrence key/);
  await assert.rejects(notify('unknown', context), /Unknown notification/);
});

test('graduation submissions link coordinators to the new review page', async (t) => {
  t.mock.method(Student, 'findById', () => query(owner));
  t.mock.method(Staff, 'find', () => query([{ _id: 'coordinator' }]));
  t.mock.method(Notification, 'updateOne', async (filter, update) => {
    assert.equal(update.$setOnInsert.link, `/coordinator/graduation-plans/${context.entity.id}`);
    assert.equal(update.$setOnInsert.recipient, 'coordinator');
  });
  await notify('graduation_plan_submitted', { ...context, entity: { kind: 'GraduationPlan', id: context.entity.id } });
});

test('all student-story events are restricted to the owning student and relevant student type', async (t) => {
  const normalEvents = ['swap_opened', 'swap_completed', 'schedule_processed'];
  const advisingEvents = ['schedule_ready_for_review', 'schedule_processed', 'schedule_reopened', 'slot_change_decided',
    'extra_hours_decided', 'payment_succeeded', 'payment_failed', 'deferred_charge_created', 'deferred_charge_cancelled',
    'refund_issued', 'graduation_plan_decided', 'exit_exam_decided'];
  let currentOwner;
  let actual;
  t.mock.method(Student, 'findById', () => query(currentOwner));
  t.mock.method(Notification, 'updateOne', async (filter, update) => {
    assert.equal(update.$setOnInsert.recipient, owner._id);
    assert.equal(update.$setOnInsert.email, undefined);
    actual.push(update.$setOnInsert.type);
  });
  for (const [studentType, expected] of [['normal', normalEvents], ['advising', advisingEvents]]) {
    currentOwner = { ...owner, studentType };
    actual = [];
    for (const type of new Set([...normalEvents, ...advisingEvents])) await notify(type, context);
    assert.deepEqual(new Set(actual), new Set(expected), `${studentType} only receives relevant events`);
  }
});

test('extra-hours decisions and financial outcomes link to the correct request view', async (t) => {
  t.mock.method(Student, 'findById', () => query(owner));
  const links = [];
  t.mock.method(Notification, 'updateOne', async (filter, update) => links.push(update.$setOnInsert.link));
  await notify('extra_hours_decided', { ...context, decision: 'approved' });
  await notify('extra_hours_decided', { ...context, decision: 'rejected' });
  assert.equal(links[0], `/extra-hours/${context.entity.id}`);
  assert.equal(links[1], `/extra-hours/${context.entity.id}`);
  for (const type of ['payment_succeeded', 'payment_failed', 'deferred_charge_cancelled', 'deferred_charge_created']) {
    await notify(type, { ...context, entity: { kind: 'FinancialRecord', id: 'financial-record-id' }, extraHoursRequestId: 'actual-request-id' });
    assert.equal(links.at(-1), '/extra-hours/actual-request-id');
  }
  await notify('refund_issued', context);
  assert.equal(links.at(-1), '/student/transaction-history', 'refunds genuinely change transaction history');
});

test('existing notification links resolve by persisted request state and financial record relationship', async (t) => {
  const decision = { type: 'extra_hours_decided', entity: { kind: 'ExtraHoursRequest', id: 'request' }, link: '/student/extra-hours/request' };
  const payment = { type: 'payment_failed', entity: { kind: 'FinancialRecord', id: 'transaction' }, link: '/student/transaction-history' };
  const refund = { type: 'refund_issued', link: '/student/transaction-history' };
  let request = { _id: 'request', decision: { status: 'approved' } };
  t.mock.method(FinancialRecord, 'find', () => query([{ _id: 'transaction', extraHoursRequest: 'request' }]));
  t.mock.method(ExtraHoursRequest, 'find', () => query(request ? [request] : []));
  let linked = await resolveNotificationLinks([decision, payment, refund]);
  assert.equal(linked[0].link, '/extra-hours/request', 'legacy approval links use the unified request detail page');
  assert.equal(linked[1].link, '/extra-hours/request');
  assert.equal(linked[2].link, refund.link);
  request.cancellation = { cancelledAt: new Date() };
  linked = await resolveNotificationLinks([decision]);
  assert.equal(linked[0].link, '/extra-hours/request', 'coordinator cancellations use the same request detail page');
  request = { _id: 'request', decision: { status: 'rejected' } };
  assert.equal((await resolveNotificationLinks([decision]))[0].link, '/extra-hours/request');
  request = null;
  assert.equal((await resolveNotificationLinks([decision]))[0].link, null, 'removed requests have no broken action link');
});
