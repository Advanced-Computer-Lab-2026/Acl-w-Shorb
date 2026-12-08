/**
 * Sprint 3 B8 (Bachleor.md): in-app notifications for bachelor topics (never email). Written with the action that
 * causes them, inside its transaction when there is one. The inbox shows title, message and a "View details" link.
 */
import * as E from '../constants/index.js';
import { Notification, Staff } from '../models/index.js';

const clip = (text) => (text.length > 2000 ? `${text.slice(0, 1997)}...` : text);

/** One notification per recipient id. */
export async function notifyUsers(recipientIds, { type, title, message, link, entity }, session = null) {
  const ids = [...new Set(recipientIds.map(String))];
  if (!ids.length) return;
  await Notification.insertMany(ids.map((recipient) => ({
    recipient, type, title, message: clip(message), link, entity, email: { requested: false, status: 'skipped' },
  })), { session });
}

/** Every active Coordinator. */
export async function notifyCoordinators(content, session = null) {
  const coordinators = await Staff.find({ role: E.ROLES.COORDINATOR, accountStatus: E.ACCOUNT_STATUS.ACTIVE }).select('_id').session(session).lean();
  await notifyUsers(coordinators.map((c) => c._id), content, session);
}

/** B2/B6: students whose ranking held a topic that was withdrawn or changed. */
export function notifyRankers(studentIds, topic, message, session = null) {
  return notifyUsers(studentIds, {
    type: E.NOTIFICATION_TYPES.BACHELOR_TOPIC_CHANGED,
    title: `A topic you ranked changed: ${topic.title}`,
    message,
    link: '/student/bachelor/ranking',
    entity: { kind: 'BachelorTopic', id: topic._id },
  }, session);
}

/** "28 Dec 2026, 23:59" in Cairo time, for notification text. */
export const cairoDateTime = (date) => new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo' }).format(new Date(date));
