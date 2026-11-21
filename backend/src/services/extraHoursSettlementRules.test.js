// R90-R94, R97 pure settlement rules. Run from backend/: node --test src/services/extraHoursSettlementRules.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../constants/index.js';
import {
  deferralProblem, hasSettlementDocument, installmentFor, isUnresolvedSettlement, paymentInputProblem,
  paymentProblem, sectionCandidates, settlementDocument, settlementNotification, settlementOptionFor, termEndedProblem, unresolvedSettlementFilter,
} from './extraHoursSettlementRules.js';

const S = E.SETTLEMENT_STATUS;
const approved = (settlement, extra = {}) => ({ decision: { status: E.DECISION_STATUS.APPROVED }, settlement, ...extra });

test('R90/R93: awaiting, failed and gateway-cancelled requests are unresolved', () => {
  for (const status of [S.AWAITING_PAYMENT_CHOICE, S.FAILED, S.CANCELLED]) {
    assert.equal(isUnresolvedSettlement(approved({ status })), true, status);
  }
  for (const status of [S.PAID, S.DEFERRED, S.REFUNDED, S.NOT_APPLICABLE, S.PAYMENT_IN_PROGRESS]) {
    assert.equal(isUnresolvedSettlement(approved({ status })), false, status);
  }
});

test('R102: a revoked or cancelled request is never unresolved, nor is an unapproved one', () => {
  assert.equal(isUnresolvedSettlement(approved({ status: S.CANCELLED }, { revokedAt: new Date() })), false);
  assert.equal(isUnresolvedSettlement(approved({ status: S.FAILED }, { cancellation: { cancelledAt: new Date() } })), false);
  assert.equal(isUnresolvedSettlement({ decision: { status: E.DECISION_STATUS.PENDING }, settlement: { status: S.AWAITING_PAYMENT_CHOICE } }), false);
  assert.equal(isUnresolvedSettlement(null), false);
});

test('the Mongo filter matches the same rule', () => {
  assert.deepEqual(unresolvedSettlementFilter(), {
    'decision.status': E.DECISION_STATUS.APPROVED,
    'settlement.status': { $in: [S.AWAITING_PAYMENT_CHOICE, S.FAILED, S.CANCELLED] },
    revokedAt: null,
    'cancellation.cancelledAt': null,
  });
});

test('R91: payment input — method required, sandbox outcome only for the gateway', () => {
  assert.equal(paymentInputProblem('wallet', 'success'), null);
  assert.equal(paymentInputProblem('gateway', 'failed'), null);
  assert.equal(paymentInputProblem('gateway', 'cancelled'), null);
  assert.match(paymentInputProblem('card', 'success'), /wallet or gateway/);
  assert.match(paymentInputProblem(undefined, 'success'), /wallet or gateway/);
  assert.match(paymentInputProblem('gateway', 'pending'), /Invalid sandbox/);
  assert.match(paymentInputProblem('gateway', { $ne: 1 }), /Invalid sandbox/);
  assert.match(paymentInputProblem('wallet', 'failed'), /only to gateway payments/);
  assert.match(paymentInputProblem('wallet', 'cancelled'), /only to gateway payments/);
});

test('R91/R93: payment requires pay now and an unsettled request; retry after a failure is allowed', () => {
  const payNow = (status) => approved({ status, option: E.SETTLEMENT_OPTIONS.PAY_NOW });
  assert.equal(paymentProblem(payNow(S.AWAITING_PAYMENT_CHOICE)), null);
  assert.equal(paymentProblem(payNow(S.FAILED)), null);
  assert.equal(paymentProblem(payNow(S.CANCELLED)), null);
  assert.match(paymentProblem(payNow(S.PAID)), /not available/);
  assert.match(paymentProblem(payNow(S.DEFERRED)), /not available/);
  assert.match(paymentProblem(approved({ status: S.AWAITING_PAYMENT_CHOICE, option: E.SETTLEMENT_OPTIONS.DEFER })), /Choose pay now/);
  assert.match(paymentProblem(approved({ status: S.AWAITING_PAYMENT_CHOICE, option: null })), /Choose pay now/);
});

test('R92: deferral requires the defer option and an unsettled request; never after payment', () => {
  const defer = (status) => approved({ status, option: E.SETTLEMENT_OPTIONS.DEFER });
  assert.equal(deferralProblem(defer(S.AWAITING_PAYMENT_CHOICE)), null);
  assert.equal(deferralProblem(defer(S.FAILED)), null);
  assert.match(deferralProblem(defer(S.PAID)), /no longer awaiting/);
  assert.match(deferralProblem(defer(S.DEFERRED)), /no longer awaiting/);
  assert.match(deferralProblem(approved({ status: S.AWAITING_PAYMENT_CHOICE, option: E.SETTLEMENT_OPTIONS.PAY_NOW })), /Choose add to next installment/);
});

test('R92: the installment comes from the term, with a label fallback', () => {
  const due = new Date('2027-02-01');
  assert.deepEqual(installmentFor({ installment: { label: 'Spring 2027 installment', dueDate: due } }), { label: 'Spring 2027 installment', dueDate: due });
  assert.deepEqual(installmentFor({}), { label: 'Next university installment', dueDate: null });
  assert.deepEqual(installmentFor(null), { label: 'Next university installment', dueDate: null });
});

const baseRecord = {
  _id: 'r1', reference: 'TXN-2026-ABC', extraHoursRequest: 'q1', amount: 2600, currency: 'EGP',
  studentSnapshot: { fullName: 'Sara Ali', studentId: '52-1234' },
};
const request = {
  term: { name: 'Winter 2026/2027' }, requestedHours: 3,
  courses: [{ courseCode: 'CSEN 501', courseName: 'Databases', creditHours: 3, pricePerHour: 800, subtotal: 2400, _id: 'x', isRepeated: false }],
};

test('R94: a paid receipt has the method, transaction reference and paid date', () => {
  const paidAt = new Date('2026-11-01');
  const doc = settlementDocument({
    ...baseRecord, kind: E.FINANCIAL_RECORD_KINDS.PAYMENT, status: E.FINANCIAL_RECORD_STATUS.SUCCEEDED,
    payment: { method: 'gateway', gatewayTransactionId: 'SANDBOX-1', paidAt }, document: { number: 'RCPT-1', issuedAt: paidAt },
  }, request);
  assert.equal(doc.type, 'payment_receipt');
  assert.equal(doc.title, 'Payment receipt');
  assert.equal(doc.isPaidReceipt, true);
  assert.equal(doc.paymentMethod, 'gateway');
  assert.equal(doc.transactionReference, 'SANDBOX-1');
  assert.equal(doc.paidAt, paidAt);
  assert.equal(doc.documentNumber, 'RCPT-1');
  assert.equal(doc.settlementOption, E.SETTLEMENT_OPTIONS.PAY_NOW);
  assert.deepEqual(doc.student, { fullName: 'Sara Ali', studentId: '52-1234' });
  assert.equal(doc.term, 'Winter 2026/2027');
  assert.deepEqual(doc.courses, [{ courseCode: 'CSEN 501', courseName: 'Databases', creditHours: 3, pricePerHour: 800, subtotal: 2400 }]);
  assert.equal('installment' in doc, false);
});

test('R94: a wallet receipt uses its own TXN reference as the transaction reference', () => {
  const doc = settlementDocument({ ...baseRecord, kind: E.FINANCIAL_RECORD_KINDS.PAYMENT, status: 'succeeded', payment: { method: 'wallet' } });
  assert.equal(doc.transactionReference, 'TXN-2026-ABC');
  assert.equal(doc.paymentMethod, 'wallet');
});

test('R94: a deferred confirmation has installment, amount due and date and is never labelled a receipt', () => {
  const confirmedAt = new Date('2026-11-02');
  const dueDate = new Date('2027-02-01');
  const doc = settlementDocument({
    ...baseRecord, reference: 'DEF-2026-X', kind: E.FINANCIAL_RECORD_KINDS.DEFERRED_CHARGE, status: 'outstanding',
    deferral: { installmentLabel: 'Spring 2027 installment', installmentDueDate: dueDate, confirmedAt },
  }, request);
  assert.equal(doc.type, 'deferred_payment_confirmation');
  assert.equal(doc.isPaidReceipt, false);
  assert.doesNotMatch(doc.title, /receipt/i);
  assert.equal(doc.amountDue, 2600);
  assert.deepEqual(doc.installment, { label: 'Spring 2027 installment', dueDate });
  assert.equal(doc.confirmationDate, confirmedAt);
  assert.equal(doc.issuedAt, confirmedAt);
  for (const key of ['paymentMethod', 'transactionReference', 'paidAt']) assert.equal(key in doc, false, key);
});

test('R94: documents exist for paid/refunded payments and confirmed deferrals, not failed attempts', () => {
  for (const status of ['succeeded', 'refunded', 'outstanding', 'settled', 'voided']) assert.equal(hasSettlementDocument({ status }), true, status);
  for (const status of ['failed', 'cancelled', 'initiated']) assert.equal(hasSettlementDocument({ status }), false, status);
});

test('R97: each record keeps its own settlement option', () => {
  assert.equal(settlementOptionFor({ kind: 'payment' }), E.SETTLEMENT_OPTIONS.PAY_NOW);
  assert.equal(settlementOptionFor({ kind: 'deferred_charge' }), E.SETTLEMENT_OPTIONS.DEFER);
  assert.equal(settlementOptionFor({}), null);
});

test('R91/R92: section candidates are the student-eligible groups, lowest group first', () => {
  const student = { major: 'CS', currentSemester: 5 };
  const sections = [
    { _id: 'L2', type: 'lecture', groupNumber: 2 },
    { _id: 'L1', type: 'lecture', groupNumber: 1 },
    { _id: 'T3', type: 'tutorial', groupNumber: 3, major: 'CS', semester: 5 },
    { _id: 'T1', type: 'tutorial', groupNumber: 1, major: 'DMET', semester: 5 },
    { _id: 'T2', type: 'tutorial', groupNumber: 2, major: 'CS', semester: 5 },
  ];
  assert.deepEqual(sectionCandidates(sections, student), { lecture: ['L1', 'L2'], tutorial: ['T2', 'T3'], lab: [] });
});

test('settlement is refused once the request term has ended (same comparison as approval)', () => {
  const term = { name: 'Winter 2025/2026', termEnd: new Date('2026-01-31T00:00:00Z') };
  assert.equal(termEndedProblem(term, new Date('2026-01-30T12:00:00Z')), null);
  assert.equal(termEndedProblem(term, new Date('2026-01-31T00:00:00Z')), null);
  assert.match(termEndedProblem(term, new Date('2026-01-31T00:00:01Z')), /Winter 2025\/2026 has ended/);
  assert.match(termEndedProblem(null), /no longer exists/);
});

test('R117: settlement notifications name the event, amount, reference and next step', () => {
  const base = { requestId: 'r1', amount: 4800, currency: 'EGP', termName: 'Winter 2026/2027', reference: 'TXN-1' };
  const paid = settlementNotification({ ...base, outcome: 'paid' });
  assert.equal(paid.type, E.NOTIFICATION_TYPES.PAYMENT_SUCCEEDED);
  assert.match(paid.message, /EGP 4,800 for your Winter 2026\/2027 extra hours succeeded \(TXN-1\)/);
  assert.match(paid.message, /now active/);
  assert.equal(paid.link, '/student/extra-hours/r1');

  const failed = settlementNotification({ ...base, outcome: 'failed' });
  assert.equal(failed.type, E.NOTIFICATION_TYPES.PAYMENT_FAILED);
  assert.match(failed.title, /declined/);
  assert.match(failed.message, /Nothing was charged/);
  assert.doesNotMatch(failed.message, /now active/);
  assert.match(settlementNotification({ ...base, outcome: 'cancelled' }).title, /cancelled/);

  const deferred = settlementNotification({
    ...base, outcome: 'deferred', reference: 'DEF-1', installment: { label: 'Spring 2027 installment', dueDate: new Date('2027-02-01T00:00:00Z') },
  });
  assert.equal(deferred.type, E.NOTIFICATION_TYPES.DEFERRED_CHARGE_CREATED);
  assert.match(deferred.message, /added to Spring 2027 installment, due 1 Feb 2027 \(DEF-1\)/);
  assert.match(settlementNotification({ ...base, outcome: 'deferred', installment: null }).message, /your next university installment \(/);
});
