import { FinancialRecord } from '../models/index.js';
import * as E from '../constants/index.js';

export async function getFinancialRecords() {
  const records = await FinancialRecord.find({})
    .select('kind reference student studentSnapshot extraHoursRequest amount currency status payment.method payment.gatewayTransactionId payment.paidAt deferral.confirmedAt deferral.installmentDueDate createdAt')
    .populate('student', 'fullName studentId email')
    .populate('extraHoursRequest', 'courses requestedHours')
    .sort({ createdAt: -1, _id: -1 })
    .lean();

  return records.map((record) => ({
    id: record._id,
    student: record.student || record.studentSnapshot || null,
    extraHoursRequest: record.extraHoursRequest,
    amount: record.amount,
    currency: record.currency,
    settlementOption: record.kind === E.FINANCIAL_RECORD_KINDS.PAYMENT
      ? E.SETTLEMENT_OPTIONS.PAY_NOW : E.SETTLEMENT_OPTIONS.DEFER,
    kind: record.kind,
    reference: record.reference,
    paymentMethod: record.payment?.method || null,
    gatewayTransactionId: record.payment?.gatewayTransactionId || null,
    status: record.status,
    createdAt: record.createdAt,
    paidAt: record.payment?.paidAt || null,
    confirmedAt: record.deferral?.confirmedAt || null,
    installmentDueDate: record.deferral?.installmentDueDate || null,
  }));
}
