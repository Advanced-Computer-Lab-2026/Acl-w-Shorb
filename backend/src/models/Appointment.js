/**
 * Advising Desk (Req 14, 15, 53) — Office-hour slots, appointments, QR check-in, live queue.
 * - Advisors publish office-hour slots (day, time, location, capacity per slot).
 * - Advising students book a slot; each slot can hold multiple students (capacity).
 * - On the day, student scans QR at the door -> gets a live queue position.
 * - Advisor sees "Now Serving" screen; clicking a student opens their advising details.
 * - No-shows release their slot to the next student in queue.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ObjectId, baseOptions } from './_shared.js';

const { Schema } = mongoose;

/* ------------------------------------------------------------------ */
/* Office-hour slot — published by an advisor for a term               */
/* ------------------------------------------------------------------ */
const officeHourSlotSchema = new Schema(
  {
    advisor: { type: ObjectId, ref: 'User', required: true },
    term: { type: ObjectId, ref: 'AcademicTerm', required: true },

    // Recurring weekly pattern (e.g., every Monday 10:00-12:00)
    day: { type: String, enum: E.values(E.WEEK_DAYS), required: true },
    startMinute: { type: Number, required: true, min: 0, max: 1439 },
    endMinute: { type: Number, required: true, min: 0, max: 1439 },

    // Physical location (office number, building)
    location: { type: String, trim: true, maxlength: 200 },

    // How many students can book this slot (per occurrence)
    capacity: { type: Number, required: true, min: 1, max: 20, default: 1 },

    // Slot status
    status: {
      type: String,
      enum: E.values(E.APPOINTMENT_SLOT_STATUS),
      default: E.APPOINTMENT_SLOT_STATUS.DRAFT,
    },

    // When the slot was published (for student visibility)
    publishedAt: { type: Date },

    // Optional: specific dates this slot is cancelled/overridden
    exceptions: [{
      date: { type: Date, required: true },
      reason: { type: String, trim: true, maxlength: 500 },
    }],

    // Optional: end date for recurring pattern (slot stops recurring after this date)
    recurrenceEndDate: { type: Date },

    // Metadata
    createdBy: { type: ObjectId, ref: 'User' },
    updatedBy: { type: ObjectId, ref: 'User' },
  },
  { ...baseOptions, timestamps: { createdAt: true, updatedAt: true } },
);

officeHourSlotSchema.index({ advisor: 1, term: 1, day: 1, startMinute: 1 });
officeHourSlotSchema.index({ term: 1, status: 1, day: 1, startMinute: 1 });
officeHourSlotSchema.index({ advisor: 1, status: 1 });

// Virtual for display
officeHourSlotSchema.virtual('timeRange').get(function timeRange() {
  const fmt = (m) => {
    const h = Math.floor(m / 60);
    const min = m % 60;
    return `${h.toString().padStart(2, '0')}:${min.toString().padStart(2, '0')}`;
  };
  return `${fmt(this.startMinute)}–${fmt(this.endMinute)}`;
});

/* ------------------------------------------------------------------ */
/* Appointment — a student's booking in a slot                         */
/* ------------------------------------------------------------------ */
const appointmentSchema = new Schema(
  {
    slot: { type: ObjectId, ref: 'OfficeHourSlot', required: true },
    student: { type: ObjectId, ref: 'User', required: true },
    term: { type: ObjectId, ref: 'AcademicTerm', required: true },

    // The specific date of this appointment (derived from slot's recurring pattern)
    appointmentDate: { type: Date, required: true },

    // QR code for check-in (unique, one-time use per appointment)
    qrCode: { type: String, required: true, unique: true },

    // Status lifecycle: booked -> checked_in -> serving -> completed
    // Also: no_show, cancelled (by student or advisor)
    status: {
      type: String,
      enum: E.values(E.APPOINTMENT_STATUS),
      default: E.APPOINTMENT_STATUS.BOOKED,
    },

    // Queue position when checked in (1 = next to be served)
    queuePosition: { type: Number, min: 1 },

    // Timestamps for each state transition
    bookedAt: { type: Date, default: Date.now },
    checkedInAt: { type: Date },
    servingAt: { type: Date },
    completedAt: { type: Date },
    cancelledAt: { type: Date },
    noShowAt: { type: Date },

    // Who triggered state changes
    checkedInBy: { type: ObjectId, ref: 'User' }, // student via QR
    servedBy: { type: ObjectId, ref: 'User' },    // advisor
    cancelledBy: { type: ObjectId, ref: 'User' },

    // Notes
    studentNote: { type: String, trim: true, maxlength: 1000 }, // why they booked
    advisorNote: { type: String, trim: true, maxlength: 1000 }, // post-meeting notes

    // Reminder sent flag
    reminderSentAt: { type: Date },
  },
  { ...baseOptions, timestamps: { createdAt: true, updatedAt: true } },
);

appointmentSchema.index({ student: 1, term: 1, status: 1 });
appointmentSchema.index({ slot: 1, appointmentDate: 1, status: 1 });
appointmentSchema.index({ term: 1, appointmentDate: 1, status: 1 });
appointmentSchema.index({ student: 1, appointmentDate: 1 });

// Virtual for time range from slot
appointmentSchema.virtual('timeRange').get(function timeRange() {
  if (!this.slot || typeof this.slot === 'object') return null;
  const fmt = (m) => {
    const h = Math.floor(m / 60);
    const min = m % 60;
    return `${h.toString().padStart(2, '0')}:${min.toString().padStart(2, '0')}`;
  };
  return `${fmt(this.slot.startMinute)}–${fmt(this.slot.endMinute)}`;
});

/* ------------------------------------------------------------------ */
/* Queue entry — live queue for a specific slot on a specific date     */
/* ------------------------------------------------------------------ */
const queueEntrySchema = new Schema(
  {
    slot: { type: ObjectId, ref: 'OfficeHourSlot', required: true },
    appointment: { type: ObjectId, ref: 'Appointment', required: true },
    student: { type: ObjectId, ref: 'User', required: true },
    appointmentDate: { type: Date, required: true },

    position: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      enum: ['waiting', 'serving', 'completed', 'no_show'],
      default: 'waiting',
    },
    joinedAt: { type: Date, default: Date.now },
    servedAt: { type: Date },
    advisorNote: { type: String, trim: true, maxlength: 1000 },
  },
  { ...baseOptions, timestamps: false },
);

queueEntrySchema.index({ slot: 1, appointmentDate: 1, position: 1 });
queueEntrySchema.index({ appointment: 1 }, { unique: true });

const OfficeHourSlot = mongoose.model('OfficeHourSlot', officeHourSlotSchema);
const Appointment = mongoose.model('Appointment', appointmentSchema);
const QueueEntry = mongoose.model('QueueEntry', queueEntrySchema);

export { OfficeHourSlot, Appointment, QueueEntry };