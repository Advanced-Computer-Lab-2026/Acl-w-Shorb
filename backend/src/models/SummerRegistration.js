/**
 * Summer course registration (Sprint 3 extra feature): one student's place in a summer course.
 * A student is registered only once the deposit (half the price) is paid, from the wallet or by card.
 * Status flow: paying -> registered -> balance_due -> paid (course confirmed), or
 *              registered -> withdrawn (student cancels, deposit kept) / refunded (course cancelled).
 * Each payment (deposit, balance) is kept here with its method and outcome; wallet payments and refunds are
 * also WalletTransactions (summerRegistration set).
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ObjectId, baseOptions, money, personSnapshotSchema } from './_shared.js';

const { Schema } = mongoose;

const paymentSchema = new Schema(
  {
    kind: { type: String, enum: E.values(E.SUMMER_PAYMENT_KINDS), required: true },
    method: { type: String, enum: E.values(E.PAYMENT_METHODS), required: true },
    amount: money({ required: true }),
    status: { type: String, enum: E.values(E.SUMMER_PAYMENT_STATUS), default: E.SUMMER_PAYMENT_STATUS.INITIATED },
    reference: { type: String, trim: true },
    gatewaySessionId: { type: String, trim: true },
    paymentIntentId: { type: String, trim: true },
    walletTransaction: { type: ObjectId, ref: 'WalletTransaction', default: null },
    failureReason: { type: String, trim: true },
    paidAt: Date,
  },
  { _id: true, timestamps: true },
);

const summerRegistrationSchema = new Schema(
  {
    summerOffering: { type: ObjectId, ref: 'SummerOffering', required: true },
    term: { type: ObjectId, ref: 'AcademicTerm', required: true },
    round: { type: Number, enum: E.SUMMER_ROUNDS, required: true },
    student: { type: ObjectId, ref: 'User', required: true },
    studentSnapshot: personSnapshotSchema,
    courseCode: { type: String, required: true, trim: true },
    creditHours: { type: Number, required: true, min: 1 },
    deposit: money({ required: true }),
    balance: money({ required: true }), // the second half, due once the course is confirmed
    currency: { type: String, default: 'EGP' },
    status: { type: String, enum: E.values(E.SUMMER_REGISTRATION_STATUS), required: true },
    payments: { type: [paymentSchema], default: [] },
    // Classes given once the course is confirmed, its offering published and the price fully paid.
    sections: {
      lecture: { type: ObjectId, ref: 'Section', default: null },
      tutorial: { type: ObjectId, ref: 'Section', default: null },
      lab: { type: ObjectId, ref: 'Section', default: null },
    },
    classesAssignedAt: Date,
    // Recorded once the summer has ended (services/summerResultService.js); the transcript line is a CourseAttempt.
    result: { type: String, enum: E.SUMMER_RESULTS },
    resultAt: Date,
    resultBy: personSnapshotSchema,
    registeredAt: Date,
    withdrawnAt: Date,
    refundedAt: Date,
    paidAt: Date,
  },
  baseOptions,
);

summerRegistrationSchema.index({ student: 1, term: 1, round: 1, status: 1 });
summerRegistrationSchema.index({ summerOffering: 1, status: 1 });
// One live registration per student and summer course (a withdrawn, refunded or failed one can be redone).
summerRegistrationSchema.index(
  { summerOffering: 1, student: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: E.SUMMER_LIVE_REGISTRATIONS } },
    name: 'one_live_summer_registration',
  },
);

export default mongoose.models.SummerRegistration || mongoose.model('SummerRegistration', summerRegistrationSchema);
