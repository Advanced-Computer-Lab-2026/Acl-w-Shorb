// R91/R93: Stripe Checkout gateway, with a fake client (no network). node --test src/services/paymentGatewayService.test.js
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  capturePayment, createCheckout, expireCheckout, gatewayConfigured, readCheckout, releasePayment, setGatewayClientForTests, toMinorUnits,
} from './paymentGatewayService.js';
import createStripeFake from './stripeFakeTestUtils.js';

const savedKey = process.env.STRIPE_SECRET_KEY;
afterEach(() => {
  setGatewayClientForTests(null);
  if (savedKey === undefined) delete process.env.STRIPE_SECRET_KEY; else process.env.STRIPE_SECRET_KEY = savedKey;
});

const checkoutInput = {
  recordId: 'rec1', requestId: 'req1', studentId: 'stu1', amount: 3200, currency: 'EGP', description: 'Extra credit hours: CSEN 704',
  customerEmail: 'nour@student.guc.edu.eg', successUrl: 'http://app/ok', cancelUrl: 'http://app/cancel',
};

test('R91: only a Stripe TEST key counts as configured (the gateway must be a sandbox)', async () => {
  delete process.env.STRIPE_SECRET_KEY;
  assert.equal(gatewayConfigured(), false);
  process.env.STRIPE_SECRET_KEY = 'sk_live_123';
  assert.equal(gatewayConfigured(), false);
  await assert.rejects(createCheckout(checkoutInput), (error) => error.status === 503 && /not configured/.test(error.message));
  process.env.STRIPE_SECRET_KEY = 'sk_test_123';
  assert.equal(gatewayConfigured(), true);
  process.env.STRIPE_SECRET_KEY = 'rk_test_123';
  assert.equal(gatewayConfigured(), true);
});

test('R91: checkout authorizes only (manual capture), in minor units, with the record as idempotency key', async () => {
  const fake = createStripeFake();
  setGatewayClientForTests(fake);
  const session = await createCheckout(checkoutInput);
  assert.match(session.url, /^https:\/\/checkout\.stripe\.test\//);
  const [, params, key] = fake.calls[0];
  assert.equal(key, 'checkout:rec1');
  assert.equal(params.mode, 'payment');
  assert.equal(params.payment_intent_data.capture_method, 'manual');
  assert.equal(params.line_items[0].price_data.unit_amount, 320000);
  assert.equal(params.line_items[0].price_data.currency, 'egp');
  assert.deepEqual(params.metadata, { recordId: 'rec1', requestId: 'req1', studentId: 'stu1' });
  assert.equal(params.client_reference_id, 'rec1');
  // No card fields are ever sent by the app (R91).
  assert.doesNotMatch(JSON.stringify(params), /card|cvc|cvv/i);
  // Same attempt again: the same session, never a second one.
  assert.equal((await createCheckout(checkoutInput)).id, session.id);
  assert.equal(fake.sessions.size, 1);
});

test('R91/R93: the checkout state is read from Stripe: open, authorized, declined, cancelled', async () => {
  const fake = createStripeFake();
  setGatewayClientForTests(fake);
  const make = async (recordId) => (await createCheckout({ ...checkoutInput, recordId })).id;

  const open = await make('a');
  assert.equal((await readCheckout(open)).state, 'open');

  const paid = await make('b');
  fake.pay(paid);
  const authorized = await readCheckout(paid);
  assert.deepEqual([authorized.state, authorized.captured, authorized.amount, authorized.currency], ['authorized', false, 320000, 'egp']);
  assert.equal(authorized.metadata.recordId, 'b');

  const declined = await make('c');
  fake.decline(declined, 'Your card has insufficient funds.');
  assert.equal((await readCheckout(declined)).state, 'open'); // still on the page, may try another card
  assert.equal((await readCheckout(declined)).declineMessage, 'Your card has insufficient funds.'); // while open
  await expireCheckout(declined);
  // Like Stripe, a closed page no longer reports the decline: the controller keeps the earlier answer.
  assert.equal((await readCheckout(declined)).state, 'cancelled');

  const left = await make('d');
  await expireCheckout(left);
  await expireCheckout(left); // already expired: ignored
  assert.equal((await readCheckout(left)).state, 'cancelled');
});

test('capture is idempotent and a release never charges the card', async () => {
  const fake = createStripeFake();
  setGatewayClientForTests(fake);
  const id = (await createCheckout(checkoutInput)).id;
  fake.pay(id);
  const intent = (await readCheckout(id)).paymentIntentId;
  await capturePayment(intent, 'rec1');
  await capturePayment(intent, 'rec1');
  assert.equal(fake.intents.get(intent).status, 'succeeded');
  assert.equal((await readCheckout(id)).captured, true);

  const other = (await createCheckout({ ...checkoutInput, recordId: 'rec2' })).id;
  fake.pay(other);
  const otherIntent = (await readCheckout(other)).paymentIntentId;
  await releasePayment(otherIntent);
  await releasePayment(otherIntent); // already released: ignored
  assert.equal(fake.intents.get(otherIntent).status, 'canceled');
});

test('amounts are converted to piastres without float drift', () => {
  assert.equal(toMinorUnits(3200), 320000);
  assert.equal(toMinorUnits(1234.56), 123456);
  assert.equal(toMinorUnits(0.1 + 0.2), 30);
});
