// Req 7, 8, 50-52: the MongoDB filter behind the student directory (GET /api/students).
// Plain function (no database) so every filter can be unit-tested.
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import httpError from '../utils/httpError.js';
import { studentDirectoryFilter } from './studentAccess.js';

/** Search text is matched literally: "(" or "." must not be read as regex syntax. */
export const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const oneOf = (value, allowed, label) => {
  if (!allowed.includes(value)) throw httpError(400, `${label} must be one of: ${allowed.join(', ')}`);
  return value;
};

/**
 * query: { search, studentType, advisor, major, semester, standing, status, blockingStep,
 *          accountStatus, advisingReason, pendingRequestType }
 *   advisor = an advisor's id, or "unassigned" for students without one (Req 52 "My assigned students"
 *   is the advisor's own id).
 * Throws 400 for values that can never match, so a typo is reported instead of returning nothing.
 */
export function buildStudentFilter(query, user) {
  const {
    search, studentType, advisor, major, semester, standing, status, blockingStep, accountStatus,
    advisingReason, pendingRequestType,
  } = query;
  const filter = studentDirectoryFilter(user, studentType);

  if (search && String(search).trim()) {
    // Req 51: any run of spaces in a full name matches any run of spaces ("Ahmed  Khaled" finds "Ahmed Khaled").
    const text = String(search).trim().split(/\s+/).map(escapeRegex).join('\\s+');
    const pattern = { $regex: text, $options: 'i' };
    filter.$or = [{ studentId: pattern }, { fullName: pattern }, { email: pattern }];
  }
  if (advisor) {
    if (advisor === 'unassigned') filter.assignedAdvisor = null;
    else if (mongoose.isValidObjectId(advisor)) filter.assignedAdvisor = advisor;
    else throw httpError(400, 'Advisor must be an advisor id or "unassigned"');
  }
  if (major) filter.major = oneOf(major, E.values(E.MAJORS), 'Major');
  if (semester) {
    const n = Number(semester);
    if (!Number.isInteger(n) || n < 1 || n > 12) throw httpError(400, 'Semester must be a whole number from 1 to 12');
    filter.currentSemester = n;
  }
  if (standing) filter.academicStanding = oneOf(standing, E.values(E.ACADEMIC_STANDING), 'Academic standing');
  // An advising student with no stored workflow is shown as Not Started / Advisor builds draft
  // (WorkflowService.calculateStatus), so filtering by those values must find them too.
  // ($and, because search already uses $or.)
  const notStartedYet = { studentType: E.STUDENT_TYPES.ADVISING, 'workflow.status': null };
  const either = [];
  if (status) {
    oneOf(status, E.values(E.WORKFLOW_STATUS), 'Workflow status');
    if (status === E.WORKFLOW_STATUS.NOT_STARTED) either.push({ $or: [{ 'workflow.status': status }, notStartedYet] });
    else filter['workflow.status'] = status;
  }
  if (blockingStep) {
    oneOf(blockingStep, E.values(E.BLOCKING_STEPS), 'Blocking step');
    if (blockingStep === E.BLOCKING_STEPS.BUILD_DRAFT) either.push({ $or: [{ 'workflow.blockingStep': blockingStep }, notStartedYet] });
    else filter['workflow.blockingStep'] = blockingStep;
  }
  if (either.length) filter.$and = either;
  if (accountStatus) filter.accountStatus = oneOf(accountStatus, E.values(E.ACCOUNT_STATUS), 'Account status');
  // Req 52: advising reason and pending-request type.
  if (advisingReason) filter.advisingReasons = oneOf(advisingReason, E.values(E.ADVISING_REASONS), 'Advising reason');
  if (pendingRequestType) {
    filter['workflow.pendingRequestTypes'] = oneOf(pendingRequestType, E.values(E.PENDING_REQUEST_TYPES), 'Pending request type');
  }
  return filter;
}
