// Keep aligned with backend/src/constants/index.js.
export const SLOT_CHANGE_STATUS = Object.freeze({
  PENDING: 'pending', APPROVED: 'approved', REJECTED: 'rejected', WITHDRAWN: 'withdrawn',
});

export const SLOT_CHANGE_STATUS_LABELS = Object.freeze({
  pending: 'Pending', approved: 'Approved', rejected: 'Rejected', withdrawn: 'Withdrawn',
});

export const SLOT_CHANGE_STATUS_COLORS = Object.freeze({
  pending: 'amber', approved: 'green', rejected: 'red', withdrawn: 'gray',
});

export const PREFERENCE_NOTE_LIMIT = 500;

export const DAY_LABELS = Object.freeze({
  SAT: 'Saturday', SUN: 'Sunday', MON: 'Monday', TUE: 'Tuesday',
  WED: 'Wednesday', THU: 'Thursday', FRI: 'Friday',
});
