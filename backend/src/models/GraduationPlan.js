/**
 * Reqs 103–107, 110–114. Visibility:
 *   draft     -> only the creating advisor (private)
 *   submitted -> creator + Coordinators (read-only)
 *   accepted  -> + the student (Req 114); sets Student.graduatingWithinOneYear
 *   rejected  -> service moves it back to 'draft' (Req 113); decision kept in history
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  ObjectId, baseOptions, personSnapshotSchema, decisionSchema, statusHistorySchema,
} from './_shared.js';

const { Schema } = mongoose;

const plannedCourseSchema = new Schema(
  {
    course: { type: ObjectId, ref: 'Course', required: true },
    courseCode: { type: String, required: true, trim: true },
    creditHours: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

// A future term may not exist as an AcademicTerm yet, so year + season are always stored.
const planTermSchema = new Schema(
  {
    academicYear: { type: String, required: true, match: /^\d{4}\/\d{4}$/ },
    season: { type: String, enum: E.values(E.SEASONS), required: true },
    term: { type: ObjectId, ref: 'AcademicTerm', default: null },
    creditHourLimit: { type: Number, min: 0 }, // standard or separately approved
    courses: { type: [plannedCourseSchema], default: [] },
  },
  { _id: true },
);

const graduationPlanSchema = new Schema(
  {
    student: { type: ObjectId, ref: 'User', required: true },
    studentSnapshot: personSnapshotSchema,
    createdBy: personSnapshotSchema, // advisor
    status: {
      type: String,
      enum: E.values(E.GRADUATION_PLAN_STATUS),
      default: E.GRADUATION_PLAN_STATUS.DRAFT,
    },
    terms: { type: [planTermSchema], default: [] },

    // Req 103, 107: one failed course may be covered by an approved exit exam.
    exitExamRequest: { type: ObjectId, ref: 'ExitExamRequest', default: null },
    exitExamCourse: { type: ObjectId, ref: 'Course', default: null },

    submittedAt: Date,
    decision: { type: decisionSchema, default: () => ({}) },
    history: { type: [statusHistorySchema], default: [] },
  },
  { ...baseOptions, optimisticConcurrency: true },
);

graduationPlanSchema.index({ status: 1, 'createdBy.user': 1, submittedAt: -1 });
graduationPlanSchema.index({ student: 1, status: 1 });
graduationPlanSchema.index({ 'studentSnapshot.studentId': 1 });
graduationPlanSchema.index({ 'createdBy.email': 1 });
// One open (draft / submitted) plan per student at a time.
graduationPlanSchema.index(
  { student: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: [E.GRADUATION_PLAN_STATUS.DRAFT, E.GRADUATION_PLAN_STATUS.SUBMITTED] } },
    name: 'one_open_plan_per_student',
  },
);

graduationPlanSchema.virtual('isEditable').get(function isEditable() {
  return this.status === E.GRADUATION_PLAN_STATUS.DRAFT;
});

export default mongoose.model('GraduationPlan', graduationPlanSchema);
