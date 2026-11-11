import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ExtraHoursRequest } from '../models/index.js';
import httpError from '../utils/httpError.js';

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
