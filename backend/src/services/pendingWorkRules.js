import * as E from '../constants/index.js';
import { deriveWorkflow } from './workflowService.js';

const id = (value) => String(value?._id || value || '');
const newest = (records) => [...records].sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0))[0] || null;
const isPending = (r) => r.decision?.status === E.DECISION_STATUS.PENDING;

// Read-only derivation: cached Student.workflow is never treated as authoritative here.
export function pendingStudentRow(student, termId, facts, now = new Date()) {
  const kind = student.studentType === E.STUDENT_TYPES.NORMAL ? E.SCHEDULE_KINDS.STANDARD : E.SCHEDULE_KINDS.ADVISING;
  const schedule = newest((facts.schedules || []).filter((s) => !s.kind || s.kind === kind));
  const swaps = (facts.swaps || []).map((r) => r.status === E.SWAP_STATUS.OPEN && new Date(r.expiresAt) <= now
    ? { ...r, status: E.SWAP_STATUS.EXPIRED, expiredAt: r.expiresAt } : r);
  const requests = [];
  const add = (type, record, status) => requests.push({ id: id(record), type, status, submittedAt: record.createdAt || record.submittedAt || null });
  for (const r of facts.slotChanges || []) if (r.status === E.SLOT_CHANGE_STATUS.PENDING) add(E.PENDING_REQUEST_TYPES.SLOT_CHANGE, r, r.status);
  for (const r of facts.removals || []) if (isPending(r)) add(E.PENDING_REQUEST_TYPES.MANDATORY_REMOVAL, r, r.decision.status);
  const extras = (facts.extraHours || []).filter((r) => !r.revokedAt && !r.cancellation?.cancelledAt);
  for (const r of extras) {
    if (isPending(r)) add(E.PENDING_REQUEST_TYPES.EXTRA_HOURS, r, E.DECISION_STATUS.PENDING);
    else if (r.decision?.status === E.DECISION_STATUS.APPROVED && ![E.SETTLEMENT_STATUS.PAID, E.SETTLEMENT_STATUS.DEFERRED, E.SETTLEMENT_STATUS.REFUNDED].includes(r.settlement?.status)) {
      const status = r.settlement?.status;
      add(E.PENDING_REQUEST_TYPES.EXTRA_HOURS, r, !status || status === E.SETTLEMENT_STATUS.NOT_APPLICABLE ? E.SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE : status);
    }
  }
  for (const r of facts.exitExams || []) if (isPending(r)) add(E.PENDING_REQUEST_TYPES.EXIT_EXAM, r, r.decision.status);
  // Private graduation drafts are intentionally absent from coordinator work queues.
  for (const r of facts.plans || []) if (r.status === E.GRADUATION_PLAN_STATUS.SUBMITTED) add(E.PENDING_REQUEST_TYPES.GRADUATION_PLAN, r, r.status);
  for (const r of swaps) if (r.status === E.SWAP_STATUS.OPEN && id(r.requester) === id(student)) add(E.PENDING_REQUEST_TYPES.SWAP, r, r.status);

  const has = (type) => requests.some((r) => r.type === type);
  // Assignment resets processedAt; a swap only changes updatedAt. Keep all swaps
  // in history, but older terminal events must not override a later assignment.
  const assignedAt = new Date(schedule?.processedAt || schedule?.createdAt || 0).getTime();
  const currentSwaps = swaps.filter((r) => r.status === E.SWAP_STATUS.OPEN
    || new Date(r.completedAt || r.withdrawnAt || r.expiredAt || r.createdAt || 0).getTime() >= assignedAt);
  const workflow = deriveWorkflow(student, termId, { schedule, swaps: currentSwaps, pendingSlotChange: has(E.PENDING_REQUEST_TYPES.SLOT_CHANGE) }, now);
  if (student.studentType === E.STUDENT_TYPES.ADVISING && !has(E.PENDING_REQUEST_TYPES.SLOT_CHANGE)) {
    if (has(E.PENDING_REQUEST_TYPES.MANDATORY_REMOVAL)) {
      workflow.status = E.WORKFLOW_STATUS.PENDING_APPROVAL; workflow.blockingStep = E.BLOCKING_STEPS.MANDATORY_REMOVAL_DECISION;
    } else if (extras.some(isPending)) {
      workflow.status = E.WORKFLOW_STATUS.PENDING_APPROVAL; workflow.blockingStep = E.BLOCKING_STEPS.EXTRA_HOURS_DECISION;
    } else if (has(E.PENDING_REQUEST_TYPES.EXTRA_HOURS)) {
      workflow.status = E.WORKFLOW_STATUS.AWAITING_PAYMENT_CHOICE;
      workflow.blockingStep = extras.some((r) => r.settlement?.status === E.SETTLEMENT_STATUS.PAYMENT_IN_PROGRESS)
        ? E.BLOCKING_STEPS.PAYMENT_COMPLETION : E.BLOCKING_STEPS.STUDENT_PAYMENT_CHOICE;
    } else if (schedule && schedule.state !== E.SCHEDULE_STATES.PROCESSED) {
      const approved = extras.filter((r) => r.decision?.status === E.DECISION_STATUS.APPROVED);
      if (approved.some((r) => r.settlement?.status === E.SETTLEMENT_STATUS.DEFERRED)) {
        workflow.status = E.WORKFLOW_STATUS.DEFERRED_TO_NEXT_INSTALLMENT;
        workflow.blockingStep = schedule.state === E.SCHEDULE_STATES.DRAFT ? E.BLOCKING_STEPS.BUILD_DRAFT : E.BLOCKING_STEPS.PROCESSING;
      } else if (approved.length && schedule.state === E.SCHEDULE_STATES.READY_FOR_REVIEW && schedule.validation?.isComplete
        && !(schedule.validation?.issues || []).some((i) => i.blocking)) {
        workflow.status = E.WORKFLOW_STATUS.READY_TO_PROCESS; workflow.blockingStep = E.BLOCKING_STEPS.PROCESSING;
      }
    }
  }
  const events = [schedule, ...swaps, ...Object.values(facts).flat()].filter(Boolean)
    .flatMap((r) => [r.updatedAt, r.createdAt, r.submittedAt, r.completedAt, r.withdrawnAt, r.expiredAt, r.decision?.decidedAt, r.settlement?.settledAt]).filter(Boolean).map((v) => new Date(v).getTime()).filter(Number.isFinite);
  return {
    id: id(student), studentId: student.studentId, fullName: student.fullName, email: student.email,
    studentType: student.studentType, major: student.major, semester: student.currentSemester,
    advisor: student.assignedAdvisor ? { id: id(student.assignedAdvisor), fullName: student.assignedAdvisor.fullName, email: student.assignedAdvisor.email } : null,
    status: workflow.status, blockingStep: workflow.blockingStep, requests,
    pendingRequestTypes: [...new Set(requests.map((r) => r.type))],
    updatedAt: events.length ? new Date(Math.max(...events)).toISOString() : null,
    swaps: swaps.map((r) => ({ id: id(r), status: r.status, role: id(r.requester) === id(student) ? 'requester' : 'completer', currentGroup: r.currentGroup, completedAt: r.completedAt || null })),
  };
}

export function groupPendingRows(rows, groupBy) {
  const groups = new Map();
  for (const row of rows) {
    const keys = groupBy === 'advisor' ? [row.advisor?.id || 'unassigned']
      : groupBy === 'requestType' ? row.pendingRequestTypes.length ? row.pendingRequestTypes : ['none'] : [row.studentType];
    for (const key of keys) {
      if (!groups.has(key)) groups.set(key, { key, label: groupBy === 'advisor' ? row.advisor?.fullName || 'Unassigned' : key, students: 0, requests: 0 });
      const group = groups.get(key); group.students += 1;
      group.requests += row.requests.filter((r) => groupBy !== 'requestType' || r.type === key).length;
    }
  }
  return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label));
}
