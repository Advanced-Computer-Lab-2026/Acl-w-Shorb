import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  AcademicTerm, Student, Schedule, SwapRequest, SlotChangeRequest, MandatoryCourseRemovalRequest,
  ExtraHoursRequest, ExitExamRequest, GraduationPlan,
} from '../models/index.js';
import httpError from '../utils/httpError.js';
import { pendingStudentRow, groupPendingRows } from './pendingWorkRules.js';

export function validatePendingQuery(query) {
  const oneOf = (key, values) => { if (query[key] && !values.includes(query[key])) throw httpError(400, `Invalid ${key}`); };
  oneOf('groupBy', ['studentType', 'requestType', 'advisor']);
  oneOf('studentType', E.values(E.STUDENT_TYPES));
  oneOf('requestType', [...E.values(E.PENDING_REQUEST_TYPES), 'none']);
  oneOf('status', E.values(E.WORKFLOW_STATUS));
  if (query.advisor && query.advisor !== 'unassigned' && !/^[a-f\d]{24}$/i.test(query.advisor)) throw httpError(400, 'Invalid advisor');
  if (query.term && (typeof query.term !== 'string' || !mongoose.isValidObjectId(query.term))) throw httpError(400, 'Invalid academic term');
  const page = Number(query.page || 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000) throw httpError(400, 'Invalid page number');
  return { page, groupBy: query.groupBy || 'studentType' };
}

export async function pendingWork(query = {}) {
  const { page, groupBy } = validatePendingQuery(query);
  const term = await AcademicTerm.findOne(query.term ? { _id: query.term } : { isCurrent: true }).lean();
  if (!term) throw httpError(404, 'No academic term is available. Ask the Administrator to configure one.');
  const students = await Student.find().select('studentId fullName email studentType major currentSemester assignedAdvisor')
    .populate('assignedAdvisor', 'fullName email').sort({ studentId: 1 }).lean();
  const ids = students.map((s) => s._id);
  const scoped = { term: term._id, student: { $in: ids } };
  const [schedules, swaps, slotChanges, removals, extraHours, exitExams, plans, terms] = await Promise.all([
    Schedule.find(scoped).select('student state kind revision processedAt updatedAt createdAt lastReopenedAt validation').sort({ updatedAt: -1, _id: -1 }).lean(),
    SwapRequest.find({ term: term._id, $or: [{ requester: { $in: ids } }, { completedBy: { $in: ids } }] })
      .select('requester completedBy status expiresAt expiredAt withdrawnAt completedAt createdAt updatedAt currentGroup')
      .populate('currentGroup', 'label groupNumber').lean(),
    SlotChangeRequest.find({ ...scoped, status: E.SLOT_CHANGE_STATUS.PENDING }).select('student status createdAt updatedAt').lean(),
    MandatoryCourseRemovalRequest.find({ ...scoped, 'decision.status': E.DECISION_STATUS.PENDING }).select('student decision createdAt updatedAt').lean(),
    ExtraHoursRequest.find(scoped).select('student decision settlement revokedAt cancellation createdAt updatedAt').lean(),
    ExitExamRequest.find({ student: { $in: ids }, 'decision.status': E.DECISION_STATUS.PENDING }).select('student decision createdAt updatedAt').lean(),
    GraduationPlan.find({ student: { $in: ids }, status: E.GRADUATION_PLAN_STATUS.SUBMITTED }).select('student status submittedAt createdAt updatedAt').lean(),
    AcademicTerm.find().select('name isCurrent termStart').sort({ termStart: -1 }).lean(),
  ]);
  const byStudent = new Map(ids.map((s) => [String(s), {}]));
  const add = (key, records, owners = (r) => [r.student]) => records.forEach((record) => owners(record).filter(Boolean).forEach((owner) => {
    const facts = byStudent.get(String(owner));
    if (facts) (facts[key] ||= []).push(record);
  }));
  add('schedules', schedules); add('swaps', swaps, (r) => [r.requester, r.completedBy]);
  add('slotChanges', slotChanges); add('removals', removals); add('extraHours', extraHours); add('exitExams', exitExams); add('plans', plans);
  const now = new Date();
  const allRows = students.map((student) => pendingStudentRow(student, term._id, byStudent.get(String(student._id)), now));
  const advisors = [...new Map(allRows.filter((r) => r.advisor).map((r) => [r.advisor.id, r.advisor])).values()].sort((a, b) => a.fullName.localeCompare(b.fullName));
  const rows = allRows.filter((r) => (!query.studentType || r.studentType === query.studentType)
    && (!query.advisor || (r.advisor?.id || 'unassigned') === query.advisor)
    && (!query.status || r.status === query.status)
    && (!query.requestType || (query.requestType === 'none' ? !r.requests.length : r.pendingRequestTypes.includes(query.requestType))));
  return {
    term: { id: term._id, name: term.name }, terms, advisors, groupBy, groups: groupPendingRows(rows, groupBy),
    total: rows.length, awaitingAction: rows.filter((r) => r.requests.length || r.blockingStep).length,
    page, pageSize: 25, students: rows.slice((page - 1) * 25, page * 25), checkedAt: now.toISOString(),
  };
}
