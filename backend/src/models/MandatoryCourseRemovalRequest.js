/**
 * Reqs 64–69. Advisor asks the Coordinator to drop a course from a student's
 * mandatory list. The mandatory list itself is DERIVED (failed + unattended
 * CourseAttempts minus approved removals), so approval needs no extra field.
 * Approval also removes the course from any unprocessed draft (service logic).
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  ObjectId, baseOptions, personSnapshotSchema, decisionSchema, statusHistorySchema,
} from './_shared.js';

const { Schema } = mongoose;

const mandatoryCourseRemovalRequestSchema = new Schema(
  {
    term: { type: ObjectId, ref: 'AcademicTerm', required: true },
    student: { type: ObjectId, ref: 'User', required: true },
    studentSnapshot: personSnapshotSchema,
    course: { type: ObjectId, ref: 'Course', required: true },
    courseCode: { type: String, required: true, trim: true },

    reason: { type: String, enum: E.values(E.MANDATORY_REMOVAL_REASONS), required: true },
    details: { type: String, trim: true, maxlength: 2000, required: true },
    // Req 64 'deferral_restricted_pair': the CS / Math / Physics course it would clash with in the same term.
    pairedCourse: { type: ObjectId, ref: 'Course', default: undefined },
    pairedCourseCode: { type: String, trim: true, default: undefined },
    courseName: { type: String, trim: true },            // snapshot for lists / details (Req 65, 68)
    creditHours: { type: Number, min: 0 },
    // Snapshot of why the course is mandatory when the request was made (Req 68 details).
    mandatoryBecause: {
      result: { type: String, enum: E.values(E.ATTEMPT_RESULTS) },
      attemptType: { type: String, enum: E.values(E.ATTEMPT_TYPES) },
      academicYear: String,
      season: { type: String, enum: E.values(E.SEASONS) },
    },

    requestedBy: personSnapshotSchema, // advisor (Req 66: search by advisor name / email)
    decision: { type: decisionSchema, default: () => ({}) },
    history: { type: [statusHistorySchema], default: [] },
  },
  baseOptions,
);

mandatoryCourseRemovalRequestSchema.index({ 'decision.status': 1, 'requestedBy.user': 1, createdAt: -1 });
mandatoryCourseRemovalRequestSchema.index({ student: 1, course: 1, 'decision.status': 1 });
mandatoryCourseRemovalRequestSchema.index({ 'studentSnapshot.studentId': 1 });
mandatoryCourseRemovalRequestSchema.index({ 'requestedBy.email': 1 });
mandatoryCourseRemovalRequestSchema.index({ courseCode: 1 });
mandatoryCourseRemovalRequestSchema.index(
  { student: 1, term: 1, course: 1 },
  {
    unique: true,
    partialFilterExpression: { 'decision.status': E.DECISION_STATUS.PENDING },
    name: 'one_pending_removal_per_course',
  },
);

export default mongoose.model('MandatoryCourseRemovalRequest', mandatoryCourseRemovalRequestSchema);
