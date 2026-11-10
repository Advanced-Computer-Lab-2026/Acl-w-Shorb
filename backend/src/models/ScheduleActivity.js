/**
 * Reqs 123–126. Append-only, written AUTOMATICALLY by the schedule service
 * (never from a form). Actor is a snapshot so history survives advisor removal (Req 12).
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ObjectId, baseOptions, personSnapshotSchema } from './_shared.js';

const { Schema } = mongoose;

const scheduleActivitySchema = new Schema(
  {
    student: { type: ObjectId, ref: 'User', required: true },
    studentId: { type: String, required: true, trim: true }, // "64-12345" copy for search / export
    studentName: { type: String, trim: true },
    schedule: { type: ObjectId, ref: 'Schedule', required: true },
    term: { type: ObjectId, ref: 'AcademicTerm', required: true },
    scheduleRevision: { type: Number, required: true },

    action: { type: String, enum: E.values(E.SCHEDULE_ACTIVITY_ACTIONS), required: true },
    actor: { type: personSnapshotSchema, required: true }, // full name, GUC email, role
    reason: { type: String, trim: true }, // required for 'reopened'
    details: { type: Schema.Types.Mixed },
    at: { type: Date, default: Date.now },
  },
  { ...baseOptions, timestamps: false },
);

scheduleActivitySchema.index({ student: 1, at: -1 });
scheduleActivitySchema.index({ action: 1, at: -1 });
scheduleActivitySchema.index({ studentId: 1, at: -1 });
scheduleActivitySchema.index({ 'actor.user': 1, at: -1 });
scheduleActivitySchema.index({ 'actor.email': 1 });

scheduleActivitySchema.pre('validate', function reopenNeedsReason() {
  if (this.action === E.SCHEDULE_ACTIVITY_ACTIONS.REOPENED && !this.reason) {
    this.invalidate('reason', 'A reason is required when reopening a schedule');
  }
});

// Append-only guard. Seed/test scripts can bypass with .setOptions({ allowMutation: true }).
function blockMutation() {
  if (this.getOptions && this.getOptions().allowMutation) return;
  throw new Error('ScheduleActivity is append-only');
}
['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'findOneAndDelete', 'replaceOne']
  .forEach((op) => scheduleActivitySchema.pre(op, blockMutation));
scheduleActivitySchema.pre('save', function preventHistoryEdit() {
  if (!this.isNew && this.isModified()) throw new Error('ScheduleActivity is append-only');
});

export default mongoose.model('ScheduleActivity', scheduleActivitySchema);
