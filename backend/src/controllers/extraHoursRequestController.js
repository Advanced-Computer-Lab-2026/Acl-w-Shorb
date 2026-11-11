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
    .select('term decision.decidedAt courses requestedHours totalCost currency')
    .populate('term', 'name')
    .lean();
  // Do not reveal whether another student's request exists or an unapproved request was found.
  if (!request) throw httpError(404, 'Approved extra-hours request not found.');

  res.set('Cache-Control', 'private, no-store');
  res.json({
    ...summary(request),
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
