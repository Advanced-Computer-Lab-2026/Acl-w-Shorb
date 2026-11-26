/**
 * Reqs 18–21, 128. Catalogue course (not term-specific).
 * "Total Hours" in the curriculum sheet = creditHours (confirm with TA).
 * "2 hours = 1 lecture / tutorial / lab" -> requiredMeetings virtual.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ObjectId, baseOptions, normalizeCourseCode } from './_shared.js';

const { Schema } = mongoose;

const CASE_INSENSITIVE = { locale: 'en', strength: 2 };

/**
 * Where the course sits in a major's study plan = "faculty/major + recommended
 * semester". An array because DMET 502 is semester 5 for DMET but semester 7 for CS.
 * major 'ALL' = common to both majors (English, German, shared core).
 */
const placementSchema = new Schema(
  {
    major: { type: String, enum: E.PLACEMENT_MAJORS, required: true },
    semester: { type: Number, required: true, min: 1, max: 10 }, // the bachelor programme has 10 semesters
  },
  { _id: false },
);

const courseSchema = new Schema(
  {
    code: {
      type: String,
      required: true,
      trim: true,
      set: normalizeCourseCode,
      match: [/^[A-Za-z]+ \d+[A-Za-z]?$/, 'Course code must look like "CSEN 701"'],
    },
    name: { type: String, required: true, trim: true, maxlength: 200 },
    creditHours: { type: Number, required: true, min: 0, max: 30 },
    contactHours: {
      lecture: { type: Number, default: 0, min: 0 },
      tutorial: { type: Number, default: 0, min: 0 },
      lab: { type: Number, default: 0, min: 0 },
    },
    courseType: { type: String, enum: E.values(E.COURSE_TYPES), required: true },
    discipline: { type: String, enum: E.values(E.DISCIPLINES), default: E.DISCIPLINES.OTHER },
    faculty: { type: String, enum: E.values(E.FACULTIES), default: E.FACULTIES.MET },
    placements: { type: [placementSchema], default: [] },
    offeringSeasons: {
      type: [{ type: String, enum: E.values(E.SEASONS) }],
      validate: { validator: (v) => Array.isArray(v) && v.length > 0, message: 'At least one offering season is required' },
    },
    // ObjectIds for integrity. CSV import (Req 128) resolves codes -> ids in a
    // second pass inside one transaction, so "all rows or none" still holds.
    prerequisites: [{ type: ObjectId, ref: 'Course' }],

    isBachelorProject: { type: Boolean, default: false },
    description: { type: String, trim: true },

    // Req 21: courses referenced by transcripts/schedules are archived, not hard-deleted.
    isArchived: { type: Boolean, default: false },
    archivedAt: Date,
    archivedBy: { type: ObjectId, ref: 'User' },

    createdBy: { type: ObjectId, ref: 'User' },
    updatedBy: { type: ObjectId, ref: 'User' },
  },
  // Every query compares strings case-insensitively, so find({ code: 'csen 703' }) finds "CSEN 703".
  { ...baseOptions, collation: CASE_INSENSITIVE },
);

// Case-insensitive unique code: "csen 701" and "CSEN 701" cannot both exist (Req 128 no duplicates).
courseSchema.index({ code: 1 }, { unique: true, collation: CASE_INSENSITIVE });
courseSchema.index({ courseType: 1, 'placements.major': 1, 'placements.semester': 1 });
courseSchema.index({ isArchived: 1 });
// Text indexes cannot use a case-insensitive collation; $text search is already case-insensitive.
courseSchema.index({ name: 'text', code: 'text' }, { collation: { locale: 'simple' } });

// Weekly sessions a student must be assigned per component (Req 76, 79).
courseSchema.virtual('requiredMeetings').get(function requiredMeetings() {
  const c = this.contactHours || {};
  return {
    lecture: Math.ceil((c.lecture || 0) / 2),
    tutorial: Math.ceil((c.tutorial || 0) / 2),
    lab: Math.ceil((c.lab || 0) / 2),
  };
});

// Which section types must be assigned for this course.
courseSchema.virtual('requiredComponents').get(function requiredComponents() {
  const c = this.contactHours || {};
  return E.values(E.COMPONENT_TYPES).filter((t) => (c[t] || 0) > 0);
});

/** English and German courses are taught in tutorials only. */
courseSchema.virtual('isTutorialOnly').get(function isTutorialOnly() {
  return E.TUTORIAL_ONLY_DISCIPLINES.includes(this.discipline);
});

// Discipline follows the code prefix (CSEN -> cs, DE -> german, ...). Set on create and whenever
// the code changes; runs before the tutorial-only check below, which depends on it.
courseSchema.pre('validate', function deriveDiscipline() {
  if (this.isNew || this.isModified('code')) this.discipline = E.disciplineForCode(this.code);
});

// English / German courses have tutorial hours only. Checked when the hours or discipline change,
// so an older catalogue entry can still be edited until its hours are fixed.
courseSchema.pre('validate', function tutorialOnlyHours() {
  if (!this.isTutorialOnly) return;
  if (!this.isNew && !this.isModified('contactHours') && !this.isModified('discipline')) return;
  const c = this.contactHours || {};
  if ((c.lecture || 0) > 0 || (c.lab || 0) > 0) {
    this.invalidate('contactHours', 'English and German courses are taught in tutorials only; put all their hours under tutorial');
  }
});

courseSchema.pre('validate', function noSelfPrerequisite() {
  if (this._id && (this.prerequisites || []).some((p) => String(p) === String(this._id))) {
    this.invalidate('prerequisites', 'A course cannot be its own prerequisite');
  }
});

export default mongoose.model('Course', courseSchema);
