import mongoose from 'mongoose';
import Notification from '../models/Notification.js';
import httpError from '../utils/httpError.js';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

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
  };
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

  const notifications = await Notification.find(filter)
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();

  res.json({
    notifications: notifications.map(notificationView),
    limit,
    unreadOnly: req.query.unreadOnly === 'true',
  });
}

// PATCH /api/notifications/:id/read
export async function markNotificationRead(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw httpError(400, 'Notification ID is invalid');
  }

  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, recipient: req.user._id },
    { $set: { readAt: new Date() } },
    { new: true },
  ).lean();

  if (!notification) throw httpError(404, 'Notification not found');
  res.json(notificationView(notification));
}

// PATCH /api/notifications/read-all
export async function markAllNotificationsRead(req, res) {
  const result = await Notification.updateMany(
    { recipient: req.user._id, readAt: null },
    { $set: { readAt: new Date() } },
  );

  res.json({ updatedCount: result.modifiedCount });
}
