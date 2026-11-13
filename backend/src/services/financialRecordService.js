import mongoose from 'mongoose';
import { FinancialRecord, Student } from '../models/index.js';
import * as E from '../constants/index.js';
import httpError from '../utils/httpError.js';
import { escapeRegex } from './studentDirectory.js';

function queryText(query, name) {
  if (query[name] === undefined) return '';
  if (typeof query[name] !== 'string') throw httpError(400, `Invalid ${name}`);
  return query[name].trim();
}

function calendarDate(value, name) {
  if (!value) return '';
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw httpError(400, `${name} must be a valid date in YYYY-MM-DD format`);
  }
  return value;
}

export async function buildFinancialRecordFilter(query = {}) {
  const search = queryText(query, 'search');
  const settlementOption = queryText(query, 'settlementOption');
  const status = queryText(query, 'status');
  const dateFrom = calendarDate(queryText(query, 'dateFrom'), 'dateFrom');
  const dateTo = calendarDate(queryText(query, 'dateTo'), 'dateTo');
  if (search.length > 200) throw httpError(400, 'Search must be 200 characters or fewer');
  if (dateFrom && dateTo && dateFrom > dateTo) throw httpError(400, 'Start date must be on or before end date');
  const filter = {};
  if (settlementOption) {
    if (!E.values(E.SETTLEMENT_OPTIONS).includes(settlementOption)) throw httpError(400, 'Invalid settlement option');
    filter.kind = settlementOption === E.SETTLEMENT_OPTIONS.PAY_NOW
      ? E.FINANCIAL_RECORD_KINDS.PAYMENT : E.FINANCIAL_RECORD_KINDS.DEFERRED_CHARGE;
  }
  if (status) {
    if (!E.values(E.FINANCIAL_RECORD_STATUS).includes(status)) throw httpError(400, 'Invalid financial record status');
    filter.status = status;
  }
  if (dateFrom || dateTo) {
    // Compare calendar days in Cairo, including both ends of the range and DST.
    const date = { $dateToString: {
      format: '%Y-%m-%d', timezone: 'Africa/Cairo',
      date: { $ifNull: ['$payment.paidAt', { $ifNull: ['$deferral.confirmedAt', '$createdAt'] }] },
    } };
    filter.$expr = { $and: [
      ...(dateFrom ? [{ $gte: [date, dateFrom] }] : []),
      ...(dateTo ? [{ $lte: [date, dateTo] }] : []),
    ] };
  }
  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i');
    // Student snapshots are optional; also match the current student document.
    const studentIds = await Student.distinct('_id', { studentId: pattern });
    filter.$or = [
      { 'studentSnapshot.studentId': pattern },
      { student: { $in: studentIds } },
      { reference: pattern },
      { 'payment.gatewayTransactionId': pattern },
      ...(/^[a-f\d]{24}$/i.test(search) ? [{ extraHoursRequest: new mongoose.Types.ObjectId(search) }] : []),
    ];
  }
  return filter;
}

export async function getFinancialRecords(query = {}) {
  const records = await FinancialRecord.find(await buildFinancialRecordFilter(query))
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

export async function getFinancialRecord(id) {
  if (!mongoose.isValidObjectId(id)) throw httpError(400, 'Invalid financial record ID');

  const record = await FinancialRecord.findById(id)
    .select('kind reference student studentSnapshot extraHoursRequest term amount currency status payment.method payment.attempt payment.gatewayProvider payment.gatewayTransactionId payment.failureReason payment.paidAt deferral.installmentLabel deferral.installmentDueDate deferral.confirmedAt document.number document.issuedAt reversal.kind reversal.reversedAt reversal.reversedBy reversal.reason history createdAt')
    .populate('student', 'fullName studentId email')
    .populate('extraHoursRequest', 'courses requestedHours totalCost decision.status settlement.status')
    .populate('term', 'name academicYear season')
    .lean();

  if (!record) throw httpError(404, 'Financial record not found');

  return {
    id: record._id,
    kind: record.kind,
    reference: record.reference,
    student: record.student || record.studentSnapshot || null,
    extraHoursRequest: record.extraHoursRequest,
    term: record.term,
    amount: record.amount,
    currency: record.currency,
    settlementOption: record.kind === E.FINANCIAL_RECORD_KINDS.PAYMENT
      ? E.SETTLEMENT_OPTIONS.PAY_NOW : E.SETTLEMENT_OPTIONS.DEFER,
    status: record.status,
    payment: record.payment || null,
    deferral: record.deferral || null,
    document: record.document || null,
    reversal: record.reversal || null,
    history: record.history || [],
    createdAt: record.createdAt,
  };
}
