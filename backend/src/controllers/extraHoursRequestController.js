import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import * as E from '../constants/index.js';
import {
  CourseOffering, ExtraHoursRequest, FinancialRecord, Schedule, ScheduleActivity, Section, Student,
  WalletTransaction,
} from '../models/index.js';
import httpError from '../utils/httpError.js';
import personSnapshot from '../utils/personSnapshot.js';

function approvedRequestsFor(user) {
  if (user.studentType !== E.STUDENT_TYPES.ADVISING) {
    throw httpError(403, 'Only advising students can view extra-hours requests.');
  }
  return { student: user._id, 'decision.status': E.DECISION_STATUS.APPROVED };
}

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

function settlementSummary(request) {
  return {
    option: request.settlement?.option ?? null,
    status: request.settlement?.status ?? E.SETTLEMENT_STATUS.NOT_APPLICABLE,
    chosenAt: request.settlement?.chosenAt ?? null,
  };
}

function paymentSummary(record, request) {
  return {
    option: request.settlement?.option ?? null,
    status: request.settlement?.status ?? E.SETTLEMENT_STATUS.NOT_APPLICABLE,
    chosenAt: request.settlement?.chosenAt ?? null,
    method: record?.payment?.method ?? null,
    reference: record?.reference ?? null,
    transactionReference: record?.payment?.gatewayTransactionId ?? null,
  };
}

function sectionFor(sections, type, student) {
  return sections
    .filter((section) => section.type === type)
    .filter((section) => (
      (!section.major && !section.semester)
      || (section.major === student.major && section.semester === student.currentSemester)
    ))
    .sort((a, b) => (a.groupNumber || 0) - (b.groupNumber || 0))[0] || null;
}

async function activateExtraHours(request, student, session) {
  const schedule = await Schedule.findOne({
    ...(request.schedule ? { _id: request.schedule } : {}),
    student: student._id,
    term: request.term,
    kind: E.SCHEDULE_KINDS.ADVISING,
  }).session(session);
  if (!schedule) throw httpError(409, 'The advising schedule is unavailable, so the extra hours cannot be activated.');

  const existingCodes = new Set(schedule.items.map((item) => item.courseCode.toUpperCase()));
  const courses = await Promise.all(request.courses.map(async (course) => {
    const offering = await CourseOffering.findOne({
      term: request.term, course: course.course, status: E.PUBLICATION_STATUS.PUBLISHED,
    }).session(session);
    if (!offering) throw httpError(409, `No published offering is available for ${course.courseCode}.`);
    const sections = await Section.find({ offering: offering._id, term: request.term, course: course.course })
      .session(session).lean();
    return { course, offering, sections };
  }));

  const additions = [];
  for (const { course, offering, sections } of courses) {
    if (existingCodes.has(course.courseCode.toUpperCase())) continue;
    const selected = Object.fromEntries(E.values(E.COMPONENT_TYPES).map((type) => [type, sectionFor(sections, type, student)?._id || null]));
    for (const sectionId of Object.values(selected).filter(Boolean)) {
      const result = await Section.updateOne(
        { _id: sectionId, $expr: { $lt: ['$assignedCount', '$capacity'] } },
        { $inc: { assignedCount: 1 } },
        { session },
      );
      if (result.modifiedCount !== 1) throw httpError(409, `No seat is available for ${course.courseCode}.`);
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
    });
    existingCodes.add(course.courseCode.toUpperCase());
  }

  if (additions.length) {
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
      details: { extraHoursRequest: request._id, courseCodes: additions.map((item) => item.courseCode) },
    }], { session });
  }
  return schedule;
}

// Req 88: include approved requests from earlier terms, too. Ownership is never client-supplied.
export async function listMyApprovedExtraHoursRequests(req, res) {
  const requests = await ExtraHoursRequest.find(approvedRequestsFor(req.user))
    .select('term decision.decidedAt requestedHours totalCost currency')
    .populate('term', 'name')
    .sort({ 'decision.decidedAt': -1, _id: -1 })
    .lean();

  res.set('Cache-Control', 'private, no-store');
  res.json(requests.map(summary));
}

// Req 88: display the approved cost snapshot, without recalculating rates or settling the request.
export async function getMyApprovedExtraHoursRequest(req, res) {
  const filter = approvedRequestsFor(req.user);
  if (!mongoose.isObjectIdOrHexString(req.params.id)) throw httpError(400, 'Invalid extra-hours request ID.');

  const request = await ExtraHoursRequest.findOne({ ...filter, _id: req.params.id })
    .select('term decision.decidedAt courses requestedHours totalCost currency settlement')
    .populate('term', 'name')
    .lean();
  // Do not reveal whether another student's request exists or an unapproved request was found.
  if (!request) throw httpError(404, 'Approved extra-hours request not found.');

  res.set('Cache-Control', 'private, no-store');
  res.json({
    ...summary(request),
    settlement: settlementSummary(request),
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

// Req 90: save only the student's settlement direction. Payment and deferral
// confirmation are separate flows and must not activate the request here.
export async function chooseMyExtraHoursSettlement(req, res) {
  const filter = approvedRequestsFor(req.user);
  if (!mongoose.isObjectIdOrHexString(req.params.id)) throw httpError(400, 'Invalid extra-hours request ID.');

  const option = req.body?.option;
  if (!Object.values(E.SETTLEMENT_OPTIONS).includes(option)) {
    throw httpError(400, 'Choose whether to pay now or add the amount to your next installment.');
  }

  const request = await ExtraHoursRequest.findOne({ ...filter, _id: req.params.id });
  if (!request) throw httpError(404, 'Approved extra-hours request not found.');
  if (request.settlement?.status !== E.SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE) {
    throw httpError(409, 'This extra-hours request is no longer awaiting a payment choice.');
  }

  request.set({
    'settlement.option': option,
    'settlement.chosenAt': new Date(),
  });
  await request.save();

  res.json({
    id: String(request._id),
    settlement: settlementSummary(request),
  });
}

// Req 91: settle a pay-now choice through the wallet or a sandbox gateway.
export async function payMyExtraHoursRequest(req, res) {
  const filter = approvedRequestsFor(req.user);
  if (!mongoose.isObjectIdOrHexString(req.params.id)) throw httpError(400, 'Invalid extra-hours request ID.');
  const method = req.body?.method;
  if (!Object.values(E.PAYMENT_METHODS).includes(method)) {
    throw httpError(400, 'Choose wallet or gateway as the payment method.');
  }

  const request = await ExtraHoursRequest.findOne({ ...filter, _id: req.params.id });
  if (!request) throw httpError(404, 'Approved extra-hours request not found.');
  if (request.settlement?.option !== E.SETTLEMENT_OPTIONS.PAY_NOW) {
    throw httpError(409, 'Choose pay now before selecting a payment method.');
  }
  if (![E.SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE, E.SETTLEMENT_STATUS.FAILED, E.SETTLEMENT_STATUS.CANCELLED]
    .includes(request.settlement?.status)) {
    throw httpError(409, 'This extra-hours request is not available for payment.');
  }

  const student = await Student.findById(req.user._id).select('studentId fullName email role studentType walletBalance').lean();
  if (!student) throw httpError(404, 'Student profile not found.');
  const now = new Date();
  const reference = `TXN-${now.getUTCFullYear()}-${randomUUID().slice(0, 12).toUpperCase()}`;
  const gatewayTransactionId = method === E.PAYMENT_METHODS.GATEWAY ? `SANDBOX-${randomUUID()}` : undefined;

  await mongoose.connection.transaction(async (session) => {
    const previousStatus = request.settlement.status;
    let walletTransaction;
    if (method === E.PAYMENT_METHODS.WALLET) {
      const updatedStudent = await Student.findOneAndUpdate(
        { _id: student._id, walletBalance: { $gte: request.totalCost } },
        { $inc: { walletBalance: -request.totalCost } },
        { new: true, session },
      ).lean();
      if (!updatedStudent) throw httpError(402, 'Your wallet balance is not sufficient for this request.');
      walletTransaction = new WalletTransaction({
        student: student._id,
        type: E.WALLET_TX_TYPES.DEBIT,
        reason: E.WALLET_TX_REASONS.PAYMENT,
        amount: request.totalCost,
        balanceAfter: updatedStudent.walletBalance,
        extraHoursRequest: request._id,
        reference,
      });
      await walletTransaction.save({ session });
    }

    const record = new FinancialRecord({
      kind: E.FINANCIAL_RECORD_KINDS.PAYMENT,
      reference,
      student: student._id,
      studentSnapshot: personSnapshot(student),
      extraHoursRequest: request._id,
      term: request.term,
      amount: request.totalCost,
      currency: request.currency,
      status: E.FINANCIAL_RECORD_STATUS.SUCCEEDED,
      payment: {
        method,
        attempt: 1,
        ...(method === E.PAYMENT_METHODS.GATEWAY
          ? { gatewayProvider: 'sandbox', gatewayTransactionId } : {}),
        ...(walletTransaction ? { walletTransaction: walletTransaction._id } : {}),
        paidAt: now,
      },
      document: { number: `RCPT-${now.getUTCFullYear()}-${randomUUID().slice(0, 10).toUpperCase()}`, issuedAt: now },
      idempotencyKey: `extra-hours:${request._id}:${method}`,
      history: [{ from: previousStatus, to: E.SETTLEMENT_STATUS.PAID, by: personSnapshot(student), at: now }],
    });
    await record.save({ session });
    if (walletTransaction) {
      walletTransaction.financialRecord = record._id;
      await walletTransaction.save({ session });
    }

    const schedule = await activateExtraHours(request, student, session);
    request.set({
      schedule: schedule._id,
      settlement: {
        ...request.settlement.toObject(),
        option: E.SETTLEMENT_OPTIONS.PAY_NOW,
        status: E.SETTLEMENT_STATUS.PAID,
        chosenAt: request.settlement.chosenAt || now,
        settledAt: now,
        activeRecord: record._id,
      },
      activatedAt: now,
    });
    request.history.push({
      from: previousStatus,
      to: E.SETTLEMENT_STATUS.PAID,
      by: personSnapshot(student),
      at: now,
      note: method === E.PAYMENT_METHODS.GATEWAY ? 'Sandbox gateway payment succeeded.' : 'Wallet payment succeeded.',
    });
    await request.save({ session });
    res.locals.payment = paymentSummary(record, request);
  });

  res.json({ id: String(request._id), payment: res.locals.payment });
}
