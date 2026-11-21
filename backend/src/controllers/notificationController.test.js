import { test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { Notification, SlotChangeRequest, FinancialRecord, ExtraHoursRequest } from '../models/index.js';
import { listMyNotifications, getUnreadCount, markNotificationRead, markNotificationUnread, markAllNotificationsRead } from './notificationController.js';

const id = () => new mongoose.Types.ObjectId();
const owner = id();
const query = (value) => ({ sort() { return this; }, limit() { return this; }, select() { return this; }, lean: async () => value });
const response = () => ({ body: null, set() {}, json(value) { this.body = value; } });
const note = (overrides = {}) => ({ _id: id(), recipient: owner, type: 'payment_succeeded', title: 'Payment received', message: 'Your payment succeeded.', createdAt: new Date('2026-11-16T12:00:00Z'), readAt: null, ...overrides });

test('search is literal, case insensitive, recipient-scoped and combined with unread/cursor filters', async (t) => {
  const previous = note();
  t.mock.method(Notification, 'find', (filter) => {
    assert.equal(filter.recipient, owner);
    assert.equal(filter.readAt, null);
    assert.equal(filter.$or[1]._id.$lt, String(previous._id));
    const fields = filter.$and[0].$or;
    for (const [field, condition] of fields.map((entry) => Object.entries(entry)[0])) {
      assert.ok(['title', 'message'].includes(field));
      const regex = new RegExp(condition.$regex, condition.$options);
      assert.ok(regex.test('Paid (USD) [10]+.*?'));
      assert.ok(!regex.test('Paid USD 100'));
    }
    return query([]);
  });
  t.mock.method(Notification, 'countDocuments', async () => 7);
  const res = response();
  await listMyNotifications({ user: { _id: owner }, query: { search: '  (usd) [10]+.*?  ', unreadOnly: 'true',
    cursor: Buffer.from(JSON.stringify({ id: previous._id, createdAt: previous.createdAt })).toString('base64url') } }, res);
  assert.equal(res.body.unreadCount, 7);
  await assert.rejects(listMyNotifications({ user: { _id: owner }, query: { search: 'a'.repeat(201) } }, response()), { status: 400 });
});

test('action-required pagination scans past resolved work and includes read pending requests', async (t) => {
  const rows = Array.from({ length: 104 }, (_, index) => note({ type: 'slot_change_submitted', entity: { id: id() },
    createdAt: new Date(Date.UTC(2026, 10, 16, 12, 0, 104 - index)), readAt: new Date() }));
  const pendingRows = [rows[99], rows[101], rows[103]];
  t.mock.method(Notification, 'find', (filter) => {
    assert.equal(filter.recipient, owner);
    let result = rows;
    if (filter.$or) result = rows.filter((row) => row.createdAt < filter.$or[0].createdAt.$lt);
    return { ...query(null), limit(size) { return query(result.slice(0, size)); } };
  });
  t.mock.method(SlotChangeRequest, 'find', (filter) => query(pendingRows.filter((row) => filter._id.$in.includes(row.entity.id)).map((row) => ({ _id: row.entity.id }))));
  t.mock.method(Notification, 'countDocuments', async () => 0);
  const res = response();
  const req = { user: { _id: owner }, query: { actionRequiredOnly: 'true', limit: '2' } };
  await listMyNotifications(req, res);
  assert.deepEqual(res.body.notifications.map((row) => row.id), pendingRows.slice(0, 2).map((row) => row._id));
  assert.ok(res.body.notifications.every((row) => row.actionRequired && row.isRead));
  assert.ok(res.body.nextCursor);
  await listMyNotifications({ ...req, query: { ...req.query, cursor: res.body.nextCursor } }, res);
  assert.deepEqual(res.body.notifications.map((row) => row.id), [rows[103]._id]);
  assert.equal(res.body.nextCursor, null);
});

test('mark-unread is recipient-scoped, idempotent, and preserves pending action state', async (t) => {
  const existing = note({ type: 'slot_change_submitted', entity: { id: id() } });
  t.mock.method(Notification, 'findOneAndUpdate', (filter, update) => {
    assert.deepEqual(filter, { _id: String(existing._id), recipient: owner });
    assert.deepEqual(update, { $set: { readAt: null } });
    return query(existing);
  });
  t.mock.method(SlotChangeRequest, 'find', () => query([{ _id: existing.entity.id }]));
  const req = { user: { _id: owner }, params: { id: String(existing._id) } };
  for (let index = 0; index < 2; index++) {
    const res = response();
    await markNotificationUnread(req, res);
    assert.equal(res.body.isRead, false);
    assert.equal(res.body.actionRequired, true);
  }
  t.mock.method(Notification, 'findOneAndUpdate', () => query(null));
  t.mock.method(Notification, 'findOne', () => query(null));
  await assert.rejects(markNotificationUnread(req, response()), { status: 404 });
  await assert.rejects(markNotificationUnread({ ...req, params: { id: 'invalid' } }, response()), { status: 400 });
});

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
