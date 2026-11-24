/**
 * Reqs 5, 13, 117–121. In-app notification + optional email delivery status.
 * dedupeKey makes reminders / warnings idempotent, e.g.
 *   `deadline-reminder:<scheduleId>:48h`, `probation-warning:<studentId>:<termId>`.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ObjectId, baseOptions, entityRefSchema } from './_shared.js';

const { Schema } = mongoose;

const notificationSchema = new Schema(
  {
    recipient: { type: ObjectId, ref: 'User', required: true },
    type: { type: String, enum: E.values(E.NOTIFICATION_TYPES), required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    message: { type: String, required: true, trim: true, maxlength: 2000 },
    entity: entityRefSchema,                 // what it is about
    link: { type: String, trim: true },      // front-end route, e.g. '/student/slot-changes/123'

    readAt: { type: Date, default: null },   // null = unread

    email: {
      requested: { type: Boolean, default: false },
      status: { type: String, enum: ['pending', 'sent', 'failed', 'skipped'], default: 'skipped' },
      sentAt: Date,
      error: String,
      attempts: { type: Number, default: 0 },
      nextAttemptAt: Date,
      claimedUntil: Date,
      claimToken: String,
    },

    dedupeKey: { type: String, trim: true },
  },
  { ...baseOptions, timestamps: { createdAt: true, updatedAt: false } },
);

notificationSchema.index({ recipient: 1, readAt: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, createdAt: -1, _id: -1 });
notificationSchema.index(
  { dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } },
);
notificationSchema.index({ 'email.status': 1, createdAt: 1 }); // email worker

notificationSchema.virtual('isRead').get(function isRead() {
  return Boolean(this.readAt);
});

export default mongoose.model('Notification', notificationSchema);
