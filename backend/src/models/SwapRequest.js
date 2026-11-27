/**
 * Reqs 34–39, 117. Whole-schedule swap between two NORMAL students.
 * Listings for other students must project out requester fields (Req 36).
 *
 * Completion (Req 37) inside a transaction:
 *   1. SwapRequest.findOneAndUpdate(
 *        { _id, status: 'open', expiresAt: { $gt: now } },
 *        { status: 'completed', completedBy, completedAt }, { session })
 *      null => someone else won ("only the first valid completion may succeed").
 *   2. Re-check both schedules processed + same courseSignature + same term.
 *   3. Exchange Schedule.standardGroup and items of both students.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ObjectId, baseOptions, statusHistorySchema } from './_shared.js';

const { Schema } = mongoose;

const swapRequestSchema = new Schema(
  {
    term: { type: ObjectId, ref: 'AcademicTerm', required: true },
    requester: { type: ObjectId, ref: 'User', required: true },
    requesterStudentId: { type: String, trim: true }, // staff-side search only
    requesterSchedule: { type: ObjectId, ref: 'Schedule', required: true },

    currentGroup: { type: ObjectId, ref: 'ScheduleGroup', required: true }, // auto-filled, not editable
    desiredGroups: {
      type: [{ type: ObjectId, ref: 'ScheduleGroup' }],
      validate: { validator: (v) => Array.isArray(v) && v.length > 0, message: 'Select at least one desired group' },
    },
    courseSignature: { type: String, required: true },
    // Swaps are between tutorials (any group of the same major + semester). desiredTutorials[i] is in
    // desiredGroups[i]. Requests made before tutorials existed have no tutorial numbers.
    currentTutorial: { type: Number, min: 1, default: null },
    desiredTutorials: { type: [Number], default: undefined },

    status: { type: String, enum: E.values(E.SWAP_STATUS), default: E.SWAP_STATUS.OPEN },
    expiresAt: { type: Date, required: true }, // = term.swapDeadline

    completedBy: { type: ObjectId, ref: 'User', default: null },
    completedBySchedule: { type: ObjectId, ref: 'Schedule' },
    completedWithGroup: { type: ObjectId, ref: 'ScheduleGroup' },
    completedWithTutorial: { type: Number, min: 1 },
    completedAt: Date,
    withdrawnAt: Date,
    expiredAt: Date,
    revokedAt: Date,

    history: { type: [statusHistorySchema], default: [] },
  },
  baseOptions,
);

swapRequestSchema.index({ requester: 1, term: 1, status: 1 });
swapRequestSchema.index({ term: 1, status: 1, courseSignature: 1, desiredGroups: 1 }); // Req 36
swapRequestSchema.index({ term: 1, status: 1, courseSignature: 1, desiredTutorials: 1 }); // Req 36 (tutorials)
swapRequestSchema.index({ requester: 1, createdAt: -1 });
swapRequestSchema.index({ completedBy: 1, createdAt: -1 });
swapRequestSchema.index({ status: 1, expiresAt: 1 }); // expiry job

const SwapRequest = mongoose.model('SwapRequest', swapRequestSchema);

export async function removeLegacySwapRequestIndex() {
  try {
    await SwapRequest.collection.dropIndex('one_open_swap_per_student');
  } catch (error) {
    // A fresh database or a server that already ran this migration has nothing to drop.
    if (error?.code !== 26 && error?.code !== 27) throw error;
  }
}

export default SwapRequest;
