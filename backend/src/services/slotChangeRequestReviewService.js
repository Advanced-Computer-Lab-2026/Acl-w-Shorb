// Staff access, query validation and presentation. No database operations.
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import httpError from '../utils/httpError.js';
import { escapeRegex } from './studentDirectory.js';
import { requestView, validateStatus } from './slotChangeRequestService.js';

export function assertSlotChangeReader(user) {
  if (![E.ROLES.ADVISOR, E.ROLES.COORDINATOR].includes(user.role)) {
    throw httpError(403, 'Only advisors and coordinators can review slot-change requests.');
  }
}

function text(value, name) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw httpError(400, `${name} must be a string.`);
  return value.trim() || undefined;
}

function objectId(value, name) {
  if (value && !mongoose.isObjectIdOrHexString(value)) throw httpError(400, `Invalid ${name} id.`);
  return value;
}

function positiveInteger(value, fallback, max, name) {
  if (value === undefined) return fallback;
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < 1 || Number(value) > max) {
    throw httpError(400, `${name} must be a positive whole number no greater than ${max}.`);
  }
  return Number(value);
}

function date(value, name) {
  if (!value) return undefined;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw httpError(400, `${name} must be a valid date in YYYY-MM-DD format.`);
  }
  return parsed;
}

export function parseSlotChangeReviewQuery(query = {}) {
  const read = (key) => text(query[key], key);
  const status = read('status');
  validateStatus(status);
  const search = read('search');
  if (search?.length > E.SLOT_CHANGE_LIMITS.SEARCH) throw httpError(400, 'Search is too long.');
  const advisor = read('advisor');
  if (advisor !== 'unassigned') objectId(advisor, 'advisor');
  const course = objectId(read('course'), 'course');
  const student = objectId(read('student'), 'student');
  const from = date(read('submittedFrom'), 'submittedFrom');
  const to = date(read('submittedTo'), 'submittedTo');
  if (from && to && from > to) throw httpError(400, 'submittedFrom must not be after submittedTo.');
  const page = positiveInteger(read('page'), 1, Number.MAX_SAFE_INTEGER, 'page');
  const pageSize = positiveInteger(read('pageSize'), E.SLOT_CHANGE_LIMITS.PAGE_SIZE, E.SLOT_CHANGE_LIMITS.MAX_PAGE_SIZE, 'pageSize');
  const skip = (page - 1) * pageSize;
  if (!Number.isSafeInteger(skip)) throw httpError(400, 'Page is too large.');
  return { search, status, advisor, course, student, from, to, page, pageSize, skip };
}

export function slotChangeStudentScope(user, advisor, studentId) {
  assertSlotChangeReader(user);
  const assignments = [];
  if (user.role === E.ROLES.ADVISOR) assignments.push({ assignedAdvisor: user._id });
  if (advisor) assignments.push({ assignedAdvisor: advisor === 'unassigned' ? null : advisor });
  return { studentType: E.STUDENT_TYPES.ADVISING, ...(studentId ? { _id: studentId } : {}), ...(assignments.length ? { $and: assignments } : {}) };
}

export function slotChangeSearchPattern(search) {
  return { $regex: search.split(/\s+/).map(escapeRegex).join('\\s+'), $options: 'i' };
}

export function buildSlotChangeReviewFilter(input, studentIds, matchingStudentIds = []) {
  const filter = { student: { $in: studentIds } };
  if (input.status) filter.status = input.status;
  if (input.course) filter.course = input.course;
  if (input.from || input.to) filter.createdAt = {
    ...(input.from ? { $gte: input.from } : {}),
    ...(input.to ? { $lt: new Date(input.to.getTime() + 24 * 60 * 60 * 1000) } : {}),
  };
  if (input.search) filter.$or = [
    { student: { $in: matchingStudentIds } }, { courseCode: slotChangeSearchPattern(input.search) },
  ];
  return filter;
}

export function assertSlotChangeDetailAccess(user, request) {
  assertSlotChangeReader(user);
  const student = request?.student;
  if (!student || student.studentType !== E.STUDENT_TYPES.ADVISING
    || (user.role === E.ROLES.ADVISOR && String(student.assignedAdvisor?._id ?? student.assignedAdvisor) !== String(user._id))) {
    throw httpError(404, 'Slot-change request not found.');
  }
}

export function staffSlotChangeView(request, { details = false } = {}) {
  const student = request.student;
  const advisor = student?.assignedAdvisor;
  return {
    ...requestView(request),
    student: { id: student._id, studentId: student.studentId, fullName: student.fullName },
    advisor: advisor ? { id: advisor._id, fullName: advisor.fullName } : null,
    ...(details ? { studentSnapshot: request.studentSnapshot ?? null, submittedAdvisorId: request.advisor ?? null, history: request.history ?? [] } : {}),
  };
}
