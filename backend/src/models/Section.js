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
    groupNumber: { type: Number, required: true, min: 1 },
    label: { type: String, trim: true }, // optional display name, e.g. "T07"

    meetings: {
      type: [meetingSchema],
      validate: { validator: (v) => Array.isArray(v) && v.length > 0, message: 'A section needs at least one meeting' },
    },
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

sectionSchema.index({ offering: 1, type: 1, groupNumber: 1 }, { unique: true });
sectionSchema.index({ term: 1, course: 1, type: 1 });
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
