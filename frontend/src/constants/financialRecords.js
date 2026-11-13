// R98-R101, R127: labels and formatting shared by the financial records list, detail page and CSV export.
import { SETTLEMENT_OPTIONS, SETTLEMENT_STATUSES } from './extraHours';

export const FINANCIAL_RECORD_STATUS = {
  initiated: { label: 'Initiated', color: 'indigo' },
  succeeded: { label: 'Paid', color: 'green' },
  failed: { label: 'Failed', color: 'red' },
  cancelled: { label: 'Cancelled', color: 'gray' },
  refunded: { label: 'Refunded', color: 'gray' },
  outstanding: { label: 'Outstanding', color: 'amber' },
  settled: { label: 'Settled', color: 'green' },
  voided: { label: 'Voided', color: 'gray' },
};

const REVERSAL_KINDS = {
  refund_to_wallet: 'Refunded to wallet',
  cancel_deferred_charge: 'Deferred charge cancelled',
};

const PAYMENT_METHODS = { wallet: 'Wallet', gateway: 'Payment gateway' };

export const recordStatus = (status) => FINANCIAL_RECORD_STATUS[status] || { label: status || 'Unavailable', color: 'gray' };

/** History entries may hold record statuses or request settlement statuses; both get readable labels. */
const stepLabel = (value) => FINANCIAL_RECORD_STATUS[value]?.label || SETTLEMENT_STATUSES[value] || value;
export const historyLabel = (entry) => (entry.from ? `${stepLabel(entry.from)} → ${stepLabel(entry.to)}` : stepLabel(entry.to));

export const reversalLabel = (kind) => REVERSAL_KINDS[kind] || kind;
export const paymentMethodLabel = (method) => PAYMENT_METHODS[method] || '';
export const settlementLabel = (option) => SETTLEMENT_OPTIONS[option] || '';

const parse = (value) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};
const cairo = (options) => new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'Africa/Cairo' });
const dayFormat = cairo({ day: '2-digit', month: 'short', year: 'numeric' });
const dateTimeFormat = cairo({ day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const numericDayFormat = cairo({ day: '2-digit', month: '2-digit', year: 'numeric' });

export const formatDay = (value) => { const d = parse(value); return d ? dayFormat.format(d) : 'Unavailable'; };
export const formatDateTime = (value) => { const d = parse(value); return d ? dateTimeFormat.format(d) : 'Unavailable'; };
export const formatNumericDay = (value) => { const d = parse(value); return d ? numericDayFormat.format(d) : ''; };

export function formatAmount(amount, currency = 'EGP') {
  if (amount == null || !Number.isFinite(Number(amount))) return 'Unavailable';
  return new Intl.NumberFormat('en-EG', { style: 'currency', currency: currency || 'EGP' }).format(amount);
}

/** R100: the date a record is filtered and shown by: paid, else confirmed, else created. */
export const relevantDate = (record) => record.paidAt || record.confirmedAt || record.createdAt || null;
export const relevantDateKind = (record) => (record.paidAt ? 'Paid' : record.confirmedAt ? 'Confirmed' : 'Created');
