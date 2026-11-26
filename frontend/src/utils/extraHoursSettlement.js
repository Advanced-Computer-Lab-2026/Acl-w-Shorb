// What the advising student can do with an approved extra-hours request (R88, R90-R94, R97).
// The backend decides (settlement.actionable); these helpers only turn its answer into UI steps and text.
import {
  EXTRA_HOURS_SETTLEMENT_OPTIONS as OPTIONS,
  EXTRA_HOURS_SETTLEMENT_STATUS as STATUS,
} from '../constants/student.js';

// R90/R93: no option is confirmed yet. A failed / cancelled gateway attempt is still unsettled.
const UNSETTLED = [STATUS.AWAITING_PAYMENT_CHOICE, STATUS.FAILED, STATUS.CANCELLED];

export function isUnsettled(status) {
  return UNSETTLED.includes(status);
}

/** Which settlement sections to show. `actionable` comes from the API (false once the term ended). */
export function settlementSteps(settlement) {
  const open = Boolean(settlement?.actionable) && isUnsettled(settlement?.status);
  return {
    canChoose: open,
    canPay: open && settlement.option === OPTIONS.PAY_NOW,
    canDefer: open && settlement.option === OPTIONS.DEFER,
    isRetry: open && [STATUS.FAILED, STATUS.CANCELLED].includes(settlement.status),
  };
}

/** Keeps the API's `actionable` in step after an action: still settleable only while unsettled. */
export function afterAction(current, next) {
  const status = next?.status ?? current?.status;
  return {
    ...current,
    option: next?.option ?? current?.option ?? null,
    status,
    chosenAt: next?.chosenAt ?? current?.chosenAt ?? null,
    actionable: Boolean(current?.actionable) && isUnsettled(status),
    blockedReason: current?.blockedReason ?? null,
  };
}

/** R91: the wallet can pay only with a sufficient balance (no split payments). Unknown balance → false. */
export function walletCovers(balance, amount) {
  return typeof balance === 'number' && typeof amount === 'number' && balance >= amount;
}

/**
 * Banner text for the request's settlement status. `tone` picks the Alert variant; the title states the
 * status in words so it is never conveyed by colour alone.
 */
export function settlementMessage(settlement) {
  const status = settlement?.status;
  if (isUnsettled(status) && settlement?.actionable === false) {
    return {
      tone: 'warning',
      title: 'This request can no longer be settled',
      text: settlement.blockedReason || 'Contact your advisor if you think this is a mistake.',
    };
  }
  switch (status) {
    case STATUS.AWAITING_PAYMENT_CHOICE:
      if (settlement.option === OPTIONS.PAY_NOW) {
        return { tone: 'warning', title: 'Action needed: complete your payment', text: 'Pay from your wallet or by card below. The approved hours and courses are not active yet.' };
      }
      if (settlement.option === OPTIONS.DEFER) {
        return { tone: 'warning', title: 'Action needed: confirm the installment', text: 'Confirm below to add the amount to your next university installment. The approved hours and courses are not active yet.' };
      }
      return {
        tone: 'warning',
        title: 'Action needed: choose how to settle',
        text: 'Pay now or add the amount to your next university installment. The approved hours and courses are not active yet.',
      };
    case STATUS.FAILED:
      return {
        tone: 'error',
        title: 'Your last payment failed',
        text: 'Nothing was charged and the approved courses are not active yet. Retry the payment, pay from your wallet, or add the amount to your next installment.',
      };
    case STATUS.CANCELLED:
      return {
        tone: 'warning',
        title: 'Your last payment was cancelled',
        text: 'Nothing was charged and the approved courses are not active yet. Retry the payment, pay from your wallet, or add the amount to your next installment.',
      };
    case STATUS.PAID:
      return { tone: 'success', title: 'Paid', text: 'Your payment was received. The approved hours and courses are active.' };
    case STATUS.DEFERRED:
      return {
        tone: 'success',
        title: 'Added to your next installment',
        text: 'The amount is an outstanding charge on your next university installment. The approved hours and courses are active.',
      };
    case STATUS.REFUNDED:
      return { tone: 'notice', title: 'Refunded', text: 'The payment was refunded to your wallet and the extra hours were withdrawn.' };
    default:
      return null;
  }
}

/** Result text after a payment attempt (R91, R93). */
export function paymentOutcome(payment) {
  const attemptStatus = payment?.recordStatus === 'succeeded' ? STATUS.PAID : payment?.recordStatus;
  if (attemptStatus && attemptStatus !== payment.status) return null;
  if (payment?.status === STATUS.PAID) {
    return { tone: 'success', text: `Payment successful (${payment.reference}). Your approved courses are now active.` };
  }
  if (payment?.status === STATUS.CANCELLED) {
    return { tone: 'warning', text: `You left the payment page without paying (${payment.reference}). Nothing was charged. You can try again.` };
  }
  // failureReason comes from the server, e.g. Stripe's decline message or "no seat left; your card was not charged".
  const reason = payment?.failureReason || 'The card payment was declined. Nothing was charged.';
  return { tone: 'error', text: `The payment did not go through (${payment?.reference || 'no reference'}). ${reason} You can try again.` };
}

const moneyFormats = new Map();
/** EGP amounts as the API returns them; a missing amount is "Not recorded", never 0. */
export function formatMoney(value, currency = 'EGP') {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'Not recorded';
  if (!moneyFormats.has(currency)) moneyFormats.set(currency, new Intl.NumberFormat('en-EG', { style: 'currency', currency }));
  return moneyFormats.get(currency).format(value);
}

const dayFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' });
const dayTimeFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo' });
export function formatDate(value, withTime = false) {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not recorded';
  return (withTime ? dayTimeFormat : dayFormat).format(date);
}

/** R97: the date that matters for a record: paid, else confirmed (deferral), else created (failed attempt). */
export function recordDate(record) {
  return record?.paidAt || record?.confirmedAt || record?.createdAt || null;
}
