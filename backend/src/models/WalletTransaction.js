/**
 * Reqs 89, 91, 102. The balance lives on Student.walletBalance; every movement
 * is an immutable WalletTransaction with the resulting balance.
 * ALWAYS: $inc Student.walletBalance + insert this, in ONE transaction.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ObjectId, baseOptions, money, entityRefSchema } from './_shared.js';

const { Schema } = mongoose;

const walletTransactionSchema = new Schema(
  {
    student: { type: ObjectId, ref: 'User', required: true },
    type: { type: String, enum: E.values(E.WALLET_TX_TYPES), required: true },
    reason: { type: String, enum: E.values(E.WALLET_TX_REASONS), required: true },
    amount: money({ required: true }),
    balanceAfter: money({ required: true }),
    financialRecord: { type: ObjectId, ref: 'FinancialRecord', default: null },
    extraHoursRequest: { type: ObjectId, ref: 'ExtraHoursRequest', default: null },
    summerRegistration: { type: ObjectId, ref: 'SummerRegistration', default: null }, // summer deposit / balance / refund
    related: entityRefSchema,
    reference: { type: String, trim: true },
    note: { type: String, trim: true },
  },
  { ...baseOptions, timestamps: { createdAt: true, updatedAt: false } },
);

walletTransactionSchema.index({ student: 1, createdAt: -1 });
walletTransactionSchema.index(
  { reference: 1 },
  { unique: true, partialFilterExpression: { reference: { $type: 'string' } } },
);
// Req 102: a paid amount cannot be refunded twice. Only refunds of a financial record are covered: a summer refund
// has none (null), and null would otherwise make every summer refund collide with the first one.
walletTransactionSchema.index(
  { financialRecord: 1, reason: 1 },
  {
    unique: true,
    partialFilterExpression: { reason: E.WALLET_TX_REASONS.REFUND, financialRecord: { $type: 'objectId' } },
    name: 'one_refund_per_record',
  },
);
// Summer course registration: a summer deposit is refunded at most once.
walletTransactionSchema.index(
  { summerRegistration: 1, reason: 1 },
  {
    unique: true,
    partialFilterExpression: { reason: E.WALLET_TX_REASONS.REFUND, summerRegistration: { $type: 'objectId' } },
    name: 'one_refund_per_summer_registration',
  },
);

walletTransactionSchema.pre('validate', function positiveAmount() {
  if (this.amount != null && this.amount <= 0) this.invalidate('amount', 'Amount must be greater than 0');
});

export default mongoose.model('WalletTransaction', walletTransactionSchema);
