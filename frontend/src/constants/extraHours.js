export const DECISIONS = { pending: 'Pending review', approved: 'Approved', rejected: 'Rejected', withdrawn: 'Withdrawn' };
export const SETTLEMENT_OPTIONS = { pay_now: 'Pay now', defer_to_installment: 'Next installment' };
export const SETTLEMENT_STATUSES = {
  not_applicable: 'Not applicable', awaiting_payment_choice: 'Awaiting Payment Choice', payment_in_progress: 'Payment in progress',
  paid: 'Paid', deferred_to_next_installment: 'Deferred to Next Installment', failed: 'Failed', cancelled: 'Cancelled', refunded: 'Refunded',
};
export const statusLabel = (value) => ({ ...DECISIONS, ...SETTLEMENT_STATUSES }[value] || value || 'Not recorded');
// Eligibility checks saved without a message (older requests) still read as a sentence, not the rule's code.
// Rule names match backend/src/services/extraHoursRules.js.
export const CHECK_LABELS = {
  probation_blocked: 'Not on probation',
  extra_hours_required: 'Over the standard allowance',
  bachelor_companions: 'Courses allowed with the bachelor project',
  max_34_hours: 'At most 34 total hours',
  plus_3_rule: 'At most three hours above the standard allowance',
};
export const checkLabel = (check) => check.message || CHECK_LABELS[check.rule] || statusLabel(check.rule);
export const optionsFor = (labels) => Object.entries(labels).map(([value, label]) => ({ value, label }));
export const money = (value, currency = 'EGP') => new Intl.NumberFormat('en-GB', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value ?? 0);
export const dateTime = (value) => value ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : 'Not recorded';
