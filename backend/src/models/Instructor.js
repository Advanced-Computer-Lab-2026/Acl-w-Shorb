/**
 * Reqs 22, 25. A doctor or teaching assistant who teaches course-offering slots.
 *
 * Not a User: instructors have no password and cannot log in or use the website.
 * They live in their own collection so login / password reset (which look up
 * `users` by email) can never find them. Their only purpose is to be assigned to
 * slots: doctors to lectures, TAs to tutorials and labs (INSTRUCTOR_KIND_FOR_SLOT).
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { baseOptions } from './_shared.js';

const { Schema } = mongoose;

const STAFF_EMAIL = /^[^\s@]+@guc\.edu\.eg$/i;

const instructorSchema = new Schema(
  {
    fullName: { type: String, required: true, trim: true, maxlength: 150 },
    // Identifies the person in clash checks (one doctor / TA cannot teach two slots at once).
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      match: [STAFF_EMAIL, `Instructor emails must end with ${E.EMAIL_DOMAINS.STAFF}`],
    },
    kind: { type: String, enum: E.values(E.INSTRUCTOR_KINDS), required: true },
    department: { type: String, trim: true },
    // Inactive instructors stay on past offerings but cannot be newly assigned.
    isActive: { type: Boolean, default: true },
  },
  baseOptions,
);

instructorSchema.index({ kind: 1, isActive: 1, fullName: 1 });

export default mongoose.model('Instructor', instructorSchema);
