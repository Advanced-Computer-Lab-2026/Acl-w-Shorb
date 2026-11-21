import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Student, Staff, Notification } from '../models/index.js';
import { notify, createNotification } from './notificationService.js';

const query = (value) => ({ session() { return this; }, lean: async () => value });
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
  assert.ok([...rows.values()].every((row) => row.readAt));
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
