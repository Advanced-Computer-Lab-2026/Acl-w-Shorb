import mongoose from 'mongoose';
import Notification from '../models/Notification.js';
import httpError from '../utils/httpError.js';
import { notificationPresentation, resolveNotificationLinks } from '../services/notificationService.js';
import { ExtraHoursRequest, ExitExamRequest, FinancialRecord, GraduationPlan, MandatoryCourseRemovalRequest, SlotChangeRequest, Schedule } from '../models/index.js';
import { financialReversalNeedsAction } from '../services/financialReversalService.js';
import { NOTIFICATION_TYPES, ROLES, TERM_DEADLINES } from '../constants/index.js';
import { isBeforeDeadline } from '../services/termService.js';
import { activeTermFor } from '../services/scheduleService.js';
import { slotChangeStudentScope } from '../services/slotChangeRequestReviewService.js';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

async function notificationAccess(notifications, user) {
  const access = { user };
  if (user.role === ROLES.ADVISOR) {
    const ids = notifications.filter((notice) => notice.type === NOTIFICATION_TYPES.SLOT_CHANGE_SUBMITTED
      || notice.type === NOTIFICATION_TYPES.SLOT_CHANGE_WITHDRAWN).map((notice) => notice.entity?.id).filter(Boolean);
    if (ids.length) {
      const requests = await SlotChangeRequest.find({ _id: { $in: ids } }).select('_id student')
        .populate({ path: 'student', select: '_id', match: slotChangeStudentScope(user) }).lean();
      access.accessibleSlotChangeIds = new Set(requests.filter((request) => request.student).map((request) => String(request._id)));
    }
  }
  if (user.role === ROLES.STUDENT && notifications.some((notice) => notice.entity?.id
    && (notice.type === NOTIFICATION_TYPES.SCHEDULE_READY_FOR_REVIEW || notice.type === NOTIFICATION_TYPES.SCHEDULE_PROCESSED))) {
    access.activeTermId = await activeTermFor(user).catch((error) => {
      if (error.status !== 404) throw error;
      return null;
    });
  }
  return access;
}

// Resolve pending work from its source, so read receipts cannot approve or dismiss a task.
async function pendingNotificationIds(notifications, { accessibleSlotChangeIds, activeTermId }) {
  const sources = [
    [ExtraHoursRequest, 'extra_hours_requested', { 'decision.status': 'pending' }],
    [ExitExamRequest, 'exit_exam_requested', { 'decision.status': 'pending' }],
    [GraduationPlan, 'graduation_plan_submitted', { status: 'submitted' }],
    [MandatoryCourseRemovalRequest, 'mandatory_removal_requested', { 'decision.status': 'pending' }],
    [SlotChangeRequest, 'slot_change_submitted', { status: 'pending' }],
    [Schedule, 'schedule_ready_for_review', { state: 'ready_for_review' }],
  ];
  const pending = new Set();
  const now = new Date();
  await Promise.all(sources.map(async ([Model, type, filter]) => {
    const ids = notifications.filter((n) => n.type === type).map((n) => n.entity?.id)
      .filter((id) => id && (Model !== SlotChangeRequest || !accessibleSlotChangeIds || accessibleSlotChangeIds.has(String(id))));
    const isScheduleReview = type === 'schedule_ready_for_review';
    if (!ids.length || (isScheduleReview && activeTermId === null)) return;
    const query = Model.find({ _id: { $in: ids }, ...filter, ...(isScheduleReview && activeTermId ? { term: activeTermId } : {}) });
    if (isScheduleReview) query.select('_id term').populate('term', 'advisingDeadline termEnd');
    else query.select('_id');
    for (const entity of await query.lean()) {
      if (isScheduleReview && (!entity.term || !isBeforeDeadline(entity.term, TERM_DEADLINES.ADVISING, now))) continue;
      pending.add(`${type}:${entity._id}`);
    }
  }));
  const reversalIds = notifications.filter((n) => n.type === 'financial_reversal_requested').map((n) => n.entity?.id).filter(Boolean);
  if (reversalIds.length) {
    const records = await FinancialRecord.find({ _id: { $in: reversalIds } }).lean();
    const requests = await ExtraHoursRequest.find({ _id: { $in: records.map((r) => r.extraHoursRequest) } }).lean();
    const byId = new Map(requests.map((request) => [String(request._id), request]));
    records.filter((record) => financialReversalNeedsAction(record, byId.get(String(record.extraHoursRequest))))
      .forEach((record) => pending.add(`financial_reversal_requested:${record._id}`));
  }
  const groups = new Map();
  for (const notification of notifications) {
    if (!pending.has(`${notification.type}:${notification.entity?.id}`)) continue;
    const filter = { recipient: notification.recipient, type: notification.type,
      'entity.kind': notification.entity.kind ?? null, 'entity.id': notification.entity.id };
    groups.set(JSON.stringify(filter), filter);
  }
  if (!groups.size) return new Set();
  // Search the whole inbox: filters, older pages and read receipts must not revive a superseded alert.
  const latest = await Notification.aggregate([
    { $match: { $or: [...groups.values()] } },
    { $sort: { createdAt: -1, _id: -1 } },
    { $group: { _id: { recipient: '$recipient', type: '$type', kind: '$entity.kind', entityId: '$entity.id' },
      notificationId: { $first: '$_id' } } },
  ]);
  return new Set(latest.map((notification) => String(notification.notificationId)));
}

function notificationView(notification) {
  return {
    id: notification._id,
    type: notification.type,
    title: notification.title,
    message: notification.message,
    entity: notification.entity || null,
    link: notification.link || null,
    readAt: notification.readAt,
    isRead: Boolean(notification.readAt),
    createdAt: notification.createdAt,
    ...notificationPresentation(notification.type),
  };
}

export async function latestUnreadAction(user) {
  const notices = await Notification.find({ recipient: user._id, readAt: null })
    .sort({ createdAt: -1, _id: -1 }).limit(30).select('recipient type title entity').lean();
  const pending = await pendingNotificationIds(notices, await notificationAccess(notices, user));
  return notices.find(({ _id }) => pending.has(String(_id)))?.title ?? null;
}

function readLimit(value) {
  if (value == null || value === '') return DEFAULT_LIMIT;
  const limit = Number(value);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    throw httpError(400, `Limit must be an integer between 1 and ${MAX_LIMIT}`);
  }
  return limit;
}

// GET /api/notifications?unreadOnly=true&limit=20
export async function listMyNotifications(req, res) {
  const limit = readLimit(req.query.limit);
  const filter = { recipient: req.user._id };
  if (req.query.unreadOnly === 'true') filter.readAt = null;
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  if (search.length > 200) throw httpError(400, 'Search must be 200 characters or fewer');
  if (search) {
    const literal = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$and = [{ $or: [{ title: { $regex: literal, $options: 'i' } }, { message: { $regex: literal, $options: 'i' } }] }];
  }
  if (req.query.cursor) {
    let cursor;
    try { cursor = JSON.parse(Buffer.from(req.query.cursor, 'base64url').toString()); } catch { /* validated below */ }
    if (!cursor || !mongoose.isValidObjectId(cursor.id) || !Number.isFinite(Date.parse(cursor.createdAt))) {
      throw httpError(400, 'Invalid notification cursor');
    }
    const createdAt = new Date(cursor.createdAt);
    filter.$or = [{ createdAt: { $lt: createdAt } }, { createdAt, _id: { $lt: cursor.id } }];
  }

  const actionRequiredOnly = req.query.actionRequiredOnly === 'true';
  let notifications;
  let pending;
  if (actionRequiredOnly) {
    // Filter against live task status before pagination, including older pending work.
    notifications = [];
    pending = new Set();
    const scan = { ...filter };
    while (notifications.length <= limit) {
      const batch = await Notification.find(scan).sort({ createdAt: -1, _id: -1 }).limit(MAX_LIMIT).lean();
      const batchPending = await pendingNotificationIds(batch, await notificationAccess(batch, req.user));
      batchPending.forEach((key) => pending.add(key));
      notifications.push(...batch.filter((n) => batchPending.has(String(n._id))));
      if (batch.length < MAX_LIMIT) break;
      const last = batch.at(-1);
      scan.$or = [{ createdAt: { $lt: last.createdAt } }, { createdAt: last.createdAt, _id: { $lt: last._id } }];
    }
  } else {
    notifications = await Notification.find(filter).sort({ createdAt: -1, _id: -1 }).limit(limit + 1).lean();
  }

  const hasMore = notifications.length > limit;
  const page = notifications.slice(0, limit);
  const last = page.at(-1);
  const access = await notificationAccess(page, req.user);
  pending ??= await pendingNotificationIds(page, access);
  res.set('Cache-Control', 'private, no-store');
  res.json({
    notifications: (await resolveNotificationLinks(page, access)).map((notification) => ({ ...notificationView(notification),
      actionRequired: pending.has(String(notification._id)) })),
    unreadCount: await Notification.countDocuments({ recipient: req.user._id, readAt: null }),
    nextCursor: hasMore ? Buffer.from(JSON.stringify({ id: last._id, createdAt: last.createdAt })).toString('base64url') : null,
    limit,
    unreadOnly: req.query.unreadOnly === 'true',
    actionRequiredOnly,
  });
}

export async function getUnreadCount(req, res) {
  res.set('Cache-Control', 'private, no-store');
  res.json({ unreadCount: await Notification.countDocuments({ recipient: req.user._id, readAt: null }) });
}

// PATCH /api/notifications/:id/read
export async function markNotificationRead(req, res) {
  return setNotificationReadState(req, res, true);
}

// PATCH /api/notifications/:id/unread
export async function markNotificationUnread(req, res) {
  return setNotificationReadState(req, res, false);
}

async function setNotificationReadState(req, res, read) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw httpError(400, 'Notification ID is invalid');
  }

  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, recipient: req.user._id, ...(read ? { readAt: null } : {}) },
    { $set: { readAt: read ? new Date() : null } },
    { new: true },
  ).lean();

  const existing = notification || await Notification.findOne({ _id: req.params.id, recipient: req.user._id }).lean();
  if (!existing) throw httpError(404, 'Notification not found');
  const access = await notificationAccess([existing], req.user);
  const pending = await pendingNotificationIds([existing], access);
  const [linked] = await resolveNotificationLinks([existing], access);
  res.json({ ...notificationView(linked), actionRequired: pending.has(String(existing._id)) });
}

// PATCH /api/notifications/read-all
export async function markAllNotificationsRead(req, res) {
  const result = await Notification.updateMany(
    { recipient: req.user._id, readAt: null },
    { $set: { readAt: new Date() } },
  );

  res.json({ updatedCount: result.modifiedCount });
}
