import * as E from '../constants/index.js';
import {
  AcademicTerm,
  ExitExamRequest,
  ExtraHoursRequest,
  GraduationPlan,
  MandatoryCourseRemovalRequest,
  Schedule,
  SlotChangeRequest,
  Student,
  SwapRequest,
} from '../models/index.js';
import { deriveWorkflow } from './workflowService.js';
import { isUnresolvedSettlement } from './extraHoursSettlementRules.js';
import { completenessProblems, populateForValidation, validateAdvisingSchedule } from './scheduleValidationService.js';

const latestByStudent = (documents, field = 'student') => {
  const result = new Map();
  documents
    .sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0))
    .forEach((document) => {
      const id = String(document[field]);
      if (!result.has(id)) result.set(id, document);
    });
  return result;
};

const addRequest = (requests, request) => {
  requests.push({
    id: request.id,
    type: request.type,
    status: request.status,
    awaitingRole: request.awaitingRole || null,
    advisorId: request.advisorId || null,
    updatedAt: request.updatedAt || request.createdAt || null,
  });
};

export function requestContext(studentId, data) {
  const requests = [];
  const pendingRequestTypes = [];
  let blockingStep = null;
  let statusOverride = null;
  let awaitingRole = null;
  let latestActionAt = null;

  const setAction = (status, step, role, type, request) => {
    statusOverride = status;
    blockingStep = step;
    awaitingRole = role;
    pendingRequestTypes.push(type);
    latestActionAt = request.updatedAt || request.createdAt || null;
  };

  data.slotChanges.filter((r) => String(r.student) === studentId).forEach((r) => {
    addRequest(requests, {
      id: r._id,
      type: E.PENDING_REQUEST_TYPES.SLOT_CHANGE,
      status: r.status,
      awaitingRole: 'advisor_or_coordinator',
      advisorId: r.advisor,
      updatedAt: r.updatedAt,
      createdAt: r.createdAt,
    });
    setAction(E.WORKFLOW_STATUS.CHANGE_REQUEST_PENDING, E.BLOCKING_STEPS.SLOT_CHANGE_DECISION,
      'advisor_or_coordinator', E.PENDING_REQUEST_TYPES.SLOT_CHANGE, r);
  });

  const approvalRequests = [
    ...data.mandatoryRemovals.filter((r) => String(r.student) === studentId).map((r) => ({
      ...r, type: E.PENDING_REQUEST_TYPES.MANDATORY_REMOVAL, status: r.decision?.status,
    })),
    ...data.extraHours.filter((r) => String(r.student) === studentId && r.decision?.status === E.DECISION_STATUS.PENDING)
      .map((r) => ({ ...r, type: E.PENDING_REQUEST_TYPES.EXTRA_HOURS, status: r.decision.status })),
    ...data.exitExams.filter((r) => String(r.student) === studentId).map((r) => ({
      ...r, type: E.PENDING_REQUEST_TYPES.EXIT_EXAM, status: r.decision?.status,
    })),
    ...data.graduationPlans.filter((r) => String(r.student) === studentId && r.status === E.GRADUATION_PLAN_STATUS.SUBMITTED)
      .map((r) => ({ ...r, type: E.PENDING_REQUEST_TYPES.GRADUATION_PLAN, status: r.status })),
  ];
  const approvalStepFor = (type) => type === E.PENDING_REQUEST_TYPES.EXTRA_HOURS
    ? E.BLOCKING_STEPS.EXTRA_HOURS_DECISION
    : E.BLOCKING_STEPS.MANDATORY_REMOVAL_DECISION;
  approvalRequests
    .filter((r) => r.status === E.DECISION_STATUS.PENDING || r.status === E.GRADUATION_PLAN_STATUS.SUBMITTED)
    .forEach((r) => {
      addRequest(requests, {
        id: r._id,
        type: r.type,
        status: r.status,
        awaitingRole: 'coordinator',
        advisorId: r.requestedBy?.user || r.createdBy?.user || null,
        updatedAt: r.updatedAt,
        createdAt: r.createdAt,
      });
      setAction(E.WORKFLOW_STATUS.PENDING_APPROVAL, approvalStepFor(r.type),
        'coordinator', r.type, r);
    });

  data.extraHours.filter((r) => String(r.student) === studentId).forEach((r) => {
    // R90/R93: a failed or cancelled gateway attempt still awaits the student's settlement.
    const settlementStatus = isUnresolvedSettlement(r)
      ? E.SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE
      : r.settlement?.status;
    if (![E.SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE, E.SETTLEMENT_STATUS.DEFERRED].includes(settlementStatus)) return;
    if (settlementStatus === E.SETTLEMENT_STATUS.DEFERRED && r.revokedAt) return;
    const status = settlementStatus === E.SETTLEMENT_STATUS.DEFERRED
      ? E.WORKFLOW_STATUS.DEFERRED_TO_NEXT_INSTALLMENT
      : E.WORKFLOW_STATUS.AWAITING_PAYMENT_CHOICE;
    const step = settlementStatus === E.SETTLEMENT_STATUS.DEFERRED
      ? null
      : E.BLOCKING_STEPS.STUDENT_PAYMENT_CHOICE;
    addRequest(requests, {
      id: r._id,
      type: E.PENDING_REQUEST_TYPES.EXTRA_HOURS,
      status: settlementStatus,
      awaitingRole: settlementStatus === E.SETTLEMENT_STATUS.DEFERRED ? null : 'student',
      advisorId: r.requestedBy?.user,
      updatedAt: r.updatedAt,
      createdAt: r.createdAt,
    });
    if (settlementStatus === E.SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE) {
      setAction(status, step, 'student', E.PENDING_REQUEST_TYPES.EXTRA_HOURS, r);
    } else if (!statusOverride) {
      statusOverride = status;
      latestActionAt = r.updatedAt || r.createdAt || null;
    }
  });

  return {
    requests,
    pendingRequestTypes: [...new Set(pendingRequestTypes)],
    statusOverride,
    blockingStep,
    awaitingRole,
    latestActionAt,
  };
}

function swapContext(student, swaps) {
  if (student.studentType !== E.STUDENT_TYPES.NORMAL) return [];
  return swaps.filter((swap) => (
    swap.status === E.SWAP_STATUS.OPEN && String(swap.requester) === String(student._id)
    || swap.status === E.SWAP_STATUS.COMPLETED
  )).map((swap) => ({
    id: swap._id,
    type: E.PENDING_REQUEST_TYPES.SWAP,
    status: swap.status,
    awaitingRole: swap.status === E.SWAP_STATUS.OPEN ? 'swap_partner' : null,
    updatedAt: swap.completedAt || swap.updatedAt || swap.createdAt,
  }));
}

export function dashboardRequestContext(studentId, data, scheduleId) {
  const context = requestContext(studentId, data);
  const matchingSlotChange = data.slotChanges.some((request) =>
    String(request.student) === studentId && String(request.schedule) === String(scheduleId));
  const approvals = [
    [E.PENDING_REQUEST_TYPES.MANDATORY_REMOVAL, E.BLOCKING_STEPS.MANDATORY_REMOVAL_DECISION],
    [E.PENDING_REQUEST_TYPES.EXTRA_HOURS, E.BLOCKING_STEPS.EXTRA_HOURS_DECISION],
  ];
  const approval = approvals.find(([type]) => context.requests.some((request) =>
    request.type === type && request.awaitingRole === 'coordinator'));
  const settlement = context.requests.some((request) => request.awaitingRole === 'student');
  data.extraHours.filter((request) => String(request.student) === studentId
    && request.settlement?.status === E.SETTLEMENT_STATUS.PAID
    && !request.revokedAt && !request.cancellation?.cancelledAt).forEach((request) => {
    addRequest(context.requests, {
      id: request._id,
      type: E.PENDING_REQUEST_TYPES.EXTRA_HOURS,
      status: request.settlement.status,
      advisorId: request.requestedBy?.user,
      updatedAt: request.updatedAt,
      createdAt: request.createdAt,
    });
  });
  const blocker = matchingSlotChange
    ? [E.WORKFLOW_STATUS.CHANGE_REQUEST_PENDING, E.BLOCKING_STEPS.SLOT_CHANGE_DECISION, 'advisor_or_coordinator']
    : approval
      ? [E.WORKFLOW_STATUS.PENDING_APPROVAL, approval[1], 'coordinator']
      : settlement
        ? [E.WORKFLOW_STATUS.AWAITING_PAYMENT_CHOICE, E.BLOCKING_STEPS.STUDENT_PAYMENT_CHOICE, 'student']
        : [null, null, null];
  const [statusOverride, blockingStep, awaitingRole] = blocker;
  return { ...context, statusOverride, blockingStep, awaitingRole };
}

async function addProcessingReadiness(rows, scheduleByStudent) {
  const eligible = rows.filter((row) => row.workflowStatus === E.WORKFLOW_STATUS.READY_FOR_STUDENT_REVIEW);
  for (let offset = 0; offset < eligible.length; offset += 10) {
    const batch = eligible.slice(offset, offset + 10);
    const ids = batch.map((row) => scheduleByStudent.get(String(row.id))._id);
    const schedules = await populateForValidation(Schedule.find({ _id: { $in: ids }, state: E.SCHEDULE_STATES.READY_FOR_REVIEW }));
    const byStudent = new Map(schedules.map((schedule) => [String(schedule.student), schedule]));
    await Promise.all(batch.map(async (row) => {
      const schedule = byStudent.get(String(row.id));
      if (!schedule) return;
      const validation = await validateAdvisingSchedule(schedule);
      const problems = completenessProblems(schedule, validation, { emptyMessage: 'Assign the required courses before processing this schedule.' });
      row.processingReadiness = { ready: problems.length === 0, problems };
    }));
  }
}

export async function buildWorkflowDashboard({ termId } = {}) {
  const term = termId
    ? await AcademicTerm.findById(termId).select('_id').lean()
    : await AcademicTerm.findOne({ isCurrent: true }).select('_id').lean();
  if (!term) throw new Error('No current academic term is configured');

  const students = await Student.find({})
    .select('fullName email studentId studentType major currentSemester assignedAdvisor workflow accountStatus')
    .populate('assignedAdvisor', 'fullName email')
    .lean();
  const ids = students.map((student) => student._id);
  const [schedules, swaps, slotChanges, mandatoryRemovals, extraHours, exitExams, graduationPlans] = await Promise.all([
    Schedule.find({ term: term._id, student: { $in: ids } }).select('student state lastReopenedAt updatedAt').lean(),
    SwapRequest.find({ term: term._id, $or: [{ requester: { $in: ids } }, { completedBy: { $in: ids } }] })
      .select('requester completedBy status createdAt completedAt withdrawnAt expiredAt expiresAt updatedAt').lean(),
    SlotChangeRequest.find({ term: term._id, student: { $in: ids }, status: E.SLOT_CHANGE_STATUS.PENDING })
      .select('student schedule advisor status createdAt updatedAt').lean(),
    MandatoryCourseRemovalRequest.find({ term: term._id, student: { $in: ids } })
      .select('student requestedBy decision createdAt updatedAt').lean(),
    ExtraHoursRequest.find({ term: term._id, student: { $in: ids } })
      .select('student requestedBy decision settlement revokedAt cancellation createdAt updatedAt').lean(),
    ExitExamRequest.find({ student: { $in: ids } }).select('student requestedBy decision createdAt updatedAt').lean(),
    GraduationPlan.find({ student: { $in: ids } }).select('student createdBy status createdAt updatedAt').lean(),
  ]);

  const scheduleByStudent = latestByStudent(schedules);
  const now = new Date();
  const currentSwaps = swaps.map((swap) => (
    swap.status === E.SWAP_STATUS.OPEN && swap.expiresAt && new Date(swap.expiresAt) <= now
      ? { ...swap, status: E.SWAP_STATUS.EXPIRED, expiredAt: swap.expiresAt }
      : swap
  ));
  const rows = students.map((student) => {
    const id = String(student._id);
    const schedule = scheduleByStudent.get(id) || null;
    const studentSwaps = currentSwaps.filter((r) => String(r.requester) === id || String(r.completedBy) === id);
    const context = dashboardRequestContext(id, {
      slotChanges,
      mandatoryRemovals,
      extraHours,
      exitExams,
      graduationPlans,
    }, schedule?._id ?? null);
    const workflow = deriveWorkflow(student, term._id, {
      schedule,
      swaps: studentSwaps,
    });
    const useRequestBlocker = student.studentType === E.STUDENT_TYPES.ADVISING
      && schedule?.state !== E.SCHEDULE_STATES.PROCESSED && context.statusOverride;
    const requests = [...swapContext(student, studentSwaps), ...context.requests];
    return {
      id: student._id,
      fullName: student.fullName,
      email: student.email,
      studentId: student.studentId,
      studentType: student.studentType,
      major: student.major,
      currentSemester: student.currentSemester,
      assignedAdvisor: student.assignedAdvisor,
      hasSchedule: Boolean(schedule),
      workflowStatus: useRequestBlocker ? context.statusOverride : workflow.status,
      blockingStep: useRequestBlocker ? context.blockingStep : workflow.blockingStep,
      awaitingRole: useRequestBlocker ? context.awaitingRole
        : requests.find((request) => request.awaitingRole === 'swap_partner')?.awaitingRole || null,
      pendingRequestTypes: [...new Set([...workflow.pendingRequestTypes, ...context.pendingRequestTypes])],
      requestTypes: [...new Set(requests.map((request) => request.type))],
      requests,
      requestsAwaitingAction: requests.filter((r) => r.awaitingRole),
      lastUpdate: context.latestActionAt || workflow.updatedAt || student.workflow?.updatedAt || null,
      accountStatus: student.accountStatus,
    };
  });
  await addProcessingReadiness(rows, scheduleByStudent);

  const grouped = { byStudentType: {}, byRequestType: {}, byAdvisor: {} };
  rows.forEach((row) => {
    const add = (group, key) => {
      if (!group[key]) group[key] = [];
      group[key].push(row);
    };
    add(grouped.byStudentType, row.studentType);
    row.requestTypes.forEach((type) => add(grouped.byRequestType, type));
    add(grouped.byAdvisor, row.assignedAdvisor?._id ? String(row.assignedAdvisor._id) : 'unassigned');
  });

  return { term: term._id, count: rows.length, data: rows, grouped };
}
