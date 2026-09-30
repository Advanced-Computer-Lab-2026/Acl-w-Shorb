/**
 * Curriculum-level rules per major that are NOT attributes of one course
 * (Req 59, 64, 103). Keeps "Elective I / xxxx" slots, restricted pairs and
 * bachelor-eligibility rules as data instead of hard-coded logic.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ObjectId, baseOptions } from './_shared.js';

const { Schema } = mongoose;

const electiveSlotSchema = new Schema(
  {
    semester: { type: Number, required: true, min: 1, max: 12 },
    label: { type: String, required: true, trim: true }, // "Elective I"
    creditHours: { type: Number, required: true, min: 0 },
    allowedCourseTypes: [{ type: String, enum: E.values(E.COURSE_TYPES) }],
  },
  { _id: true },
);

const restrictedPairSchema = new Schema(
  {
    courseA: { type: ObjectId, ref: 'Course', required: true },
    courseB: { type: ObjectId, ref: 'Course', required: true },
    note: { type: String, trim: true },
  },
  { _id: true },
);

const programSchema = new Schema(
  {
    major: { type: String, enum: E.values(E.MAJORS), required: true, unique: true },
    faculty: { type: String, enum: E.values(E.FACULTIES), default: E.FACULTIES.MET },
    name: { type: String, required: true, trim: true },
    electiveSlots: { type: [electiveSlotSchema], default: [] },
    bachelorProjectSemester: { type: Number, default: 8 }, // curriculum sheet note
    restrictedCoursePairs: { type: [restrictedPairSchema], default: [] }, // Req 64
    bachelorEligibility: { // Req 59
      requiredUpToSemester: { type: Number, default: 6 },
      maxFailedCoursesAllowed: { type: Number, default: 2 },
      requireAllEnglish: { type: Boolean, default: true },
    },
  },
  baseOptions,
);

export default mongoose.model('Program', programSchema);
