/**
 * Reqs 40–48. Advising student asks to change ONE lecture/tutorial/lab section
 * while the schedule is ready_for_review and before the advising deadline.
 * Approval (Req 48), in a transaction: take a seat in approvedSection (conditional $inc),
 * release currentSection, update the Schedule item, set status.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  ObjectId, baseOptions, personSnapshotSchema, statusHistorySchema,
} from './_shared.js';

const { Schema } = mongoose;

const slotChangeRequestSchema = new Schema(
  {
    term: { type: ObjectId, ref: 'AcademicTerm', required: true },
    schedule: { type: ObjectId, ref: 'Schedule', required: true },
    scheduleItem: { type: ObjectId, required: true }, // Schedule.items._id

    student: { type: ObjectId, ref: 'User', required: true },
    studentSnapshot: personSnapshotSchema, // search by ID / name (Req 44)
    advisor: { type: ObjectId, ref: 'User' }, // assigned advisor at submission (Req 43, 45)

    course: { type: ObjectId, ref: 'Course', required: true },
    courseCode: { type: String, required: true, trim: true },
    componentType: { type: String, enum: E.values(E.COMPONENT_TYPES), required: true },
    currentSection: { type: ObjectId, ref: 'Section', required: true },
    preferenceNote: { type: String, trim: true, maxlength: E.SLOT_CHANGE_LIMITS.PREFERENCE_NOTE },

    status: {
      type: String,
      enum: E.values(E.SLOT_CHANGE_STATUS),
      default: E.SLOT_CHANGE_STATUS.PENDING,
    },
    approvedSection: { type: ObjectId, ref: 'Section', default: null }, // Req 41, 48
    reviewedBy: personSnapshotSchema,
    reviewedAt: Date,
    responseNote: { type: String, trim: true, maxlength: 2000 },
    withdrawnAt: Date,

    history: { type: [statusHistorySchema], default: [] },
  },
  baseOptions,
);

slotChangeRequestSchema.index({ term: 1, status: 1, advisor: 1, createdAt: -1 });
slotChangeRequestSchema.index({ student: 1, createdAt: -1 });
slotChangeRequestSchema.index({ schedule: 1, status: 1 }); // "any pending?" before processing (Req 81)
slotChangeRequestSchema.index({ courseCode: 1 });
slotChangeRequestSchema.index({ 'studentSnapshot.studentId': 1 });
// One pending request per slot at a time.
slotChangeRequestSchema.index(
  { schedule: 1, scheduleItem: 1, componentType: 1 },
  { unique: true, partialFilterExpression: { status: E.SLOT_CHANGE_STATUS.PENDING }, name: 'one_pending_per_slot' },
);

slotChangeRequestSchema.pre('validate', function approvalNeedsSection() {
  if (this.status === E.SLOT_CHANGE_STATUS.APPROVED && !this.approvedSection) {
    this.invalidate('approvedSection', 'Approval must select the exact replacement slot');
  }
});

export default mongoose.model('SlotChangeRequest', slotChangeRequestSchema);
