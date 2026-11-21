import { test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { Notification, SlotChangeRequest, FinancialRecord, ExtraHoursRequest } from '../models/index.js';
import { listMyNotifications, getUnreadCount, markNotificationRead, markAllNotificationsRead } from './notificationController.js';

const id = () => new mongoose.Types.ObjectId();
const owner = id();
const query = (value) => ({ sort() { return this; }, limit() { return this; }, select() { return this; }, lean: async () => value });
const response = () => ({ body: null, set() {}, json(value) { this.body = value; } });
const note = (overrides = {}) => ({ _id: id(), recipient: owner, type: 'payment_succeeded', title: 'Payment received', message: 'Your payment succeeded.', createdAt: new Date('2026-11-16T12:00:00Z'), readAt: null, ...overrides });

test('inbox pagination is stable for equal timestamps and unread count spans all pages', async (t) => {
  const notes = [note(), note(), note()].sort((a, b) => String(b._id).localeCompare(String(a._id)));
  const filters = [];
  t.mock.method(Notification, 'find', (filter) => { filters.push(filter); return query(filters.length === 1 ? notes : [notes[2]]); });
  t.mock.method(Notification, 'countDocuments', async (filter) => {
    assert.deepEqual(filter, { recipient: owner, readAt: null }); return 17;
  });
  const first = response();
  await listMyNotifications({ user: { _id: owner }, query: { limit: '2' } }, first);
  assert.equal(first.body.notifications.length, 2);
  assert.equal(first.body.unreadCount, 17);
  assert.ok(first.body.nextCursor);
  const next = response();
  await listMyNotifications({ user: { _id: owner }, query: { limit: '2', cursor: first.body.nextCursor } }, next);
  assert.equal(filters[1].recipient, owner);
  assert.equal(String(filters[1].$or[1]._id.$lt), String(notes[1]._id));
  assert.equal(next.body.notifications.length, 1);
  assert.equal(next.body.nextCursor, null);
});

test('inbox rejects invalid limits and cursors before querying', async () => {
  for (const params of [{ limit: 0 }, { limit: 101 }, { cursor: 'invalid' },
    { cursor: Buffer.from(JSON.stringify({ id: String(id()), createdAt: 'invalid' })).toString('base64url') }]) {
    await assert.rejects(listMyNotifications({ user: { _id: owner }, query: params }, response()), { status: 400 });
  }
});

test('action-required labels follow current request status independently of read status', async (t) => {
  const pending = note({ type: 'slot_change_submitted', entity: { id: id() }, readAt: new Date() });
  const withdrawn = note({ type: 'slot_change_submitted', entity: { id: id() } });
  t.mock.method(Notification, 'find', () => query([pending, withdrawn]));
  t.mock.method(Notification, 'countDocuments', async () => 1);
  t.mock.method(SlotChangeRequest, 'find', (filter) => {
    assert.equal(filter.status, 'pending'); return query([{ _id: pending.entity.id }]);
  });
  const res = response();
  await listMyNotifications({ user: { _id: owner }, query: {} }, res);
  assert.equal(res.body.notifications[0].actionRequired, true);
  assert.equal(res.body.notifications[0].isRead, true);
  assert.equal(res.body.notifications[1].actionRequired, false);
});

test('mark-read and bulk-read are scoped to the authenticated recipient', async (t) => {
  const existing = note({ readAt: new Date('2026-11-15T12:00:00Z') });
  t.mock.method(Notification, 'findOneAndUpdate', (filter) => {
    assert.equal(filter.recipient, owner); assert.equal(filter.readAt, null); return query(null);
  });
  t.mock.method(Notification, 'findOne', (filter) => { assert.equal(filter.recipient, owner); return query(existing); });
  const res = response();
  await markNotificationRead({ user: { _id: owner }, params: { id: String(existing._id) } }, res);
  assert.equal(res.body.readAt, existing.readAt, 'reading again preserves the first read timestamp');
  t.mock.method(Notification, 'updateMany', async (filter) => {
    assert.deepEqual(filter, { recipient: owner, readAt: null }); return { modifiedCount: 2 };
  });
  await markAllNotificationsRead({ user: { _id: owner } }, res);
  assert.equal(res.body.updatedCount, 2);
});

test('foreign notifications remain invisible and unread counts are recipient-scoped', async (t) => {
  t.mock.method(Notification, 'findOneAndUpdate', () => query(null));
  t.mock.method(Notification, 'findOne', () => query(null));
  await assert.rejects(markNotificationRead({ user: { _id: owner }, params: { id: String(id()) } }, response()), { status: 404 });
  t.mock.method(Notification, 'countDocuments', async (filter) => { assert.equal(filter.recipient, owner); return 5; });
  const res = response();
  await getUnreadCount({ user: { _id: owner } }, res);
  assert.deepEqual(res.body, { unreadCount: 5 });
});

test('financial reversal alerts stop requiring action after the charge is reversed', async (t) => {
  const requestId = id();
  const term = id();
  const record = { _id: id(), extraHoursRequest: requestId, student: owner, term, amount: 2400, kind: 'payment', status: 'succeeded' };
  const request = { _id: requestId, student: owner, term, decision: { status: 'approved' },
    cancellation: { cancelledAt: new Date() }, settlement: { status: 'cancelled', activeRecord: record._id } };
  t.mock.method(Notification, 'find', () => query([note({ type: 'financial_reversal_requested', entity: { id: record._id } })]));
  t.mock.method(Notification, 'countDocuments', async () => 1);
  t.mock.method(FinancialRecord, 'find', () => query([record]));
  t.mock.method(ExtraHoursRequest, 'find', () => query([request]));
  const res = response();
  await listMyNotifications({ user: { _id: owner }, query: {} }, res);
  assert.equal(res.body.notifications[0].actionRequired, true);
  record.status = 'refunded';
  request.revokedAt = new Date();
  await listMyNotifications({ user: { _id: owner }, query: {} }, res);
  assert.equal(res.body.notifications[0].actionRequired, false);
});

test('mark-read returns current task status: pending work stays highlighted, resolved work clears', async (t) => {
  const requestId = id();
  const existing = note({ type: 'slot_change_submitted', entity: { id: requestId }, readAt: new Date() });
  let pending = true;
  t.mock.method(Notification, 'findOneAndUpdate', () => query(existing));
  t.mock.method(SlotChangeRequest, 'find', () => query(pending ? [{ _id: requestId }] : []));
  const req = { user: { _id: owner }, params: { id: String(existing._id) } };
  const res = response();
  await markNotificationRead(req, res);
  assert.equal(res.body.isRead, true);
  assert.equal(res.body.actionRequired, true);
  pending = false;
  await markNotificationRead(req, res);
  assert.equal(res.body.actionRequired, false);
});
