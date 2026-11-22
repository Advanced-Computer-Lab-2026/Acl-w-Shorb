export const DECISIONS = { pending: 'Pending review', approved: 'Approved', rejected: 'Rejected', withdrawn: 'Withdrawn' };
export const SETTLEMENT_OPTIONS = { pay_now: 'Pay now', defer_to_installment: 'Next installment' };
export const SETTLEMENT_STATUSES = {
  not_applicable: 'Not applicable', awaiting_payment_choice: 'Awaiting Payment Choice', payment_in_progress: 'Payment in progress',
  paid: 'Paid', deferred_to_next_installment: 'Deferred to Next Installment', failed: 'Failed', cancelled: 'Cancelled', refunded: 'Refunded',
};
export const statusLabel = (value) => ({ ...DECISIONS, ...SETTLEMENT_STATUSES }[value] || value || 'Not recorded');
export const optionsFor = (labels) => Object.entries(labels).map(([value, label]) => ({ value, label }));
export const money = (value, currency = 'EGP') => new Intl.NumberFormat('en-GB', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value ?? 0);
export const dateTime = (value) => value ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : 'Not recorded';
