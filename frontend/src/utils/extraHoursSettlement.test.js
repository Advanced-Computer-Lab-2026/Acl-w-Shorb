import test from 'node:test';
import assert from 'node:assert/strict';
import {
  afterAction, isUnsettled, paymentOutcome, settlementMessage, settlementSteps, walletCovers,
} from './extraHoursSettlement.js';

const open = (status, option = null) => ({ status, option, actionable: true, blockedReason: null });

test('R90/R93: awaiting, failed and cancelled are unsettled', () => {
  for (const status of ['awaiting_payment_choice', 'failed', 'cancelled']) assert.equal(isUnsettled(status), true);
  for (const status of ['paid', 'deferred_to_next_installment', 'refunded', undefined]) assert.equal(isUnsettled(status), false);
});

test('steps follow the saved option and the API actionable flag', () => {
  assert.deepEqual(settlementSteps(open('awaiting_payment_choice')), { canChoose: true, canPay: false, canDefer: false, isRetry: false });
  assert.deepEqual(settlementSteps(open('awaiting_payment_choice', 'pay_now')), { canChoose: true, canPay: true, canDefer: false, isRetry: false });
  assert.deepEqual(settlementSteps(open('failed', 'pay_now')), { canChoose: true, canPay: true, canDefer: false, isRetry: true });
  assert.deepEqual(settlementSteps(open('cancelled', 'defer_to_installment')), { canChoose: true, canPay: false, canDefer: true, isRetry: true });
  assert.deepEqual(settlementSteps(open('paid', 'pay_now')), { canChoose: false, canPay: false, canDefer: false, isRetry: false });
  // Term ended or request cancelled: nothing to do, whatever the status says.
  assert.deepEqual(settlementSteps({ ...open('failed', 'pay_now'), actionable: false }), { canChoose: false, canPay: false, canDefer: false, isRetry: false });
  assert.equal(settlementSteps(undefined).canChoose, false);
});

test('after an action the request stays actionable only while unsettled', () => {
  const current = open('awaiting_payment_choice', 'pay_now');
  assert.equal(afterAction(current, { status: 'failed', option: 'pay_now' }).actionable, true);
  assert.equal(afterAction(current, { status: 'paid', option: 'pay_now' }).actionable, false);
  assert.equal(afterAction(current, { status: 'deferred_to_next_installment' }).option, 'pay_now');
  assert.equal(afterAction({ ...current, actionable: false }, { status: 'failed' }).actionable, false);
});

test('R91: the wallet covers the amount only with a known, sufficient balance', () => {
  assert.equal(walletCovers(2400, 2400), true);
  assert.equal(walletCovers(2399.99, 2400), false);
  assert.equal(walletCovers(undefined, 2400), false);
  assert.equal(walletCovers(null, 2400), false);
});

test('status messages name the status in words, and a blocked request explains why', () => {
  assert.match(settlementMessage(open('awaiting_payment_choice')).title, /choose how to settle/);
  assert.match(settlementMessage(open('awaiting_payment_choice', 'pay_now')).title, /complete your payment/);
  assert.match(settlementMessage(open('awaiting_payment_choice', 'defer_to_installment')).title, /confirm the installment/);
  assert.equal(settlementMessage(open('failed')).tone, 'error');
  assert.match(settlementMessage(open('failed')).text, /Nothing was charged/);
  assert.match(settlementMessage(open('deferred_to_next_installment')).title, /next installment/);
  assert.equal(settlementMessage(open('paid')).title, 'Paid');
  const blocked = settlementMessage({ status: 'failed', actionable: false, blockedReason: 'Winter 2025/2026 has ended, so …' });
  assert.equal(blocked.title, 'This request can no longer be settled');
  assert.match(blocked.text, /Winter 2025\/2026 has ended/);
  assert.equal(settlementMessage({ status: 'not_applicable' }), null);
});

test('payment outcome text matches the result and never claims success on failure', () => {
  assert.equal(paymentOutcome({ status: 'paid', reference: 'TXN-1' }).tone, 'success');
  assert.match(paymentOutcome({ status: 'failed', reference: 'TXN-2' }).text, /did not go through \(TXN-2\).*declined.*Nothing was charged/);
  assert.match(paymentOutcome({ status: 'failed', reference: 'TXN-4', failureReason: 'No seat left. Your card was not charged.' }).text, /No seat left\. Your card was not charged\./);
  assert.match(paymentOutcome({ status: 'cancelled', reference: 'TXN-3' }).text, /left the payment page.*TXN-3/);
  assert.doesNotMatch(paymentOutcome({ status: 'failed', reference: 'TXN-2' }).text, /successful|active/);
});

test('formatting never invents values', async () => {
  const { formatMoney, formatDate, recordDate } = await import('./extraHoursSettlement.js');
  assert.equal(formatMoney(undefined), 'Not recorded');
  assert.match(formatMoney(4800), /4,800/);
  assert.equal(formatDate(null), 'Not recorded');
  assert.equal(formatDate('nope'), 'Not recorded');
  assert.equal(formatDate('2027-02-01T00:00:00Z'), '1 Feb 2027');
  assert.equal(recordDate({ createdAt: 'c', confirmedAt: 'b' }), 'b');
  assert.equal(recordDate({ createdAt: 'c', paidAt: 'a', confirmedAt: 'b' }), 'a');
  assert.equal(recordDate({}), null);
});

test('an old failed or cancelled checkout cannot advertise a receipt after a successful retry', () => {
  for (const recordStatus of ['failed', 'cancelled']) {
    assert.equal(paymentOutcome({ status: 'paid', recordStatus, reference: 'TXN-OLD' }), null);
  }
  assert.equal(paymentOutcome({ status: 'paid', recordStatus: 'succeeded', reference: 'TXN-NEW' }).tone, 'success');
});
