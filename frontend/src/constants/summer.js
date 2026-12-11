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
export const PAYMENT_METHOD_LABELS = { wallet: 'Wallet', gateway: 'Card' };

export const formatMoney = (amount, currency = 'EGP') => `${currency} ${Number(amount || 0).toLocaleString('en-US', {
  minimumFractionDigits: 0, maximumFractionDigits: 2,
})}`;
export const formatDateTime = (value) => (value
  ? new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
  : '');
