/**
 * Reqs 28–30, 34–37. Standard schedule template for NORMAL students, one per study group
 * (term, major, semester, groupNumber). A study group has its own lectures and several tutorials;
 * a normal student is in one group and one tutorial, and has the same tutorial number in every
 * course. So the template holds one timetable per tutorial: one entry per course per tutorial
 * (entry.tutorialNumber), all entries of a course sharing the group's lecture.
 * A student's processed schedule is the entries of their tutorial (Req 30).
 *
 * courseSignature = sorted, '|'-joined course codes. Two groups are
 * swap-compatible only when their signatures are identical (Req 34, 36, 37).
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  ObjectId, baseOptions, buildCourseSignature, recomputeOnQueryUpdate,
} from './_shared.js';

const { Schema } = mongoose;

const templateEntrySchema = new Schema(
  {
    course: { type: ObjectId, ref: 'Course', required: true },
    courseCode: { type: String, required: true, trim: true },
    offering: { type: ObjectId, ref: 'CourseOffering', required: true },
    tutorialNumber: { type: Number, min: 1, default: null }, // null only on templates made before tutorials
    sections: {
      lecture: { type: ObjectId, ref: 'Section', default: null },
      tutorial: { type: ObjectId, ref: 'Section', default: null },
      lab: { type: ObjectId, ref: 'Section', default: null },
    },
  },
  { _id: true },
);

const scheduleGroupSchema = new Schema(
  {
    term: { type: ObjectId, ref: 'AcademicTerm', required: true },
    major: { type: String, enum: E.values(E.MAJORS), required: true },
    semester: { type: Number, required: true, min: 1, max: 12 },
    groupNumber: { type: Number, required: true, min: 1 },
    label: { type: String, trim: true },

    entries: { type: [templateEntrySchema], default: [] },
    courseSignature: { type: String, default: '' }, // auto-computed
    tutorialNumbers: { type: [Number], default: [] }, // auto-computed: the group's tutorials, sorted

    status: {
      type: String,
      enum: E.values(E.PUBLICATION_STATUS),
      default: E.PUBLICATION_STATUS.DRAFT,
    },
    publishedAt: Date,
    // Req 30: last time a student joined or left this group. Written inside every assignment
    // transaction, so an assignment and a template edit running at the same moment conflict and
    // MongoDB retries one of them: no student is left on an old version of the timetable.
    studentsChangedAt: Date,
    createdBy: { type: ObjectId, ref: 'User' },
    updatedBy: { type: ObjectId, ref: 'User' },
  },
  baseOptions,
);

scheduleGroupSchema.index({ term: 1, major: 1, semester: 1, groupNumber: 1 }, { unique: true });
scheduleGroupSchema.index({ term: 1, courseSignature: 1, status: 1 });

const signatureOf = (entries) => buildCourseSignature((entries || []).map((e) => e.courseCode));
const tutorialsOf = (entries) => [...new Set((entries || []).map((e) => e.tutorialNumber).filter((n) => n != null))]
  .sort((a, b) => a - b);

scheduleGroupSchema.index({ term: 1, major: 1, semester: 1, tutorialNumbers: 1 }); // swaps (Req 34-37)

scheduleGroupSchema.pre('validate', function setSignature() {
  this.courseSignature = signatureOf(this.entries);
  this.tutorialNumbers = tutorialsOf(this.entries);
});
recomputeOnQueryUpdate(scheduleGroupSchema, ['entries'], (doc) => ({
  courseSignature: signatureOf(doc.entries), tutorialNumbers: tutorialsOf(doc.entries),
}));

export default mongoose.model('ScheduleGroup', scheduleGroupSchema);
