/**
 * One lecture, tutorial or lab GROUP of a course offering — what the UI calls
 * a "slot" (Req 22, 25, 26, 47, 75–78).
 *
 * A group can meet more than once a week (MATH 103 = 2 lectures + 2 tutorials
 * per week), hence meetings[]. Most groups have exactly one meeting.
 *
 * Seat safety (Req 48, 76, 77) — take a seat ONLY with:
 *   Section.updateOne(
 *     { _id, $expr: { $lt: ['$assignedCount', '$capacity'] } },
 *     { $inc: { assignedCount: 1 } },
 *     { session })
 * modifiedCount === 0 means "no seat left". Release with $inc: -1 guarded by
 * assignedCount > 0. Never read-modify-write the counter.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ObjectId, baseOptions, meetingSchema } from './_shared.js';

const { Schema } = mongoose;

const sectionSchema = new Schema(
  {
    offering: { type: ObjectId, ref: 'CourseOffering', required: true },
    // Denormalised from the offering for clash / capacity queries without joins.
    term: { type: ObjectId, ref: 'AcademicTerm', required: true },
    course: { type: ObjectId, ref: 'Course', required: true },

    type: { type: String, enum: E.values(E.COMPONENT_TYPES), required: true },
    // Lecture number, or the tutorial / lab number. For a slot tagged with a major + semester below,
    // numbers count within that cohort (CS 5 Tut 1-8 and DMET 5 Tut 1-8 can share one offering).
    groupNumber: { type: Number, required: true, min: 1 },
    label: { type: String, trim: true }, // optional display name, e.g. "T07"

    // Reqs 28-30: which major + semester and study group the slot is for. All three or none.
    // A study group has its own lectures and several tutorials; Lab N goes with Tut N of the same group.
    // Untagged slots (e.g. electives) are never used by schedule templates.
    major: { type: String, enum: E.values(E.MAJORS), default: undefined },
    semester: { type: Number, min: 1, max: 12, default: undefined },
    studyGroup: { type: Number, min: 1, default: undefined },

    meetings: {
      type: [meetingSchema],
      validate: { validator: (v) => Array.isArray(v) && v.length > 0, message: 'A section needs at least one meeting' },
    },
    meetingChanges: { type: [{ _id: false, at: Date, from: [String], to: [String] }], default: undefined, select: false },
    // One of the offering's instructors (Req 25): a doctor for lectures, a TA for tutorials and labs.
    instructor: {
      instructorId: { type: ObjectId, ref: 'Instructor' },
      kind: { type: String, enum: E.values(E.INSTRUCTOR_KINDS) },
      fullName: { type: String, trim: true },
      email: { type: String, trim: true, lowercase: true },
      user: { type: ObjectId, ref: 'User' }, // legacy: older slots named a staff account
    },

    capacity: { type: Number, required: true, min: 0 },
    assignedCount: { type: Number, default: 0, min: 0 },
  },
  baseOptions,
);

// One Tut N per course per cohort; untagged slots (no major / semester) keep one Tut N per course.
sectionSchema.index(
  { offering: 1, type: 1, major: 1, semester: 1, groupNumber: 1 },
  { unique: true, name: 'one_number_per_type_and_cohort' },
);
sectionSchema.index({ term: 1, course: 1, type: 1 });
sectionSchema.index({ term: 1, major: 1, semester: 1, studyGroup: 1 }); // templates, tutorial checks
sectionSchema.index({ term: 1, 'meetings.day': 1, 'meetings.room': 1 }); // room conflicts
sectionSchema.index({ term: 1, 'instructor.email': 1 });                // instructor conflicts

// Req 22: "system-calculated remaining capacity" — never stored.
sectionSchema.virtual('remainingCapacity').get(function remainingCapacity() {
  return Math.max(0, (this.capacity || 0) - (this.assignedCount || 0));
});

// Req 25: capacity cannot drop below the assigned-student count (on save()).
// For findOneAndUpdate, put `assignedCount: { $lte: newCapacity }` in the filter.
sectionSchema.pre('validate', function capacityCheck() {
  if (this.capacity != null && this.assignedCount > this.capacity) {
    this.invalidate('capacity', 'Capacity cannot be lower than the assigned-student count');
  }
});

// Req 26: a section with assigned students cannot be deleted.
async function blockDeleteIfAssigned() {
  const taken = await this.model.exists({ ...this.getFilter(), assignedCount: { $gt: 0 } });
  if (taken) throw new Error('Section has assigned students; move or remove them first');
}
sectionSchema.pre('deleteOne', { document: false, query: true }, blockDeleteIfAssigned);
sectionSchema.pre('deleteMany', { document: false, query: true }, blockDeleteIfAssigned);
sectionSchema.pre('findOneAndDelete', blockDeleteIfAssigned);
sectionSchema.pre('deleteOne', { document: true, query: false }, async function docDelete() {
  if (this.assignedCount > 0) throw new Error('Section has assigned students; move or remove them first');
});

export default mongoose.model('Section', sectionSchema);
