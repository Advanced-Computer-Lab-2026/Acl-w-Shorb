/**
 * Pure settlement rules for approved extra-hours requests (R90-R94, R97). No database access.
 *
 * Request settlement.status after approval (R95):
 *   awaiting_payment_choice -> paid | deferred_to_next_installment | failed | cancelled
 *   failed / cancelled (gateway attempt) -> retry (R93), or another choice (R90)
 * A request revoked or cancelled through R102 is never settled again.
 */
import * as E from '../constants/index.js';

// R90/R93: no option is confirmed yet, so the student still has to settle the request.
export const UNRESOLVED_SETTLEMENT_STATUSES = Object.freeze([
  E.SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE,
  E.SETTLEMENT_STATUS.FAILED,
  E.SETTLEMENT_STATUS.CANCELLED,
]);

/** Mongo filter for approved requests the student has not settled yet (R81 blocks processing on these). */
export function unresolvedSettlementFilter() {
  return {
    'decision.status': E.DECISION_STATUS.APPROVED,
    'settlement.status': { $in: [...UNRESOLVED_SETTLEMENT_STATUSES] },
    revokedAt: null,
    'cancellation.cancelledAt': null,
  };
}

export function isUnresolvedSettlement(request) {
  return request?.decision?.status === E.DECISION_STATUS.APPROVED
    && UNRESOLVED_SETTLEMENT_STATUSES.includes(request?.settlement?.status)
    && !request?.revokedAt
    && !request?.cancellation?.cancelledAt;
}

/**
 * Settlement is only possible while the request's term is running (TA answer pending, agreed 2026-11-21):
 * hours for a finished term can no longer be applied, so choosing, paying (even a failed gateway attempt)
 * and deferring are refused. Same comparison as approval (extraHoursService: now > termEnd).
 */
export function termEndedProblem(term, now = new Date()) {
  if (!term?.termEnd) return 'The term of this extra-hours request no longer exists, so it cannot be settled.';
  if (now > new Date(term.termEnd)) {
    return `${term.name || 'The request’s term'} has ended, so this extra-hours request can no longer be settled.`;
  }
  return null;
}

/**
 * R91/R93: input error for a payment body, or null (checked before any database read).
 * A card payment's outcome comes from the gateway (Stripe), never from the client.
 */
export function paymentInputProblem(method, gatewayOutcome) {
  if (!E.values(E.PAYMENT_METHODS).includes(method)) return 'Choose wallet or gateway as the payment method.';
  if (gatewayOutcome !== undefined) return 'The payment outcome comes from the payment gateway, not from the request.';
  return null;
}

/** R91/R93: why this request cannot be paid now, or null. */
export function paymentProblem(request) {
  if (!isUnresolvedSettlement(request)) return 'This extra-hours request is not available for payment.';
  if (request.settlement?.option !== E.SETTLEMENT_OPTIONS.PAY_NOW) return 'Choose pay now before selecting a payment method.';
  return null;
}

/** R92: why the deferral cannot be confirmed, or null. */
export function deferralProblem(request) {
  if (!isUnresolvedSettlement(request)) return 'This extra-hours request is no longer awaiting installment confirmation.';
  if (request.settlement?.option !== E.SETTLEMENT_OPTIONS.DEFER) {
    return 'Choose add to next installment before confirming the deferred charge.';
  }
  return null;
}

/**
 * R92: the installment the deferred charge is linked to. Terms store their "next university
 * installment" (AcademicTerm.installment), which must have a name and due date.
 */
export function installmentFor(term) {
  const label = term?.installment?.label?.trim();
  const dueDate = term?.installment?.dueDate;
  return label && dueDate && Number.isFinite(new Date(dueDate).getTime()) ? { label, dueDate } : null;
}

export function settlementOptionFor(record) {
  if (record?.kind === E.FINANCIAL_RECORD_KINDS.PAYMENT) return E.SETTLEMENT_OPTIONS.PAY_NOW;
  if (record?.kind === E.FINANCIAL_RECORD_KINDS.DEFERRED_CHARGE) return E.SETTLEMENT_OPTIONS.DEFER;
  return null;
}

/**
 * R94: a document exists for every payment that succeeded (even if refunded later) and every
 * confirmed deferral (even if settled or voided later). Failed / cancelled attempts have none.
 */
export const DOCUMENT_RECORD_STATUSES = Object.freeze([
  E.FINANCIAL_RECORD_STATUS.SUCCEEDED,
  E.FINANCIAL_RECORD_STATUS.REFUNDED,
  E.FINANCIAL_RECORD_STATUS.OUTSTANDING,
  E.FINANCIAL_RECORD_STATUS.SETTLED,
  E.FINANCIAL_RECORD_STATUS.VOIDED,
]);

export function hasSettlementDocument(record) {
  return DOCUMENT_RECORD_STATUSES.includes(record?.status);
}

/**
 * R94: a paid receipt (method + transaction reference) or a deferred-payment confirmation
 * (installment, amount due, confirmation date). A confirmation is never labelled a receipt.
 */
export function settlementDocument(record, request = null) {
  const isDeferred = record.kind === E.FINANCIAL_RECORD_KINDS.DEFERRED_CHARGE;
  const courses = (request?.courses || []).map((course) => ({
    courseCode: course.courseCode,
    courseName: course.courseName ?? '',
    creditHours: course.creditHours,
    pricePerHour: course.pricePerHour,
    subtotal: course.subtotal,
  }));
  return {
    type: isDeferred ? 'deferred_payment_confirmation' : 'payment_receipt',
    title: isDeferred ? 'Deferred-payment confirmation' : 'Payment receipt',
    isPaidReceipt: !isDeferred,
    documentNumber: record.document?.number ?? null,
    issuedAt: record.document?.issuedAt ?? (isDeferred ? record.deferral?.confirmedAt : record.payment?.paidAt) ?? null,
    reference: record.reference,
    student: {
      fullName: record.studentSnapshot?.fullName ?? null,
      studentId: record.studentSnapshot?.studentId ?? null,
    },
    requestId: String(record.extraHoursRequest?._id ?? record.extraHoursRequest),
    term: request?.term?.name ?? null,
    courses,
    requestedHours: request?.requestedHours ?? null,
    amount: record.amount,
    currency: record.currency,
    status: record.status,
    settlementOption: settlementOptionFor(record),
    ...(isDeferred ? {
      amountDue: record.amount,
      installment: {
        label: record.deferral?.installmentLabel ?? null,
        dueDate: record.deferral?.installmentDueDate ?? null,
      },
      confirmationDate: record.deferral?.confirmedAt ?? null,
    } : {
      paymentMethod: record.payment?.method ?? null,
      // A wallet payment has no gateway id; its own TXN reference identifies the transaction.
      transactionReference: record.payment?.gatewayTransactionId ?? record.reference,
      paidAt: record.payment?.paidAt ?? null,
    }),
  };
}

/**
 * R60/R91/R92: picks, per component, the first section (lowest group first) the student may join
 * that still has a free seat. `sections` are lean Section docs; returns candidate ids per type in order.
 */
export function sectionCandidates(sections, student) {
  const fits = (section) => (!section.major && !section.semester)
    || (section.major === student.major && section.semester === student.currentSemester);
  const byType = {};
  for (const type of E.values(E.COMPONENT_TYPES)) {
    byType[type] = sections
      .filter((section) => section.type === type && fits(section))
      .sort((a, b) => (a.groupNumber || 0) - (b.groupNumber || 0))
      .map((section) => section._id);
  }
  return byType;
}

const egp = (amount, currency = 'EGP') => `${currency} ${Number(amount).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
const dueDate = (value) => (value
  ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' }).format(new Date(value))
  : null);

/**
 * R117: the advising student's in-app notification for a settlement event (payment succeeded, payment
 * declined / cancelled at the gateway, deferral confirmed). Returns { type, title, message, link }.
 * `outcome`: 'paid' | 'failed' | 'cancelled' | 'deferred'.
 */
export function settlementNotification({ outcome, requestId, amount, currency, termName, reference, installment, reason }) {
  const what = `${egp(amount, currency)} for your ${termName ? `${termName} ` : ''}extra hours`;
  const link = `/student/extra-hours/${requestId}`;
  if (outcome === 'paid') {
    return {
      type: E.NOTIFICATION_TYPES.PAYMENT_SUCCEEDED,
      title: 'Extra-hours payment received',
      message: `Your payment of ${what} succeeded (${reference}). The approved hours and courses are now active, and your receipt is available.`,
      link,
    };
  }
  if (outcome === 'deferred') {
    const due = dueDate(installment?.dueDate);
    return {
      type: E.NOTIFICATION_TYPES.DEFERRED_CHARGE_CREATED,
      title: 'Extra hours added to your next installment',
      message: `${what} was added to ${installment?.label || 'your next university installment'}${due ? `, due ${due}` : ''} (${reference}). The approved hours and courses are now active.`,
      link,
    };
  }
  const nextStep = 'You can retry, pay from your wallet or add the amount to your next installment.';
  if (reason) {
    // e.g. authorized but not applied (no seat left), so the authorization was released.
    return {
      type: E.NOTIFICATION_TYPES.PAYMENT_FAILED,
      title: /declined/i.test(reason) ? 'Extra-hours payment declined' : 'Extra-hours payment not completed',
      message: `Your payment of ${what} did not go through (${reference}). ${reason} ${nextStep}`,
      link,
    };
  }
  return {
    type: E.NOTIFICATION_TYPES.PAYMENT_FAILED,
    title: outcome === E.SETTLEMENT_STATUS.CANCELLED ? 'Extra-hours payment cancelled' : 'Extra-hours payment declined',
    message: `Your payment of ${what} was ${outcome === E.SETTLEMENT_STATUS.CANCELLED ? 'cancelled before it was completed' : 'declined'} (${reference}). Nothing was charged and the courses are not active yet. ${nextStep}`,
    link,
  };
}
