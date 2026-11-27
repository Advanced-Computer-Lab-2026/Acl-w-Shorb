import * as E from '../constants/index.js';
import { ExtraHoursRequest } from '../models/index.js';
import { assertAdvisor, validId } from './extraHoursService.js';
import httpError from '../utils/httpError.js';

export function extraHoursScope(user) {
  if (user.role === E.ROLES.COORDINATOR) return {};
  if (user.role === E.ROLES.ADVISOR) { assertAdvisor(user); return { 'requestedBy.user': user._id }; }
  if (user.role === E.ROLES.STUDENT && user.studentType === E.STUDENT_TYPES.ADVISING) return { student: user._id };
  throw httpError(403, 'Extra-hours requests are available to advising students, Advisors and Coordinators');
}
export function extraHoursFilters(query, user) {
  const filter = extraHoursScope(user);
  const page = Number(query.page || 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000) throw httpError(400, 'Invalid page');
  if (query.student) {
    validId(query.student, 'student id');
    if (user.role === E.ROLES.STUDENT && String(user._id) !== query.student) throw httpError(403, 'You can only view your own requests');
    filter.student = query.student;
  }
  if (query.search) {
    const advisorSearch = user.role === E.ROLES.ADVISOR;
    if (typeof query.search !== 'string' || query.search.length > 50) {
      throw httpError(400, advisorSearch ? 'Student search must be at most 50 characters' : 'Student ID search must be at most 50 characters');
    }
    const match = { $regex: query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    if (advisorSearch) filter.$or = [{ 'studentSnapshot.studentId': match }, { 'studentSnapshot.fullName': match }];
    else filter['studentSnapshot.studentId'] = match;
  }
  for (const [key, path, allowed] of [
    ['decision', 'decision.status', E.values(E.DECISION_STATUS)],
    ['settlementOption', 'settlement.option', E.values(E.SETTLEMENT_OPTIONS)],
    ['settlementStatus', 'settlement.status', E.values(E.SETTLEMENT_STATUS)],
  ]) if (query[key]) {
    if (!allowed.includes(query[key])) throw httpError(400, `Invalid ${key}`);
    filter[path] = query[key];
  }
  if (query.advisor) {
    validId(query.advisor, 'Advisor id');
    if (user.role === E.ROLES.ADVISOR && query.advisor !== String(user._id)) throw httpError(403, 'You can only view your own requests');
    filter['requestedBy.user'] = query.advisor;
  }
  return { filter, page };
}
export async function listExtraHours(user, query = {}) {
  const { filter, page } = extraHoursFilters(query, user);
  const [requests, total] = await Promise.all([
    ExtraHoursRequest.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 20).limit(20).lean(),
    ExtraHoursRequest.countDocuments(filter),
  ]);
  // Include historical requesting Advisors, even after removal from the system.
  const advisors = user.role === E.ROLES.COORDINATOR
    ? await ExtraHoursRequest.aggregate([{ $match: { 'requestedBy.user': { $ne: null } } }, { $sort: { createdAt: -1 } },
      { $group: { _id: '$requestedBy.user', fullName: { $first: '$requestedBy.fullName' }, email: { $first: '$requestedBy.email' } } }, { $sort: { fullName: 1 } }]) : [];
  return { requests, total, page, pageSize: 20, advisors };
}
export async function getExtraHours(user, requestId) {
  validId(requestId, 'request id');
  const request = await ExtraHoursRequest.findOne({ _id: requestId, ...extraHoursScope(user) }).lean();
  if (!request) throw httpError(404, 'Extra-hours request not found');
  return request;
}
