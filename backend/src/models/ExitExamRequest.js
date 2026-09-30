// Reqs 108, 109, 115.
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  ObjectId, baseOptions, personSnapshotSchema, decisionSchema, statusHistorySchema,
} from './_shared.js';

const { Schema } = mongoose;

const exitExamRequestSchema = new Schema(
  {
    student: { type: ObjectId, ref: 'User', required: true },
    studentSnapshot: personSnapshotSchema,
    course: { type: ObjectId, ref: 'Course', required: true }, // the single remaining failed course
    courseCode: { type: String, required: true, trim: true },
    graduationPlan: { type: ObjectId, ref: 'GraduationPlan', default: null },

    justification: { type: String, enum: E.values(E.EXIT_EXAM_JUSTIFICATIONS), required: true },
    explanation: { type: String, required: true, trim: true, maxlength: 2000 },

    requestedBy: personSnapshotSchema, // advisor
    decision: { type: decisionSchema, default: () => ({}) },
    history: { type: [statusHistorySchema], default: [] },
  },
  baseOptions,
);

exitExamRequestSchema.index({ student: 1, createdAt: -1 });
exitExamRequestSchema.index({ 'decision.status': 1, createdAt: -1 });
exitExamRequestSchema.index(
  { student: 1, course: 1 },
  {
    unique: true,
    partialFilterExpression: { 'decision.status': { $in: [E.DECISION_STATUS.PENDING, E.DECISION_STATUS.APPROVED] } },
    name: 'one_live_exit_exam_per_course',
  },
);

export default mongoose.model('ExitExamRequest', exitExamRequestSchema);
