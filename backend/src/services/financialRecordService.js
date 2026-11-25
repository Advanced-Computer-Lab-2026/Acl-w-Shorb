// R98-R101, R127: list, search, filter and open extra-hours financial records (Coordinator/Admin).
import mongoose from 'mongoose';
import { FinancialRecord, Student } from '../models/index.js';
import * as E from '../constants/index.js';
import httpError from '../utils/httpError.js';
import { financialReversalKind } from './financialReversalService.js';
import { escapeRegex } from './studentDirectory.js';

const TIMEZONE = 'Africa/Cairo';
export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 200;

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

function positiveInt(query, name, fallback, max) {
  const raw = queryText(query, name);
  if (!raw) return fallback;
  if (!/^\d+$/.test(raw) || Number(raw) < 1 || (max && Number(raw) > max)) {
    throw httpError(400, `${name} must be a whole number from 1${max ? ` to ${max}` : ''}`);
  }
  return Number(raw);
}

/** How far `tz` is ahead of UTC at instant `date`, in ms. */
function tzOffsetMs(date, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(date).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(date.getTime() / 1000) * 1000;
}

/** The UTC instant at which calendar day `ymd` starts in Cairo (handles DST). */
export function cairoDayStart(ymd) {
  const naive = Date.parse(`${ymd}T00:00:00Z`);
  const guess = naive - tzOffsetMs(new Date(naive), TIMEZONE);
  return new Date(naive - tzOffsetMs(new Date(guess), TIMEZONE));
}

const nextDay = (ymd) => new Date(Date.parse(`${ymd}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * R100: the record's relevant date is paidAt, else deferral.confirmedAt, else createdAt (the date the
 * page shows). Expressed as three plain range branches so each can use an index, instead of formatting
 * every document's date in an $expr.
 */
function relevantDateFilter(dateFrom, dateTo) {
  const range = {
    ...(dateFrom ? { $gte: cairoDayStart(dateFrom) } : {}),
    ...(dateTo ? { $lt: cairoDayStart(nextDay(dateTo)) } : {}), // includes all of dateTo
  };
  return { $or: [
    { 'payment.paidAt': range },
    { 'payment.paidAt': null, 'deferral.confirmedAt': range },
    { 'payment.paidAt': null, 'deferral.confirmedAt': null, createdAt: range },
  ] };
}

/** R99: literal, case-insensitive substring search across IDs and references. */
async function searchFilter(search) {
  const regex = escapeRegex(search);
  const match = { $regex: regex, $options: 'i' };
  // Include records saved without a student snapshot, as well as historical student IDs.
  const studentIds = await Student.distinct('_id', { studentId: match });
  // Full ObjectIds can use the index. Partial hex IDs need a string comparison.
  const requestMatch = /^[a-f\d]{24}$/i.test(search)
    ? [{ extraHoursRequest: new mongoose.Types.ObjectId(search) }]
    : /^[a-f\d]{1,23}$/i.test(search)
      ? [{ $expr: { $regexMatch: {
        input: { $convert: { input: '$extraHoursRequest', to: 'string', onNull: '', onError: '' } },
        regex, options: 'i',
      } } }]
      : [];
  return { $or: [
    { 'studentSnapshot.studentId': match },
    ...(studentIds.length ? [{ student: { $in: studentIds } }] : []),
    { reference: match },
    { 'payment.gatewayTransactionId': match },
    ...requestMatch,
  ] };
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
  const and = [];
  if (dateFrom || dateTo) and.push(relevantDateFilter(dateFrom, dateTo));
  if (search) and.push(await searchFilter(search));
  if (and.length) filter.$and = and;
  return filter;
}

/** One page of matching records, newest first: { financialRecords, total, page, pageSize }. */
export async function getFinancialRecords(query = {}) {
  const page = positiveInt(query, 'page', 1);
  const pageSize = positiveInt(query, 'pageSize', DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
  const filter = await buildFinancialRecordFilter(query);
  const [records, total] = await Promise.all([
    FinancialRecord.find(filter)
      .select('kind reference student studentSnapshot extraHoursRequest amount currency status payment.method payment.gatewayTransactionId payment.paidAt deferral.confirmedAt deferral.installmentDueDate createdAt')
      .populate('student', 'fullName studentId email')
      .populate('extraHoursRequest', 'courses requestedHours')
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .lean(),
    FinancialRecord.countDocuments(filter),
  ]);

  return {
    total,
    page,
    pageSize,
    financialRecords: records.map((record) => ({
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
    })),
  };
}

export async function getFinancialRecord(id) {
  if (!mongoose.isValidObjectId(id)) throw httpError(400, 'Invalid financial record ID');

  const record = await FinancialRecord.findById(id)
    .select('kind reference student studentSnapshot extraHoursRequest term amount currency status payment.method payment.attempt payment.gatewayProvider payment.gatewayTransactionId payment.failureReason payment.paidAt deferral.installmentLabel deferral.installmentDueDate deferral.confirmedAt document.number document.issuedAt reversal.kind reversal.reversedAt reversal.reversedBy reversal.reason history createdAt')
    .populate('student', 'fullName studentId email')
    .populate('extraHoursRequest', 'student term courses requestedHours totalCost decision.status settlement.status settlement.activeRecord cancellation revokedAt')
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
    reversalAction: financialReversalKind(record, record.extraHoursRequest),
    history: record.history || [],
    createdAt: record.createdAt,
  };
}
