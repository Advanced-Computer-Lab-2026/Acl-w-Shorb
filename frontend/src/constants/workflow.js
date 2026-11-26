// Workflow value objects, mirroring backend/src/constants/index.js (only the values the frontend compares against).
// Keep the strings identical to the backend; labels live in constants/student.js.
export const WORKFLOW_STATUS = Object.freeze({
  NOT_STARTED: 'not_started',
  READY_TO_PROCESS: 'ready_to_process',
  PROCESSED: 'processed',
});

export const BLOCKING_STEPS = Object.freeze({
  BUILD_DRAFT: 'advisor_build_draft',
  STUDENT_REVIEW: 'student_review',
  SLOT_CHANGE_DECISION: 'slot_change_decision',
  MANDATORY_REMOVAL_DECISION: 'mandatory_removal_decision',
  EXTRA_HOURS_DECISION: 'extra_hours_decision',
  STUDENT_PAYMENT_CHOICE: 'student_payment_choice',
  PAYMENT_COMPLETION: 'payment_completion',
});

// Backend name: DECISION_STATUS (Coordinator decision on approval-style requests).
export const DECISION_STATUS = Object.freeze({ PENDING: 'pending', APPROVED: 'approved' });

export const GRADUATION_PLAN_STATUS = Object.freeze({ DRAFT: 'draft', SUBMITTED: 'submitted' });

// Blocking steps that wait on a Coordinator decision.
export const COORDINATOR_STEPS = Object.freeze([
  BLOCKING_STEPS.SLOT_CHANGE_DECISION,
  BLOCKING_STEPS.MANDATORY_REMOVAL_DECISION,
  BLOCKING_STEPS.EXTRA_HOURS_DECISION,
]);

// Blocking steps that wait on the student's payment.
export const PAYMENT_STEPS = Object.freeze([BLOCKING_STEPS.STUDENT_PAYMENT_CHOICE, BLOCKING_STEPS.PAYMENT_COMPLETION]);
