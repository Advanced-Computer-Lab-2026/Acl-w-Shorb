/**
 * Reqs 22–27. A catalogue course delivered in one academic term.
 * Lecture / tutorial / lab groups live in the Section collection so seat
 * counters can be updated atomically with one conditional update.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ObjectId, baseOptions } from './_shared.js';

const { Schema } = mongoose;

// Req 22, 25: a doctor or TA from the Instructor collection, with name / email / kind copied for display.
const instructorSchema = new Schema(
  {
    instructorId: { type: ObjectId, ref: 'Instructor' },
    kind: { type: String, enum: E.values(E.INSTRUCTOR_KINDS) },
    fullName: { type: String, required: true, trim: true },
    email: { type: String, trim: true, lowercase: true },
    // Legacy: older offerings used staff (advisor) accounts as instructors. Kept so existing data and
    // readers still load; such entries are flagged and must be replaced with a doctor or TA.
    user: { type: ObjectId, ref: 'User' },
  },
  { _id: false },
);

const eligibleGroupSchema = new Schema(
  {
    major: { type: String, enum: E.PLACEMENT_MAJORS, required: true },
    semester: { type: Number, required: true, min: 1, max: 12 },
  },
  { _id: false },
);

// Req 24: flag room / instructor conflicts found after duplication.
const conflictFlagSchema = new Schema(
  {
    type: { type: String, enum: ['room', 'instructor'], required: true },
    section: { type: ObjectId, ref: 'Section' },
    conflictingSection: { type: ObjectId, ref: 'Section' },
    message: { type: String, trim: true },
    resolved: { type: Boolean, default: false },
  },
  { _id: true },
);

const courseOfferingSchema = new Schema(
  {
    term: { type: ObjectId, ref: 'AcademicTerm', required: true },
    course: { type: ObjectId, ref: 'Course', required: true },
    courseCode: { type: String, required: true, trim: true }, // denormalised for search / lists

    instructors: { type: [instructorSchema], default: [] },
    eligibleGroups: { type: [eligibleGroupSchema], default: [] },

    status: {
      type: String,
      enum: E.values(E.PUBLICATION_STATUS),
      default: E.PUBLICATION_STATUS.DRAFT,
    },
    publishedAt: Date,
    publishedBy: { type: ObjectId, ref: 'User' },

    duplicatedFrom: { type: ObjectId, ref: 'CourseOffering', default: null }, // Req 24
    conflictFlags: { type: [conflictFlagSchema], default: [] },

    createdBy: { type: ObjectId, ref: 'User' },
    updatedBy: { type: ObjectId, ref: 'User' },
  },
  baseOptions,
);

// Req 24: "skip rather than overwrite any course offering that already exists".
courseOfferingSchema.index({ term: 1, course: 1 }, { unique: true });
courseOfferingSchema.index({ term: 1, status: 1, 'eligibleGroups.major': 1, 'eligibleGroups.semester': 1 });

courseOfferingSchema.virtual('sections', {
  ref: 'Section',
  localField: '_id',
  foreignField: 'offering',
});

courseOfferingSchema.virtual('isPublished').get(function isPublished() {
  return this.status === E.PUBLICATION_STATUS.PUBLISHED;
});

export default mongoose.model('CourseOffering', courseOfferingSchema);
