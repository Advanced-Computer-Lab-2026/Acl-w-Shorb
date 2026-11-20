/**
 * Reqs 60, 83–97, 102. Extra credit hours for an advising student.
 *
 * Two independent axes (exactly the filters in Req 86):
 *   decision.status   — Coordinator decision (pending / approved / rejected / withdrawn)
 *   settlement.status — money flow after approval (Req 95)
 *
 * Courses added through it sit in the Schedule as state 'pending_settlement'
 * and become usable only when settlement is 'paid' or
 * 'deferred_to_next_installment' (Req 87, 91, 92).
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  ObjectId, baseOptions, money, personSnapshotSchema, decisionSchema, statusHistorySchema,
  recomputeOnQueryUpdate,
} from './_shared.js';

const { Schema } = mongoose;

const requestedCourseSchema = new Schema(
  {
    course: { type: ObjectId, ref: 'Course', required: true },
    courseCode: { type: String, required: true, trim: true },
    courseName: { type: String, trim: true },
    creditHours: { type: Number, required: true, min: 0 },
    isRepeated: { type: Boolean, required: true },       // 1,000 vs 800 EGP / hour
    pricePerHour: money({ required: true }),              // snapshot of the rate used
    subtotal: money({ default: 0 }),                      // auto
    isBachelorCompanion: { type: Boolean, default: false }, // Req 60 courses taken with the project
  },
  { _id: true },
);

const eligibilityCheckSchema = new Schema(
  {
    rule: { type: String, required: true }, // e.g. 'probation_blocked', 'max_34_hours', 'plus_3_rule'
    passed: { type: Boolean, required: true },
    message: String,
  },
  { _id: false },
);

const extraHoursRequestSchema = new Schema(
  {
    term: { type: ObjectId, ref: 'AcademicTerm', required: true },
    student: { type: ObjectId, ref: 'User', required: true },
    studentSnapshot: personSnapshotSchema,
    schedule: { type: ObjectId, ref: 'Schedule' },
    requestedBy: personSnapshotSchema, // advisor

    courses: {
      type: [requestedCourseSchema],
      validate: { validator: (v) => Array.isArray(v) && v.length > 0, message: 'At least one course is required' },
    },
    requestedHours: { type: Number, default: 0, min: 0 }, // auto
    totalCost: money({ default: 0 }),                       // auto
    currency: { type: String, default: 'EGP' },

    // Frozen facts behind the Req 83 rules, shown to the Coordinator (Req 84).
    eligibility: {
      standardAllowance: Number,
      isProbation: Boolean,
      graduatingWithinOneYear: Boolean,
      // Req 60: with the bachelor project the 34-hour / +3 limits do not apply (maxTotalHours null);
      // the 2 core + 2 humanities companion limit does instead.
      bachelorSemester: { type: Boolean, default: false },
      maxTotalHours: Number,
      resultingTotalHours: Number,
      passed: Boolean,
      checks: { type: [eligibilityCheckSchema], default: [] },
    },

    decision: { type: decisionSchema, default: () => ({}) },

    settlement: {
      option: { type: String, enum: [...E.values(E.SETTLEMENT_OPTIONS), null], default: null },
      status: {
        type: String,
        enum: E.values(E.SETTLEMENT_STATUS),
        default: E.SETTLEMENT_STATUS.NOT_APPLICABLE,
      },
      chosenAt: Date,
      settledAt: Date,
      activeRecord: { type: ObjectId, ref: 'FinancialRecord', default: null },
    },

    activatedAt: Date, // hours + courses applied to the schedule
    revokedAt: Date,   // Req 102
    cancellation: {
      cancelledAt: Date,
      cancelledBy: personSnapshotSchema,
      reason: { type: String, trim: true },
    },

    history: { type: [statusHistorySchema], default: [] }, // Req 95
  },
  { ...baseOptions, optimisticConcurrency: true },
);

extraHoursRequestSchema.index({ student: 1, term: 1, createdAt: -1 });
extraHoursRequestSchema.index({ 'decision.status': 1, 'settlement.option': 1, 'settlement.status': 1 });
extraHoursRequestSchema.index({ 'requestedBy.user': 1, createdAt: -1 });
extraHoursRequestSchema.index({ 'studentSnapshot.studentId': 1 });

extraHoursRequestSchema.virtual('isActive').get(function isActive() {
  return [E.SETTLEMENT_STATUS.PAID, E.SETTLEMENT_STATUS.DEFERRED].includes(this.settlement?.status)
    && !this.revokedAt;
});

// Totals are always computed from the lines — never trusted from the client.
const subtotalOf = (c) => (c.creditHours || 0) * (c.pricePerHour || 0);
function totalsOf(courses) {
  const items = courses || [];
  return {
    requestedHours: items.reduce((s, c) => s + (c.creditHours || 0), 0),
    totalCost: items.reduce((s, c) => s + subtotalOf(c), 0),
  };
}

extraHoursRequestSchema.pre('validate', function totals() {
  (this.courses || []).forEach((c) => { c.subtotal = subtotalOf(c); });
  this.set(totalsOf(this.courses));
});
recomputeOnQueryUpdate(extraHoursRequestSchema, ['courses'], (doc) => ({
  courses: (doc.courses || []).map((c) => ({ ...c, subtotal: subtotalOf(c) })),
  ...totalsOf(doc.courses),
}));

export default mongoose.model('ExtraHoursRequest', extraHoursRequestSchema);
