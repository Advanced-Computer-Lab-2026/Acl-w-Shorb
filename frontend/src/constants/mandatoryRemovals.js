// Mandatory-course removal requests (Req 64-69). Values must match DECISION_STATUS and MANDATORY_REMOVAL_REASONS
// in backend/src/constants/index.js; labels match REMOVAL_REASON_LABELS in mandatoryRemovalService.js.
export const REMOVAL_STATUS = Object.freeze({ PENDING: 'pending', APPROVED: 'approved', REJECTED: 'rejected', WITHDRAWN: 'withdrawn' });

export const REMOVAL_STATUS_LABELS = Object.freeze({
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
});

export const REMOVAL_STATUS_COLORS = Object.freeze({ pending: 'amber', approved: 'green', rejected: 'red', withdrawn: 'gray' });

export const REMOVAL_REASONS = Object.freeze({
  FIRST_MAKEUP: 'first_makeup_eligible',
  SECOND_MAKEUP: 'second_makeup_eligible',
  OVER_157: 'deferral_over_157_hours',
  RESTRICTED_PAIR: 'deferral_restricted_pair',
  OTHER: 'other',
});

// Req 64 valid cases, in the order an Advisor meets them. `hint` says what the server will check.
export const REMOVAL_REASON_OPTIONS = Object.freeze([
  { value: REMOVAL_REASONS.FIRST_MAKEUP, label: 'Wrongly mandatory: eligible for the first makeup', hint: 'Every student gets a first makeup. The latest attempt must be the regular exam.' },
  { value: REMOVAL_REASONS.SECOND_MAKEUP, label: 'Wrongly mandatory: eligible for the second makeup', hint: 'The latest attempt must be a failed first makeup, with one or two failed courses that season.' },
  { value: REMOVAL_REASONS.OVER_157, label: 'Deferral: more than 157 completed hours', hint: 'The student must have completed more than 157 credit hours.' },
  { value: REMOVAL_REASONS.RESTRICTED_PAIR, label: 'Deferral: restricted CS / Math / Physics pair in the same term', hint: 'Choose the course it would be taken with this term. Both must be CS, Math or Physics courses.' },
  { value: REMOVAL_REASONS.OTHER, label: 'Other', hint: 'Explain the case in detail for the Coordinator.' },
]);

export const REMOVAL_TEXT_MAX = 2000;

export const ATTEMPT_TYPE_LABELS = Object.freeze({
  regular: 'regular exam',
  first_makeup: 'first makeup',
  second_makeup: 'second makeup',
  exit_exam: 'exit exam',
});

export const ATTEMPT_RESULT_LABELS = Object.freeze({ failed: 'Failed', unattended: 'Unattended', passed: 'Passed', in_progress: 'In progress' });

export const REMOVAL_FILTERS = Object.freeze(['status', 'advisor', 'from', 'to']);
