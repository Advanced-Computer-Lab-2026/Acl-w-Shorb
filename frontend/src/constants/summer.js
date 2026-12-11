// Summer course registration (Sprint 3 extra feature): labels for statuses (values match the backend constants).
export const SUMMER_OFFERING_LABELS = { open: 'Open for registration', confirmed: 'Confirmed', cancelled: 'Cancelled' };
export const SUMMER_REGISTRATION_LABELS = {
  paying: 'Payment in progress',
  registered: 'Registered',
  balance_due: 'Confirmed · remaining half due',
  paid: 'Confirmed · paid',
  withdrawn: 'Withdrawn',
  refunded: 'Refunded',
  failed: 'Payment failed',
};
// What a summer course's status reads as: an open course whose registration has closed, or with no seat left, is
// waiting for the decision.
export const offeringStatus = (o) => {
  if (o.status === 'open' && !o.registrationOpen) return { value: 'closed', label: 'Registration closed' };
  if (o.status === 'open' && o.seatsLeft < 1) return { value: 'closed', label: 'Full' };
  return { value: o.status, label: SUMMER_OFFERING_LABELS[o.status] || o.status };
};
export const PAYMENT_METHOD_LABELS = { wallet: 'Wallet', gateway: 'Card' };

export const formatMoney = (amount, currency = 'EGP') => `${currency} ${Number(amount || 0).toLocaleString('en-US', {
  minimumFractionDigits: 2, maximumFractionDigits: 2,
})}`;
export const formatDateTime = (value) => (value
  ? new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
  : '');
// A deadline day: "30 Jun 2027". The backend sends the university's calendar day ('2027-06-30').
export const formatDeadlineDay = (day) => (day
  ? new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  : '');
