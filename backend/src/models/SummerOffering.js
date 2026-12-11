/**
 * Summer course registration (Sprint 3 extra feature). The Administrator opens one course for registration in a
 * summer term's Round 1 or Round 2, with a maximum number of students. The price is fixed when it is opened
 * (credit hours x the summer price per hour); the deposit is half of it.
 *
 * registeredCount counts paid registrations (deposit paid). Take a seat ONLY with a conditional update:
 *   SummerOffering.findOneAndUpdate({ _id, status: 'open', $expr: { $lt: ['$registeredCount', '$maxStudents'] } },
 *                                   { $inc: { registeredCount: 1 } }, { new: true, session })
 * so two students can never take the last seat.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ObjectId, baseOptions, money, personSnapshotSchema } from './_shared.js';

const { Schema } = mongoose;

const summerOfferingSchema = new Schema(
  {
    term: { type: ObjectId, ref: 'AcademicTerm', required: true },
    round: { type: Number, enum: E.SUMMER_ROUNDS, required: true },
    course: { type: ObjectId, ref: 'Course', required: true },
    courseCode: { type: String, required: true, trim: true },
    courseName: { type: String, trim: true },
    creditHours: { type: Number, required: true, min: 1 },
    maxStudents: { type: Number, required: true, min: 1, max: 1000 },
    pricePerHour: money({ required: true }),
    price: money({ required: true }),
    deposit: money({ required: true }),
    currency: { type: String, default: 'EGP' },
    registeredCount: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: E.values(E.SUMMER_OFFERING_STATUS), default: E.SUMMER_OFFERING_STATUS.OPEN },
    // Doctors and TAs who teach it; copied to the course offering when the course is confirmed.
    instructors: {
      type: [new Schema({
        instructorId: { type: ObjectId, ref: 'Instructor', required: true },
        kind: { type: String, enum: E.values(E.INSTRUCTOR_KINDS), required: true },
        fullName: { type: String, required: true, trim: true },
        email: { type: String, trim: true, lowercase: true },
      }, { _id: false })],
      default: [],
    },
    // Set when the Administrator closes registration for this course before the round's deadline.
    registrationClosedAt: { type: Date, default: null },
    balanceReminderAt: Date, // last reminder to pay the second half
    createdBy: personSnapshotSchema,
    decidedBy: personSnapshotSchema,
    decidedAt: Date,
    cancelReason: { type: String, trim: true, maxlength: 1000 },
    // The draft course offering made for the summer term when the course is confirmed.
    courseOffering: { type: ObjectId, ref: 'CourseOffering', default: null },
  },
  baseOptions,
);

summerOfferingSchema.virtual('seatsLeft').get(function seatsLeft() {
  return Math.max(0, (this.maxStudents || 0) - (this.registeredCount || 0));
});

summerOfferingSchema.index({ term: 1, round: 1, status: 1 });
// One live summer course per course and round (a cancelled one can be opened again).
summerOfferingSchema.index(
  { term: 1, round: 1, course: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: [E.SUMMER_OFFERING_STATUS.OPEN, E.SUMMER_OFFERING_STATUS.CONFIRMED] } },
    name: 'one_live_summer_course_per_round',
  },
);

export default mongoose.models.SummerOffering || mongoose.model('SummerOffering', summerOfferingSchema);
