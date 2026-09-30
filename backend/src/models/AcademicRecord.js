/**
 * Reqs 54–56, 59, 61, 64, 70, 83, 103, 118.
 *
 * CourseAttempt — one document per attempt = one transcript line.
 *   completed courses   -> result 'passed' / 'transferred'
 *   current courses     -> result 'in_progress'
 *   mandatory candidates (Req 61) -> latest attempt per course is 'failed' / 'unattended'
 *   repeated vs new pricing (Req 83) -> any earlier attempt exists
 *
 * TermStanding — one document per student per term: transcript header (Req 55)
 * and "two consecutive probation semesters" warning (Req 118).
 *
 * academicYear + season are always stored because historical terms may not
 * exist as AcademicTerm documents.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ObjectId, baseOptions, normalizeCourseCode } from './_shared.js';

const { Schema } = mongoose;

const ACADEMIC_YEAR = /^\d{4}\/\d{4}$/;

const courseAttemptSchema = new Schema(
  {
    student: { type: ObjectId, ref: 'User', required: true },
    course: { type: ObjectId, ref: 'Course', required: true },
    courseCode: { type: String, required: true, trim: true, set: normalizeCourseCode },
    courseName: { type: String, trim: true },
    creditHours: { type: Number, required: true, min: 0 },

    academicYear: { type: String, required: true, match: ACADEMIC_YEAR },
    season: { type: String, enum: E.values(E.SEASONS), required: true },
    term: { type: ObjectId, ref: 'AcademicTerm', default: null },
    semesterNumber: { type: Number, min: 1, max: 12 }, // student's semester when taken

    attemptType: { type: String, enum: E.values(E.ATTEMPT_TYPES), default: E.ATTEMPT_TYPES.REGULAR },
    result: { type: String, enum: E.values(E.ATTEMPT_RESULTS), required: true },
    grade: {
      numeric: { type: Number, min: 0.7, max: 5.0 }, // GUC scale; empty while in progress / unattended
      letter: { type: String, trim: true },          // 'A+', 'B', 'F', 'FA' …
    },
    countsInGpa: { type: Boolean, default: true },
  },
  baseOptions,
);

courseAttemptSchema.index(
  { student: 1, course: 1, academicYear: 1, season: 1, attemptType: 1 },
  { unique: true, name: 'uniq_attempt' },
);
courseAttemptSchema.index({ student: 1, academicYear: 1, season: 1 });
courseAttemptSchema.index({ student: 1, result: 1 });
courseAttemptSchema.index({ student: 1, courseCode: 1 });

const termStandingSchema = new Schema(
  {
    student: { type: ObjectId, ref: 'User', required: true },
    academicYear: { type: String, required: true, match: ACADEMIC_YEAR },
    season: { type: String, enum: E.values(E.SEASONS), required: true },
    term: { type: ObjectId, ref: 'AcademicTerm', default: null },
    semesterNumber: { type: Number, min: 1, max: 12 },

    termGpa: { type: Number, min: 0.7, max: 5.0 },
    cumulativeGpa: { type: Number, min: 0.7, max: 5.0 },
    creditHoursAttempted: { type: Number, min: 0 },
    creditHoursEarned: { type: Number, min: 0 },
    cumulativeCreditHours: { type: Number, min: 0 },
    standing: { type: String, enum: E.values(E.ACADEMIC_STANDING), required: true },
    consecutiveProbationCount: { type: Number, default: 0, min: 0 },
    probationWarningSentAt: Date, // Req 118 — idempotent: never email twice
  },
  baseOptions,
);

termStandingSchema.index({ student: 1, academicYear: 1, season: 1 }, { unique: true });

const CourseAttempt = mongoose.model('CourseAttempt', courseAttemptSchema);
const TermStanding = mongoose.model('TermStanding', termStandingSchema);

export { CourseAttempt, TermStanding };
