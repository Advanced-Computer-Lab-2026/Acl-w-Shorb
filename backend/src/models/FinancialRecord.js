/**
 * Reqs 90–94, 97–102, 127. ONE collection for payments AND deferred charges so
 * the Coordinator/Admin list, search, filter and export is a single query.
 *
 *   kind 'payment'         — wallet or sandbox-gateway attempt. Each retry (Req 93) = new document.
 *   kind 'deferred_charge' — amount added to the next university installment (Req 92).
 *
 * NEVER store card numbers, CVVs or gateway passwords (Req 91) — only the
 * gateway's opaque session / transaction ids.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  ObjectId, baseOptions, money, personSnapshotSchema, statusHistorySchema,
} from './_shared.js';

const { Schema } = mongoose;

const financialRecordSchema = new Schema(
  {
    kind: { type: String, enum: E.values(E.FINANCIAL_RECORD_KINDS), required: true },
    // Human-readable, searchable (Req 99): "TXN-2026-000123" or "DEF-2026-000045".
    reference: { type: String, required: true, trim: true },

    student: { type: ObjectId, ref: 'User', required: true },
    studentSnapshot: personSnapshotSchema,
    extraHoursRequest: { type: ObjectId, ref: 'ExtraHoursRequest', required: true },
    term: { type: ObjectId, ref: 'AcademicTerm', required: true },

    amount: money({ required: true }),
    currency: { type: String, default: 'EGP' },
    status: { type: String, enum: E.values(E.FINANCIAL_RECORD_STATUS), required: true },

    payment: {
      method: { type: String, enum: E.values(E.PAYMENT_METHODS) },
      attempt: { type: Number, min: 1 },
      gatewayProvider: { type: String, trim: true },      // e.g. 'stripe_sandbox', 'paymob_sandbox'
      gatewaySessionId: { type: String, trim: true },
      gatewayTransactionId: { type: String, trim: true }, // "transaction reference" on the receipt
      walletTransaction: { type: ObjectId, ref: 'WalletTransaction' },
      failureReason: { type: String, trim: true },
      paidAt: Date,
    },

    deferral: {
      installmentTerm: { type: ObjectId, ref: 'AcademicTerm' },
      installmentLabel: { type: String, trim: true },
      installmentDueDate: Date,
      confirmedAt: Date,
    },

    // Req 94 — receipt (paid) vs confirmation (deferred) are rendered differently.
    document: {
      number: { type: String, trim: true },
      issuedAt: Date,
    },

    // Req 102 — refund / cancellation, kept forever.
    // Named `kind` not `type`: a nested `type` key would confuse Mongoose.
    reversal: {
      kind: { type: String, enum: E.values(E.REVERSAL_TYPES) },
      reversedAt: Date,
      reversedBy: personSnapshotSchema,
      reason: { type: String, trim: true },
      walletTransaction: { type: ObjectId, ref: 'WalletTransaction' },
    },

    idempotencyKey: { type: String, trim: true }, // double-submit / webhook replay protection
    history: { type: [statusHistorySchema], default: [] },
  },
  { ...baseOptions, optimisticConcurrency: true },
);

financialRecordSchema.index({ reference: 1 }, { unique: true });
financialRecordSchema.index(
  { idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);
financialRecordSchema.index(
  { 'payment.gatewayTransactionId': 1 },
  { unique: true, partialFilterExpression: { 'payment.gatewayTransactionId': { $type: 'string' } } },
);
financialRecordSchema.index({ kind: 1, status: 1, createdAt: -1 });
financialRecordSchema.index({ student: 1, createdAt: -1 });
financialRecordSchema.index({ extraHoursRequest: 1, createdAt: -1 });
financialRecordSchema.index({ 'studentSnapshot.studentId': 1 });
// R100 date filter: the relevant date is paidAt, else deferral.confirmedAt, else createdAt.
financialRecordSchema.index({ 'payment.paidAt': 1 });
financialRecordSchema.index({ 'deferral.confirmedAt': 1 });
financialRecordSchema.index({ createdAt: -1 });
// A request can be successfully paid / deferred only once at a time.
financialRecordSchema.index(
  { extraHoursRequest: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: [E.FINANCIAL_RECORD_STATUS.SUCCEEDED, E.FINANCIAL_RECORD_STATUS.OUTSTANDING] },
    },
    name: 'one_live_settlement_per_request',
  },
);

financialRecordSchema.pre('validate', function kindRules() {
  if (this.kind === E.FINANCIAL_RECORD_KINDS.PAYMENT && !this.payment?.method) {
    this.invalidate('payment.method', 'Payment method is required');
  }
  if (this.kind === E.FINANCIAL_RECORD_KINDS.DEFERRED_CHARGE && !this.deferral?.confirmedAt) {
    this.invalidate('deferral.confirmedAt', 'Deferred charge needs a confirmation date');
  }
});

export default mongoose.model('FinancialRecord', financialRecordSchema);
