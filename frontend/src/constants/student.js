export const STUDENT_TYPES = Object.freeze({ NORMAL: 'normal', ADVISING: 'advising' });
export const SWAP_STATUS_LABELS = Object.freeze({ open: 'Open', completed: 'Completed', withdrawn: 'Withdrawn', expired: 'Expired', revoked: 'Revoked' });
export const SCHEDULE_STATES = Object.freeze({ READY_FOR_REVIEW: 'ready_for_review', PROCESSED: 'processed' });
export const COMPONENT_LABELS = Object.freeze({ lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' });
export const EXTRA_HOURS_SETTLEMENT_OPTIONS = Object.freeze({
  PAY_NOW: 'pay_now',
  DEFER: 'defer_to_installment',
});
export const EXTRA_HOURS_SETTLEMENT_OPTION_LABELS = Object.freeze({
  pay_now: 'Pay now',
  defer_to_installment: 'Add to next installment',
});
export const EXTRA_HOURS_SETTLEMENT_STATUS = Object.freeze({
  AWAITING_PAYMENT_CHOICE: 'awaiting_payment_choice',
  PAID: 'paid',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
  DEFERRED: 'deferred_to_next_installment',
  REFUNDED: 'refunded',
});
export const EXTRA_HOURS_RECORD_STATUS = Object.freeze({
  SUCCEEDED: 'succeeded',
  OUTSTANDING: 'outstanding',
});
export const EXTRA_HOURS_PAYMENT_METHODS = Object.freeze({
  WALLET: 'wallet',
  GATEWAY: 'gateway',
});
export const EXTRA_HOURS_PAYMENT_METHOD_LABELS = Object.freeze({
  wallet: 'Wallet',
  gateway: 'Card (Stripe)',
});
export const EXTRA_HOURS_FINANCIAL_STATUS_LABELS = Object.freeze({
  initiated: 'In progress',
  succeeded: 'Succeeded',
  failed: 'Failed',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
  outstanding: 'Outstanding',
  settled: 'Settled',
  voided: 'Voided',
});

// Student directory labels (Req 50-52). Must match WORKFLOW_STATUS, BLOCKING_STEPS, ADVISING_REASONS and
// PENDING_REQUEST_TYPES in backend/src/constants/index.js.
export const WORKFLOW_STATUS_LABELS = Object.freeze({
  schedule_assigned: 'Schedule Assigned',
  swap_request_open: 'Swap Request Open',
  swap_completed: 'Swap Completed',
  swap_withdrawn: 'Swap Withdrawn',
  swap_expired: 'Swap Expired',
  not_started: 'Not Started',
  draft: 'Draft',
  ready_for_student_review: 'Ready for Student Review',
  change_request_pending: 'Change Request Pending',
  pending_approval: 'Pending Approval',
  awaiting_payment_choice: 'Awaiting Payment Choice',
  deferred_to_next_installment: 'Deferred to Next Installment',
  ready_to_process: 'Ready to Process',
  processed: 'Processed',
  reopened: 'Reopened',
});
export const NORMAL_WORKFLOW_STATUSES = Object.freeze(['schedule_assigned', 'swap_request_open', 'swap_completed', 'swap_withdrawn', 'swap_expired']);

export const BLOCKING_STEP_LABELS = Object.freeze({
  advisor_build_draft: 'Advisor builds draft',
  student_review: 'Student review',
  slot_change_decision: 'Slot-change decision',
  mandatory_removal_decision: 'Mandatory-removal decision',
  extra_hours_decision: 'Extra-hours decision',
  student_payment_choice: 'Student payment choice',
  payment_completion: 'Payment completion',
  processing: 'Processing',
  swap_partner: 'Waiting for a swap partner',
});

export const ADVISING_REASON_LABELS = Object.freeze({
  probation: 'Probation',
  more_than_two_failed_in_season: 'More than two failed in a season',
  unattended_courses: 'Unattended courses',
  undeclared_major: 'Undeclared major',
  transfer: 'Transfer',
});

export const PENDING_REQUEST_LABELS = Object.freeze({
  slot_change: 'Slot change',
  mandatory_removal: 'Mandatory-course removal',
  extra_hours: 'Extra hours',
  exit_exam: 'Exit exam',
  graduation_plan: 'Graduation plan',
  swap: 'Schedule swap',
  financial_reversal: 'Financial reversal',
});

/** The label for a stored value, or a readable fallback ("some_value" -> "Some value"); '—' when empty. */
export function labelFor(labels, value) {
  if (value === null || value === undefined || value === '') return '—';
  return labels[value] || String(value).replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}

/** [{ value, label }] for a <select>. */
export const optionsFrom = (labels, keys = Object.keys(labels)) => keys.map((value) => ({ value, label: labels[value] }));
