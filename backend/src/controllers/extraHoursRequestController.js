/**
 * Advising student's side of approved extra-hours requests: view (R88), choose a settlement (R90),
 * pay now (R91), confirm a deferral (R92), retry a gateway payment (R93), documents (R94) and
 * payment / deferred-charge history (R97). Pure rules live in services/extraHoursSettlementRules.js.
 *
 * Every settlement re-reads the request inside its transaction, so two submissions can never both
 * settle it (the unique `one_live_settlement_per_request` index is the last guard).
 */
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import * as E from '../constants/index.js';
import {
  AcademicTerm, CourseOffering, ExtraHoursRequest, FinancialRecord, Notification, Schedule, ScheduleActivity, Section, Student,
  WalletTransaction,
} from '../models/index.js';
import httpError from '../utils/httpError.js';
import personSnapshot from '../utils/personSnapshot.js';
import {
  deferralProblem, hasSettlementDocument, installmentFor, isUnresolvedSettlement, paymentInputProblem,
  paymentProblem, sectionCandidates, settlementDocument, settlementNotification, settlementOptionFor, termEndedProblem,
  unresolvedSettlementFilter, DOCUMENT_RECORD_STATUSES,
} from '../services/extraHoursSettlementRules.js';

function approvedRequestsFor(user) {
  if (user.studentType !== E.STUDENT_TYPES.ADVISING) {
    throw httpError(403, 'Only advising students can view extra-hours requests.');
  }
  return { student: user._id, 'decision.status': E.DECISION_STATUS.APPROVED };
}

function assertRequestId(id) {
  if (!mongoose.isObjectIdOrHexString(id)) throw httpError(400, 'Invalid extra-hours request ID.');
}

const NOT_FOUND = 'Approved extra-hours request not found.';

function settlementSummary(request) {
  return {
    option: request.settlement?.option ?? null,
    status: request.settlement?.status ?? E.SETTLEMENT_STATUS.NOT_APPLICABLE,
    chosenAt: request.settlement?.chosenAt ?? null,
  };
}

/**
 * List / detail only: whether the student can still act on the settlement (choose, pay, defer), and why not.
 * Needs decision.status, settlement, revokedAt, cancellation and term { name, termEnd } loaded.
 */
function settlementState(request) {
  const unresolved = isUnresolvedSettlement(request);
  const termProblem = unresolved ? termEndedProblem(request.term) : null;
  const cancelled = !unresolved && (request.revokedAt || request.cancellation?.cancelledAt);
  return {
    ...settlementSummary(request),
    actionable: unresolved && !termProblem,
    blockedReason: termProblem || (cancelled ? 'This extra-hours request was cancelled, so it can no longer be settled.' : null),
  };
}

const LIST_FIELDS = 'term decision.status decision.decidedAt requestedHours totalCost currency settlement.option settlement.status settlement.chosenAt revokedAt cancellation.cancelledAt';

function summary(request) {
  return {
    id: String(request._id),
    term: request.term ? { id: String(request.term._id), name: request.term.name } : null,
    approvedAt: request.decision?.decidedAt ?? null,
    requestedHours: request.requestedHours,
    totalCost: request.totalCost,
    currency: request.currency,
  };
}

function paymentSummary(record, request) {
  return {
    ...settlementSummary(request),
    method: record?.payment?.method ?? null,
    reference: record?.reference ?? null,
    transactionReference: record?.payment?.gatewayTransactionId ?? null,
  };
}

const idOf = (value) => String(value?._id ?? value);

function financialSummary(record, request) {
  return {
    id: String(record._id),
    requestId: idOf(record.extraHoursRequest),
    kind: record.kind,
    reference: record.reference,
    amount: record.amount,
    currency: record.currency,
    status: record.status,
    option: settlementOptionFor(record),
    settlementStatus: request?.settlement?.status ?? null,
    method: record.payment?.method ?? null,
    attempt: record.payment?.attempt ?? null,
    transactionReference: record.payment?.gatewayTransactionId ?? null,
    createdAt: record.createdAt,
    paidAt: record.payment?.paidAt ?? null,
    installment: record.deferral?.installmentLabel ? {
      label: record.deferral.installmentLabel,
      dueDate: record.deferral.installmentDueDate ?? null,
    } : null,
    confirmedAt: record.deferral?.confirmedAt ?? null,
    hasDocument: hasSettlementDocument(record),
  };
}

/** Refuses settlement once the request's term has ended (termEndedProblem); returns the term. */
async function openTermOf(request, session = null) {
  const term = await AcademicTerm.findById(request.term).select('name termEnd installment').session(session).lean();
  const problem = termEndedProblem(term);
  if (problem) throw httpError(409, problem);
  return term;
}

/**
 * R117: tell the student about a settlement event. Created in the same transaction as the event, so a
 * notification exists only if the payment / deferral really happened.
 */
async function notifyStudent(studentId, request, details, session) {
  const { type, title, message, link } = settlementNotification({ requestId: String(request._id), ...details });
  await Notification.create([{
    recipient: studentId,
    type,
    title,
    message: message.length > 2000 ? `${message.slice(0, 1997)}...` : message,
    entity: { kind: 'ExtraHoursRequest', id: request._id },
    link,
  }], { session });
}

const STUDENT_FIELDS = 'studentId fullName email role studentType major currentSemester';

/**
 * Reads the student's approved request inside the transaction, so the state checks below see the
 * latest committed state (a concurrent settlement makes this transaction retry or fail).
 */
async function lockedRequest(req, session) {
  const request = await ExtraHoursRequest.findOne({ ...approvedRequestsFor(req.user), _id: req.params.id }).session(session);
  if (!request) throw httpError(404, NOT_FOUND);
  return request;
}

/**
 * R60/R91/R92: apply the approved hours and courses to the advising schedule. A course already in the
 * draft keeps its item and seats; a new one takes the first group (lowest number first) with a free seat.
 */
async function activateExtraHours(request, student, session, now) {
  const schedule = await Schedule.findOne({
    ...(request.schedule ? { _id: request.schedule } : {}),
    student: student._id,
    term: request.term,
    kind: E.SCHEDULE_KINDS.ADVISING,
  }).session(session);
  if (!schedule) throw httpError(409, 'The advising schedule is unavailable, so the extra hours cannot be activated.');
  if (schedule.state === E.SCHEDULE_STATES.PROCESSED) {
    throw httpError(409, 'Your advising schedule is already processed. Ask your Advisor to reopen it before settling this request.');
  }

  const existingCodes = new Set(schedule.items.map((item) => item.courseCode.toUpperCase()));
  const additions = [];
  const coveredInSchedule = [];
  // One query at a time: a transaction's session does not support concurrent operations.
  for (const course of request.courses) {
    if (existingCodes.has(course.courseCode.toUpperCase())) {
      // Req 60 (TA, 2026-11-20): a course taken with the bachelor project that was already in the draft
      // (e.g. a mandatory course) keeps its item and seats; the paid hours now cover it.
      const existing = schedule.items.find((item) => String(item.course) === String(course.course)
        && item.state !== E.SCHEDULE_ITEM_STATES.REVOKED);
      if (existing) {
        if (!existing.extraHoursRequest) existing.extraHoursRequest = request._id;
        coveredInSchedule.push(existing.courseCode);
      }
      continue;
    }
    // eslint-disable-next-line no-await-in-loop
    const offering = await CourseOffering.findOne({
      term: request.term, course: course.course, status: E.PUBLICATION_STATUS.PUBLISHED,
    }).session(session);
    if (!offering) throw httpError(409, `No published offering is available for ${course.courseCode}.`);
    // eslint-disable-next-line no-await-in-loop
    const sections = await Section.find({ offering: offering._id, term: request.term, course: course.course })
      .session(session).lean();

    const selected = {};
    for (const [type, candidates] of Object.entries(sectionCandidates(sections, student))) {
      selected[type] = null;
      for (const sectionId of candidates) {
        // Conditional $inc: two students can never take the same last seat.
        // eslint-disable-next-line no-await-in-loop
        const result = await Section.updateOne(
          { _id: sectionId, $expr: { $lt: ['$assignedCount', '$capacity'] } },
          { $inc: { assignedCount: 1 } },
          { session },
        );
        if (result.modifiedCount === 1) { selected[type] = sectionId; break; }
      }
      if (candidates.length && !selected[type]) {
        throw httpError(409, `No ${type} seat is available for ${course.courseCode}. Contact your Advisor.`);
      }
    }
    additions.push({
      course: course.course,
      courseCode: course.courseCode,
      creditHours: course.creditHours,
      offering: offering._id,
      sections: selected,
      source: E.SCHEDULE_ITEM_SOURCES.EXTRA_HOURS,
      isMandatory: false,
      isRepeated: course.isRepeated,
      state: E.SCHEDULE_ITEM_STATES.ACTIVE,
      extraHoursRequest: request._id,
      addedBy: student._id,
      addedAt: now,
    });
    existingCodes.add(course.courseCode.toUpperCase());
  }

  if (additions.length || coveredInSchedule.length) {
    schedule.items.push(...additions);
    schedule.credit.approvedExtraHours = (schedule.credit.approvedExtraHours || 0) + request.requestedHours;
    await schedule.save({ session });
    await ScheduleActivity.create([{
      student: student._id,
      studentId: student.studentId,
      studentName: student.fullName,
      schedule: schedule._id,
      term: request.term,
      scheduleRevision: schedule.revision,
      action: E.SCHEDULE_ACTIVITY_ACTIONS.EXTRA_HOURS_APPLIED,
      actor: personSnapshot(student),
      details: { extraHoursRequest: request._id, courseCodes: [...additions.map((item) => item.courseCode), ...coveredInSchedule] },
    }], { session });
  }
  return schedule;
}

async function loadStudent(userId, session, extra = '') {
  const student = await Student.findById(userId).select(`${STUDENT_FIELDS} ${extra}`.trim()).session(session).lean();
  if (!student) throw httpError(404, 'Student profile not found.');
  return student;
}

/* ------------------------------------------------------------------ */
/* R88: view approved requests                                         */
/* ------------------------------------------------------------------ */

// Includes approved requests from earlier terms, too. Ownership is never client-supplied.
export async function listMyApprovedExtraHoursRequests(req, res) {
  const requests = await ExtraHoursRequest.find(approvedRequestsFor(req.user))
    .select(LIST_FIELDS)
    .populate('term', 'name termEnd')
    .sort({ 'decision.decidedAt': -1, _id: -1 })
    .lean();

  res.set('Cache-Control', 'private, no-store');
  // R90: the settlement shows which approved requests still need a choice.
  res.json(requests.map((request) => ({ ...summary(request), settlement: settlementState(request) })));
}

// Displays the approved cost snapshot, without recalculating rates or settling the request.
export async function getMyApprovedExtraHoursRequest(req, res) {
  const filter = approvedRequestsFor(req.user);
  assertRequestId(req.params.id);

  const request = await ExtraHoursRequest.findOne({ ...filter, _id: req.params.id })
    .select(`${LIST_FIELDS} courses`)
    .populate('term', 'name termEnd')
    .lean();
  // Do not reveal whether another student's request exists or an unapproved request was found.
  if (!request) throw httpError(404, NOT_FOUND);

  res.set('Cache-Control', 'private, no-store');
  res.json({
    ...summary(request),
    settlement: settlementState(request),
    courses: request.courses.map((course) => ({
      id: String(course._id),
      courseCode: course.courseCode,
      courseName: course.courseName ?? '',
      creditHours: course.creditHours,
      pricePerHour: course.pricePerHour,
      subtotal: course.subtotal,
    })),
  });
}

/* ------------------------------------------------------------------ */
/* R90: choose pay now or the next installment                         */
/* ------------------------------------------------------------------ */

// Saves only the direction. The request stays unsettled (Awaiting Payment Choice, or Failed / Cancelled
// after a gateway attempt) until a payment succeeds (R91) or the deferral is confirmed (R92).
export async function chooseMyExtraHoursSettlement(req, res) {
  const filter = approvedRequestsFor(req.user);
  assertRequestId(req.params.id);

  const option = req.body?.option;
  if (!Object.values(E.SETTLEMENT_OPTIONS).includes(option)) {
    throw httpError(400, 'Choose whether to pay now or add the amount to your next installment.');
  }

  const current = await ExtraHoursRequest.findOne({ ...filter, _id: req.params.id });
  if (!current) throw httpError(404, NOT_FOUND);
  if (!isUnresolvedSettlement(current)) {
    throw httpError(409, 'This extra-hours request is no longer awaiting a payment choice.');
  }
  await openTermOf(current);

  // Conditional update: a settlement that completed meanwhile is never overwritten.
  const request = await ExtraHoursRequest.findOneAndUpdate(
    { ...filter, ...unresolvedSettlementFilter(), _id: req.params.id },
    { $set: { 'settlement.option': option, 'settlement.chosenAt': new Date() }, $inc: { __v: 1 } },
    { returnDocument: 'after', runValidators: true },
  );
  if (!request) throw httpError(409, 'This extra-hours request is no longer awaiting a payment choice.');

  res.set('Cache-Control', 'private, no-store');
  res.json({ id: String(request._id), settlement: settlementSummary(request) });
}

/* ------------------------------------------------------------------ */
/* R92: confirm adding the amount to the next installment              */
/* ------------------------------------------------------------------ */

export async function confirmMyExtraHoursDeferral(req, res) {
  const filter = approvedRequestsFor(req.user);
  assertRequestId(req.params.id);

  // Fast, friendly refusal before starting a transaction; re-checked inside it.
  const current = await ExtraHoursRequest.findOne({ ...filter, _id: req.params.id });
  if (!current) throw httpError(404, NOT_FOUND);
  const early = deferralProblem(current);
  if (early) throw httpError(409, early);
  await openTermOf(current);

  let result;
  await mongoose.connection.transaction(async (session) => {
    const request = await lockedRequest(req, session);
    const problem = deferralProblem(request);
    if (problem) throw httpError(409, problem);
    const term = await openTermOf(request, session);

    const student = await loadStudent(req.user._id, session);
    const installment = installmentFor(term);
    const now = new Date();
    const by = personSnapshot(student);
    const previousStatus = request.settlement.status;

    // R92: an outstanding charge on the next installment. Nothing is charged to the wallet or gateway.
    const record = new FinancialRecord({
      kind: E.FINANCIAL_RECORD_KINDS.DEFERRED_CHARGE,
      reference: `DEF-${now.getUTCFullYear()}-${randomUUID().slice(0, 12).toUpperCase()}`,
      student: student._id,
      studentSnapshot: by,
      extraHoursRequest: request._id,
      term: request.term,
      amount: request.totalCost,
      currency: request.currency,
      status: E.FINANCIAL_RECORD_STATUS.OUTSTANDING,
      deferral: {
        installmentTerm: request.term,
        installmentLabel: installment.label,
        installmentDueDate: installment.dueDate,
        confirmedAt: now,
      },
      document: { number: `DEF-CNF-${now.getUTCFullYear()}-${randomUUID().slice(0, 10).toUpperCase()}`, issuedAt: now },
      idempotencyKey: `extra-hours:${request._id}:deferred`,
      history: [{ to: E.FINANCIAL_RECORD_STATUS.OUTSTANDING, by, at: now, note: `Added to ${installment.label}.` }],
    });
    await record.save({ session });

    // R92: the approved hours and courses are active immediately.
    const schedule = await activateExtraHours(request, student, session, now);
    request.set({
      schedule: schedule._id,
      activatedAt: now,
      'settlement.status': E.SETTLEMENT_STATUS.DEFERRED,
      'settlement.settledAt': now,
      'settlement.activeRecord': record._id,
    });
    request.history.push({
      from: previousStatus,
      to: E.SETTLEMENT_STATUS.DEFERRED,
      by,
      at: now,
      note: `Extra-hours amount added to ${installment.label}.`,
    });
    await request.save({ session });
    await notifyStudent(student._id, request, {
      outcome: 'deferred', amount: record.amount, currency: record.currency, termName: term.name,
      reference: record.reference, installment,
    }, session);
    result = {
      id: String(request._id),
      settlement: settlementSummary(request),
      confirmation: {
        ...paymentSummary(record, request),
        recordId: String(record._id),
        recordStatus: record.status,
        installment,
        amountDue: record.amount,
        confirmedAt: now,
      },
    };
  });

  res.set('Cache-Control', 'private, no-store');
  res.json(result);
}

/* ------------------------------------------------------------------ */
/* R91 + R93: pay now through the wallet or the sandbox gateway        */
/* ------------------------------------------------------------------ */

const GATEWAY_FAILURE_NOTES = {
  [E.SETTLEMENT_STATUS.FAILED]: 'The sandbox gateway declined the payment.',
  [E.SETTLEMENT_STATUS.CANCELLED]: 'The payment was cancelled at the sandbox gateway.',
};

/**
 * Body: { method: 'wallet' | 'gateway', gatewayOutcome?: 'success' | 'failed' | 'cancelled' }.
 * The gateway is a sandbox: `gatewayOutcome` simulates its answer (default success). No card data is
 * read or stored (R91). A failed / cancelled attempt can be retried, each retry is a new record (R93).
 */
export async function payMyExtraHoursRequest(req, res) {
  const filter = approvedRequestsFor(req.user);
  assertRequestId(req.params.id);
  const method = req.body?.method;
  const gatewayOutcome = req.body?.gatewayOutcome ?? 'success';
  const inputProblem = paymentInputProblem(method, gatewayOutcome);
  if (inputProblem) throw httpError(400, inputProblem);

  const current = await ExtraHoursRequest.findOne({ ...filter, _id: req.params.id });
  if (!current) throw httpError(404, NOT_FOUND);
  const early = paymentProblem(current);
  if (early) throw httpError(409, early);
  await openTermOf(current);

  const succeeded = gatewayOutcome === 'success';
  let result;
  await mongoose.connection.transaction(async (session) => {
    const request = await lockedRequest(req, session);
    const problem = paymentProblem(request);
    if (problem) throw httpError(409, problem);
    // Also refuses a failed / cancelled sandbox attempt, so nothing is recorded for a finished term.
    const term = await openTermOf(request, session);

    const student = await loadStudent(req.user._id, session);
    const previous = await FinancialRecord.findOne({ extraHoursRequest: request._id, kind: E.FINANCIAL_RECORD_KINDS.PAYMENT })
      .sort({ 'payment.attempt': -1, createdAt: -1 }).select('payment.attempt').session(session).lean();
    const attempt = (previous?.payment?.attempt || 0) + 1;
    const now = new Date();
    const by = personSnapshot(student);
    const reference = `TXN-${now.getUTCFullYear()}-${randomUUID().slice(0, 12).toUpperCase()}`;
    const recordStatus = succeeded ? E.FINANCIAL_RECORD_STATUS.SUCCEEDED : gatewayOutcome;
    const settlementStatus = succeeded ? E.SETTLEMENT_STATUS.PAID : gatewayOutcome;
    const previousStatus = request.settlement.status;

    let walletTransaction;
    if (method === E.PAYMENT_METHODS.WALLET) {
      // R91: requires a sufficient balance; no split payments. Conditional $inc, so it never goes negative.
      const updated = await Student.findOneAndUpdate(
        { _id: student._id, walletBalance: { $gte: request.totalCost } },
        { $inc: { walletBalance: -request.totalCost } },
        { new: true, session },
      ).select('walletBalance').lean();
      if (!updated) throw httpError(402, 'Your wallet balance is not sufficient for this request.');
      walletTransaction = new WalletTransaction({
        student: student._id,
        type: E.WALLET_TX_TYPES.DEBIT,
        reason: E.WALLET_TX_REASONS.PAYMENT,
        amount: request.totalCost,
        balanceAfter: updated.walletBalance,
        extraHoursRequest: request._id,
        reference,
      });
    }

    const isGateway = method === E.PAYMENT_METHODS.GATEWAY;
    const record = new FinancialRecord({
      kind: E.FINANCIAL_RECORD_KINDS.PAYMENT,
      reference,
      student: student._id,
      studentSnapshot: by,
      extraHoursRequest: request._id,
      term: request.term,
      amount: request.totalCost,
      currency: request.currency,
      status: recordStatus,
      payment: {
        method,
        attempt,
        // Only the gateway's opaque transaction id is kept (R91): never card numbers, CVVs or passwords.
        ...(isGateway ? { gatewayProvider: 'sandbox', gatewayTransactionId: `SANDBOX-${randomUUID()}` } : {}),
        ...(walletTransaction ? { walletTransaction: walletTransaction._id } : {}),
        ...(succeeded ? { paidAt: now } : { failureReason: GATEWAY_FAILURE_NOTES[gatewayOutcome] }),
      },
      ...(succeeded ? {
        document: { number: `RCPT-${now.getUTCFullYear()}-${randomUUID().slice(0, 10).toUpperCase()}`, issuedAt: now },
      } : {}),
      idempotencyKey: `extra-hours:${request._id}:${method}:${attempt}`,
      // The record's own history (R101): a gateway attempt starts as initiated and the gateway settles it.
      history: isGateway
        ? [
          { to: E.FINANCIAL_RECORD_STATUS.INITIATED, by, at: now },
          { from: E.FINANCIAL_RECORD_STATUS.INITIATED, to: recordStatus, at: now, note: GATEWAY_FAILURE_NOTES[gatewayOutcome] },
        ]
        : [{ to: E.FINANCIAL_RECORD_STATUS.SUCCEEDED, by, at: now }],
    });
    await record.save({ session });
    if (walletTransaction) {
      walletTransaction.financialRecord = record._id;
      await walletTransaction.save({ session });
    }

    // R91: the approved hours and courses apply only after a successful payment.
    const schedule = succeeded ? await activateExtraHours(request, student, session, now) : null;
    request.set({
      ...(schedule ? { schedule: schedule._id, activatedAt: now } : {}),
      'settlement.option': E.SETTLEMENT_OPTIONS.PAY_NOW,
      'settlement.status': settlementStatus,
      'settlement.chosenAt': request.settlement.chosenAt || now,
      'settlement.settledAt': succeeded ? now : null,
      'settlement.activeRecord': succeeded ? record._id : null,
    });
    request.history.push({
      from: previousStatus,
      to: settlementStatus,
      by,
      at: now,
      note: succeeded
        ? `${isGateway ? 'Sandbox gateway' : 'Wallet'} payment succeeded (${reference}).`
        : `${GATEWAY_FAILURE_NOTES[gatewayOutcome]} (${reference})`,
    });
    await request.save({ session });
    await notifyStudent(student._id, request, {
      outcome: settlementStatus, amount: record.amount, currency: record.currency, termName: term.name, reference,
    }, session);
    result = {
      id: String(request._id),
      payment: {
        ...paymentSummary(record, request),
        recordId: String(record._id),
        recordStatus: record.status,
        attempt,
        retryable: !succeeded,
      },
    };
  });

  res.set('Cache-Control', 'private, no-store');
  res.json(result);
}

/* ------------------------------------------------------------------ */
/* R97: payment and deferred-charge history                            */
/* ------------------------------------------------------------------ */

const HISTORY_FIELDS = 'kind reference amount currency status payment.method payment.attempt payment.gatewayTransactionId payment.paidAt deferral document createdAt extraHoursRequest term';

// GET /mine/financial-history: every payment attempt and deferred charge of the logged-in student,
// newest first, with each record's settlement option and status.
export async function listAllMyExtraHoursFinancialHistory(req, res) {
  approvedRequestsFor(req.user);
  const records = await FinancialRecord.find({ student: req.user._id })
    .select(HISTORY_FIELDS)
    .populate('extraHoursRequest', 'settlement.status settlement.option requestedHours courses.courseCode')
    .populate('term', 'name')
    .sort({ createdAt: -1, _id: -1 })
    .lean();
  res.set('Cache-Control', 'private, no-store');
  res.json(records.map((record) => ({
    ...financialSummary(record, record.extraHoursRequest),
    term: record.term?.name ? { id: String(record.term._id), name: record.term.name } : null,
    courseCodes: (record.extraHoursRequest?.courses || []).map((course) => course.courseCode),
    requestedHours: record.extraHoursRequest?.requestedHours ?? null,
  })));
}

// GET /:id/financial-history: the same, for one approved request.
export async function listMyExtraHoursFinancialHistory(req, res) {
  const filter = approvedRequestsFor(req.user);
  assertRequestId(req.params.id);
  const request = await ExtraHoursRequest.findOne({ ...filter, _id: req.params.id }).select('_id settlement').lean();
  if (!request) throw httpError(404, NOT_FOUND);
  const records = await FinancialRecord.find({ student: req.user._id, extraHoursRequest: request._id })
    .select(HISTORY_FIELDS)
    .sort({ createdAt: -1, _id: -1 }).lean();
  res.set('Cache-Control', 'private, no-store');
  res.json(records.map((record) => financialSummary(record, request)));
}

/* ------------------------------------------------------------------ */
/* R94: receipt or deferred-payment confirmation                       */
/* ------------------------------------------------------------------ */

export async function getMyExtraHoursSettlementDocument(req, res) {
  const filter = approvedRequestsFor(req.user);
  assertRequestId(req.params.id);
  if (!mongoose.isObjectIdOrHexString(req.params.recordId)) throw httpError(400, 'Invalid financial record ID.');
  const request = await ExtraHoursRequest.findOne({ ...filter, _id: req.params.id })
    .select('_id term courses requestedHours settlement')
    .populate('term', 'name')
    .lean();
  if (!request) throw httpError(404, NOT_FOUND);
  const record = await FinancialRecord.findOne({
    _id: req.params.recordId,
    student: req.user._id,
    extraHoursRequest: request._id,
    status: { $in: [...DOCUMENT_RECORD_STATUSES] },
  }).lean();
  if (!record) throw httpError(404, 'Settlement document not found.');
  const document = settlementDocument(record, request);
  if (req.query.download === 'true') {
    res.set('Content-Disposition', `attachment; filename="${document.type}-${record.reference}.json"`);
  }
  res.set('Cache-Control', 'private, no-store');
  res.json(document);
}
