import { test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { AcademicTerm, Notification, SlotChangeRequest, FinancialRecord, ExtraHoursRequest, Schedule, GraduationPlan, ExitExamRequest, MandatoryCourseRemovalRequest } from '../models/index.js';
import { listMyNotifications, getUnreadCount, markNotificationRead, markNotificationUnread, markAllNotificationsRead } from './notificationController.js';

const id = () => new mongoose.Types.ObjectId();
const owner = id();
const query = (value) => ({ sort() { return this; }, limit() { return this; }, select() { return this; }, populate() { return this; }, lean: async () => value });
const openTerm = { advisingDeadline: new Date('2099-01-01') };
const response = () => ({ body: null, set() {}, json(value) { this.body = value; } });
const note = (overrides = {}) => ({ _id: id(), recipient: owner, type: 'payment_succeeded', title: 'Payment received', message: 'Your payment succeeded.', createdAt: new Date('2026-11-16T12:00:00Z'), readAt: null, ...overrides });

// Emulate the inbox's aggregate lookup against all stored rows, not only the displayed page.
function mockLatest(t, rows) {
  t.mock.method(Notification, 'aggregate', async ([match, sort, group]) => {
    assert.deepEqual(sort, { $sort: { createdAt: -1, _id: -1 } });
    assert.deepEqual(group, { $group: { _id: { recipient: '$recipient', type: '$type', kind: '$entity.kind', entityId: '$entity.id' },
      notificationId: { $first: '$_id' } } });
    const matches = rows.filter((row) => match.$match.$or.some((filter) => {
      assert.deepEqual(Object.keys(filter).sort(), ['entity.id', 'entity.kind', 'recipient', 'type']);
      return String(row.recipient) === String(filter.recipient) && row.type === filter.type
        && (row.entity?.kind ?? null) === filter['entity.kind'] && String(row.entity?.id) === String(filter['entity.id']);
    })).sort((a, b) => b.createdAt - a.createdAt || String(b._id).localeCompare(String(a._id)));
    const latest = new Map();
    for (const row of matches) {
      const key = [row.recipient, row.type, row.entity?.kind, row.entity?.id].join(':');
      if (!latest.has(key)) latest.set(key, { notificationId: row._id });
    }
    return [...latest.values()];
  });
}

test('only the latest occurrence requires action when the same work becomes pending again', async (t) => {
  for (const [Model, type, kind] of [
    [Schedule, 'schedule_ready_for_review', 'Schedule'],
    [GraduationPlan, 'graduation_plan_submitted', 'GraduationPlan'],
    [ExtraHoursRequest, 'extra_hours_requested', 'ExtraHoursRequest'],
    [ExitExamRequest, 'exit_exam_requested', 'ExitExamRequest'],
    [MandatoryCourseRemovalRequest, 'mandatory_removal_requested', 'MandatoryCourseRemovalRequest'],
    [SlotChangeRequest, 'slot_change_submitted', 'SlotChangeRequest'],
  ]) {
    await t.test(type, async (sub) => {
      const entity = { kind, id: id() };
      const old = note({ type, entity });
      const latest = note({ type, entity, createdAt: new Date(old.createdAt.getTime() + 1000), readAt: new Date() });
      const separateRequest = note({ type, entity: { kind, id: id() } });
      const rows = [old, separateRequest,
        note({ type, entity, recipient: id(), createdAt: new Date('2026-11-20') }),
        note({ type, entity: { kind: 'OtherKind', id: entity.id }, createdAt: new Date('2026-11-20') }),
        note({ type: 'other_action', entity, createdAt: new Date('2026-11-20') }),
      ];
      let displayed = [old];
      let pending = true;
      mockLatest(sub, rows);
      sub.mock.method(Notification, 'find', () => query(displayed));
      sub.mock.method(Notification, 'countDocuments', async () => 2);
      sub.mock.method(Model, 'find', () => query(pending ? [
        { _id: entity.id, term: openTerm }, { _id: separateRequest.entity.id, term: openTerm },
      ] : []));
      const req = { user: { _id: owner }, query: {} };
      const res = response();
      await listMyNotifications(req, res);
      assert.equal(res.body.notifications[0].actionRequired, true);
      pending = false;
      await listMyNotifications(req, res);
      assert.equal(res.body.notifications[0].actionRequired, false);
      pending = true;
      rows.push(latest);
      displayed = [latest, old, separateRequest];
      await listMyNotifications(req, res);
      assert.deepEqual(res.body.notifications.map((n) => n.actionRequired), [true, false, true]);
      assert.equal(res.body.notifications[0].isRead, true, 'reading the latest does not revive the older alert');
      await listMyNotifications({ ...req, query: { actionRequiredOnly: 'true' } }, res);
      assert.deepEqual(res.body.notifications.map((n) => n.id), [latest._id, separateRequest._id]);
      pending = false;
      await listMyNotifications(req, res);
      assert.ok(res.body.notifications.every((n) => !n.actionRequired));
    });
  }
});

test('hidden newer notifications supersede older entries in searches, unread views, pagination and read updates', async (t) => {
  const entity = { kind: 'Schedule', id: id() };
  const old = note({ type: 'schedule_ready_for_review', entity });
  const latest = note({ type: old.type, entity, readAt: new Date() });
  // Equal creation times use the same ObjectId tie-break as inbox pagination.
  assert.ok(String(latest._id) > String(old._id));
  mockLatest(t, [old, latest]);
  t.mock.method(Notification, 'find', () => query([old]));
  t.mock.method(Notification, 'countDocuments', async () => 1);
  t.mock.method(Schedule, 'find', () => query([{ _id: entity.id, term: openTerm }]));
  const cursor = Buffer.from(JSON.stringify({ id: latest._id, createdAt: latest.createdAt })).toString('base64url');
  for (const params of [{ search: 'previous review' }, { unreadOnly: 'true' }, { cursor }]) {
    const res = response();
    await listMyNotifications({ user: { _id: owner }, query: params }, res);
    assert.equal(res.body.notifications[0].actionRequired, false);
    await listMyNotifications({ user: { _id: owner }, query: { ...params, actionRequiredOnly: 'true' } }, res);
    assert.deepEqual(res.body.notifications, []);
  }
  let current;
  t.mock.method(Notification, 'findOneAndUpdate', (filter, update) => {
    current.readAt = update.$set.readAt;
    return query(current);
  });
  for (current of [old, latest]) {
    for (const update of [markNotificationRead, markNotificationUnread]) {
      const res = response();
      await update({ user: { _id: owner }, params: { id: String(current._id) } }, res);
      assert.equal(res.body.actionRequired, current === latest);
    }
  }
});

test('after the advising deadline only the student review badge clears', async (t) => {
  const review = note({ type: 'schedule_ready_for_review', entity: { kind: 'Schedule', id: id() }, link: '/student/schedule' });
  const slotChange = note({ type: 'slot_change_submitted', entity: { kind: 'SlotChangeRequest', id: id() } });
  const inbox = [review, slotChange];
  const schedule = { _id: review.entity.id, term: openTerm };
  mockLatest(t, inbox);
  t.mock.method(Notification, 'find', () => query(inbox));
  t.mock.method(Notification, 'countDocuments', async () => 2);
  t.mock.method(Schedule, 'find', () => query([schedule]));
  t.mock.method(SlotChangeRequest, 'find', () => query([{ _id: slotChange.entity.id }]));
  const req = { user: { _id: owner }, query: {} };
  const res = response();
  await listMyNotifications(req, res);
  assert.deepEqual(res.body.notifications.map((n) => n.actionRequired), [true, true]);

  schedule.term = { advisingDeadline: new Date('2000-01-01') };
  await listMyNotifications(req, res);
  assert.deepEqual(res.body.notifications.map((n) => n.actionRequired), [false, true]);
  assert.equal(res.body.notifications[0].link, review.link);
  await listMyNotifications({ ...req, query: { actionRequiredOnly: 'true' } }, res);
  assert.deepEqual(res.body.notifications.map((n) => n.id), [slotChange._id]);
});

test('historical notification links and badges reflect current recipient access', async (t) => {
  const termId = id();
  const cases = [
    { type: 'slot_change_submitted', kind: 'SlotChangeRequest', path: '/slot-change-requests', role: 'advisor', action: true },
    { type: 'slot_change_withdrawn', kind: 'SlotChangeRequest', path: '/slot-change-requests', role: 'advisor' },
    { type: 'extra_hours_decided', kind: 'ExtraHoursRequest', path: '/extra-hours', role: 'advisor' },
    { type: 'schedule_ready_for_review', kind: 'Schedule', path: '/student/schedule', role: 'student', action: true },
    { type: 'schedule_processed', kind: 'Schedule', path: '/student/schedule', role: 'student' },
  ];
  for (const { type, kind, path, role, action = false } of cases) {
    await t.test(type, async (sub) => {
      const entity = { kind, id: id() };
      const link = kind === 'Schedule' ? path : `${path}/${entity.id}`;
      const notice = note({ type, entity, link });
      const user = { _id: owner, role, advising: { isMember: true } };
      let stale = false;
      mockLatest(sub, [notice]);
      sub.mock.method(Notification, 'find', () => query([notice]));
      sub.mock.method(Notification, 'countDocuments', async () => Number(!notice.readAt));
      sub.mock.method(Notification, 'findOneAndUpdate', (filter, update) => {
        notice.readAt = update.$set.readAt;
        return query(notice);
      });
      if (kind === 'SlotChangeRequest') {
        sub.mock.method(SlotChangeRequest, 'find', (filter) => {
          if (filter.status) return query([{ _id: entity.id }]);
          return { ...query([{ _id: entity.id, student: stale ? null : { _id: id() } }]),
            populate(options) {
              assert.deepEqual(options.match, { studentType: 'advising', $and: [{ assignedAdvisor: owner }] });
              return this;
            },
          };
        });
      } else if (kind === 'ExtraHoursRequest') {
        sub.mock.method(ExtraHoursRequest, 'find', () => query([{ _id: entity.id }]));
      } else {
        sub.mock.method(AcademicTerm, 'findOne', () => Promise.resolve({ _id: termId }));
        sub.mock.method(Schedule, 'find', (filter) => {
          assert.equal(filter.term, user.workflow?.term ?? termId);
          return query(filter.term === termId ? [{ _id: entity.id, term: openTerm }] : []);
        });
      }

      const req = { user, query: {}, params: { id: String(notice._id) } };
      const res = response();
      for (stale of [false, true]) {
        user.advising.isMember = !stale;
        user.workflow = stale ? { term: id() } : undefined;
        const expectedLink = stale ? null : link;
        const expectedAction = !stale && action;
        await listMyNotifications(req, res);
        assert.equal(res.body.notifications[0].link, expectedLink);
        assert.equal(res.body.notifications[0].actionRequired, expectedAction);
        await listMyNotifications({ ...req, query: { actionRequiredOnly: 'true' } }, res);
        assert.deepEqual(res.body.notifications.map((item) => item.id), expectedAction ? [notice._id] : []);
        for (const update of [markNotificationRead, markNotificationUnread]) {
          await update(req, res);
          assert.equal(res.body.link, expectedLink);
          assert.equal(res.body.actionRequired, expectedAction);
        }
      }
    });
  }
});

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
  mockLatest(t, rows);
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
  mockLatest(t, [existing]);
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
  mockLatest(t, [pending, withdrawn]);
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
  const notification = note({ type: 'financial_reversal_requested', entity: { id: record._id } });
  const previous = note({ type: notification.type, entity: notification.entity, createdAt: new Date('2026-11-15') });
  mockLatest(t, [notification, previous]);
  t.mock.method(Notification, 'find', () => query([notification, previous]));
  t.mock.method(Notification, 'countDocuments', async () => 1);
  t.mock.method(FinancialRecord, 'find', () => query([record]));
  t.mock.method(ExtraHoursRequest, 'find', () => query([request]));
  const res = response();
  await listMyNotifications({ user: { _id: owner }, query: {} }, res);
  assert.equal(res.body.notifications[0].actionRequired, true);
  assert.equal(res.body.notifications[1].actionRequired, false);
  record.status = 'refunded';
  request.revokedAt = new Date();
  await listMyNotifications({ user: { _id: owner }, query: {} }, res);
  assert.equal(res.body.notifications[0].actionRequired, false);
});

test('mark-read returns current task status: pending work stays highlighted, resolved work clears', async (t) => {
  const requestId = id();
  const existing = note({ type: 'slot_change_submitted', entity: { id: requestId }, readAt: new Date() });
  mockLatest(t, [existing]);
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
