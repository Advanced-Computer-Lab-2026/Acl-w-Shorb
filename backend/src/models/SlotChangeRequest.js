/**
 * Advising student requests a change to ONE assigned lecture/tutorial/lab meeting.
 * Legacy requests without meetingId cover the entire section.
 * Staff review currently provides read-only request views.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  ObjectId, baseOptions, personSnapshotSchema, statusHistorySchema, meetingSchema,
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
    meetingId: { type: ObjectId }, // Absent on legacy section-wide requests.
    currentMeeting: { type: meetingSchema, default: undefined }, // Submission snapshot.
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
  { schedule: 1, scheduleItem: 1, componentType: 1, meetingId: 1 },
  { unique: true, partialFilterExpression: { status: E.SLOT_CHANGE_STATUS.PENDING }, name: 'one_pending_per_meeting' },
);

slotChangeRequestSchema.pre('validate', function approvalNeedsSection() {
  if (this.status === E.SLOT_CHANGE_STATUS.APPROVED && !this.approvedSection) {
    this.invalidate('approvedSection', 'Approval must select the exact replacement slot');
  }
});

export default mongoose.model('SlotChangeRequest', slotChangeRequestSchema);
