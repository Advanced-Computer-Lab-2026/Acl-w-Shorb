import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ExtraHoursRequest, FinancialRecord, Student, WalletTransaction } from '../models/index.js';
import httpError from '../utils/httpError.js';
import personSnapshot from '../utils/personSnapshot.js';
import { revokeUnprocessedExtraHours } from './extraHoursRevocationService.js';
import { notify } from './notificationService.js';

const idOf = (value) => String(value?._id ?? value ?? '');

export function financialReversalKind(record, request) {
  if (request?.decision?.status !== E.DECISION_STATUS.APPROVED || request.revokedAt || record.reversal?.reversedAt
    || !request.settlement?.activeRecord || idOf(request.settlement.activeRecord) !== idOf(record)
    || !request.student || idOf(request.student) !== idOf(record.student)
    || idOf(request.term) !== idOf(record.term)
    || !Number.isFinite(record.amount) || record.amount <= 0) return null;

  const status = request.settlement.status;
  const cancelled = status === E.SETTLEMENT_STATUS.CANCELLED && Boolean(request.cancellation?.cancelledAt);
  if (record.kind === E.FINANCIAL_RECORD_KINDS.PAYMENT && record.status === E.FINANCIAL_RECORD_STATUS.SUCCEEDED
    && (cancelled || status === E.SETTLEMENT_STATUS.PAID)) return E.REVERSAL_TYPES.REFUND;
  if (record.kind === E.FINANCIAL_RECORD_KINDS.DEFERRED_CHARGE && record.status === E.FINANCIAL_RECORD_STATUS.OUTSTANDING
    && (cancelled || status === E.SETTLEMENT_STATUS.DEFERRED)) return E.REVERSAL_TYPES.CANCEL_DEFERRED;
  return null;
}

// Cancellation creates work for coordinators only while the charge is still reversible.
export function financialReversalNeedsAction(record, request) {
  return Boolean(record && request?.cancellation?.cancelledAt && request.settlement?.status === E.SETTLEMENT_STATUS.CANCELLED
    && financialReversalKind(record, request));
}

async function creditWallet(record, reason, at, session) {
  const student = await Student.findOneAndUpdate(
    { _id: record.student, studentType: E.STUDENT_TYPES.ADVISING },
    { $inc: { walletBalance: record.amount } },
    { returnDocument: 'after', session },
  ).select('walletBalance').lean();
  if (!student) throw httpError(409, 'The student wallet is unavailable.');
  const [transaction] = await WalletTransaction.create([{
    student: record.student,
    type: E.WALLET_TX_TYPES.CREDIT,
    reason: E.WALLET_TX_REASONS.REFUND,
    amount: record.amount,
    balanceAfter: student.walletBalance,
    financialRecord: record._id,
    extraHoursRequest: record.extraHoursRequest,
    reference: `REFUND-${randomUUID()}`,
    note: reason,
    createdAt: at,
  }], { session });
  return transaction._id;
}

export async function reverseFinancialRecord(id, rawReason, user) {
  if (!mongoose.isObjectIdOrHexString(id)) throw httpError(400, 'Invalid financial record ID');
  const reason = typeof rawReason === 'string' ? rawReason.trim() : '';
  if (!reason || reason.length > 2000) throw httpError(400, 'Enter a cancellation reason of 1 to 2,000 characters.');
  const actor = personSnapshot(user);
  const at = new Date();

  await mongoose.connection.transaction(async (session) => {
    const record = await FinancialRecord.findById(id).session(session);
    if (!record) throw httpError(404, 'Financial record not found');
    const request = await ExtraHoursRequest.findById(record.extraHoursRequest).session(session);
    const kind = financialReversalKind(record, request);
    if (!kind) throw httpError(409, 'This extra-hours charge is no longer eligible for reversal.');

    const refund = kind === E.REVERSAL_TYPES.REFUND;
    const recordStatus = refund ? E.FINANCIAL_RECORD_STATUS.REFUNDED : E.FINANCIAL_RECORD_STATUS.VOIDED;
    const settlementStatus = refund ? E.SETTLEMENT_STATUS.REFUNDED : E.SETTLEMENT_STATUS.CANCELLED;
    const walletTransaction = refund ? await creditWallet(record, reason, at, session) : undefined;

    record.history.push({ from: record.status, to: recordStatus, by: actor, at, note: reason });
    record.status = recordStatus;
    record.reversal = { kind, reversedAt: at, reversedBy: actor, reason, walletTransaction };
    await record.save({ session });

    if (!request.cancellation?.cancelledAt) {
      request.cancellation = { cancelledAt: at, cancelledBy: actor, reason };
    }
    request.history.push({ from: request.settlement.status, to: settlementStatus, by: actor, at, note: reason });
    request.settlement.status = settlementStatus;
    request.revokedAt = at;
    await request.save({ session });

    await revokeUnprocessedExtraHours(request, actor, reason, at, session);
    await notify(refund ? E.NOTIFICATION_TYPES.REFUND_ISSUED : E.NOTIFICATION_TYPES.DEFERRED_CHARGE_CANCELLED, {
      studentId: record.student, entity: { kind: 'FinancialRecord', id: record._id },
      extraHoursRequestId: request._id,
      message: refund
        ? `Your payment ${record.reference} of ${record.amount} ${record.currency || 'EGP'} was refunded to your wallet. Reason: ${reason}`
        : `Your deferred charge ${record.reference} of ${record.amount} ${record.currency || 'EGP'} was cancelled and will not be collected with your installment. Reason: ${reason}`,
    }, { session });
  });
}
