// Status choices shared by the request lists (slot changes, mandatory removals, extra hours, exit exams), so every
// list offers the same statuses in the same order: All first (the lists open on it, so a decided request stays in
// view with its new status), then Pending, then the rest. "all" is a list-only value (see utils/requestStatus.js).
import { ALL_STATUSES } from '../utils/requestStatus';

export const DECISION_STATUS_OPTIONS = Object.freeze([
  { value: ALL_STATUSES, label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'withdrawn', label: 'Withdrawn' },
]);

// Rejected graduation plans go back to their Advisor as drafts, so the Coordinator only sees these two.
export const PLAN_STATUS_OPTIONS = Object.freeze([
  { value: ALL_STATUSES, label: 'All' },
  { value: 'submitted', label: 'Submitted' },
  { value: 'accepted', label: 'Accepted' },
]);

export const STATUS_TEXT = Object.freeze({
  pending: 'Pending', approved: 'Approved', rejected: 'Rejected', withdrawn: 'Withdrawn', submitted: 'Submitted', accepted: 'Accepted',
});
