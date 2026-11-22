/**
 * R91 / R93: the third-party payment gateway, Stripe Checkout in TEST mode (sandbox).
 *
 * The student pays on Stripe's own hosted page, so this app never sees card numbers, CVVs or gateway
 * passwords (R91). We keep only Stripe's opaque ids (checkout session, payment intent).
 *
 * Cards are only AUTHORIZED at checkout (capture_method=manual). The app activates the hours and courses
 * in a transaction and captures the payment only when that worked; otherwise it cancels the authorization,
 * so a student is never charged for hours that could not be applied.
 *
 * Stripe's REST API is called with fetch (no SDK dependency). Tests replace the client with
 * setGatewayClientForTests(fake).
 */
import httpError from '../utils/httpError.js';

const API = 'https://api.stripe.com/v1';
let override = null;

/** Only a Stripe TEST key is accepted: the gateway must be a sandbox (R91). */
function secretKey() {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) return null;
  return /^(sk|rk)_test_/.test(key) ? key : null;
}

export function gatewayConfigured() {
  return Boolean(override || secretKey());
}

function notConfigured() {
  return httpError(503, 'Card payments are not available: the Stripe test gateway is not configured on the server.');
}

// Stripe expects form encoding with bracketed nested keys: line_items[0][price_data][currency]=egp.
function formEncode(value, prefix = '', pairs = []) {
  if (value === undefined || value === null) return pairs;
  if (typeof value === 'object') {
    Object.entries(value).forEach(([key, inner]) => formEncode(inner, prefix ? `${prefix}[${key}]` : key, pairs));
  } else {
    pairs.push(`${encodeURIComponent(prefix)}=${encodeURIComponent(String(value))}`);
  }
  return pairs;
}

async function stripeRequest(method, path, { body, query, idempotencyKey } = {}) {
  const key = secretKey();
  if (!key) throw notConfigured();
  const url = `${API}${path}${query ? `?${formEncode(query).join('&')}` : ''}`;
  let response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      body: body ? formEncode(body).join('&') : undefined,
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw httpError(502, 'The payment gateway could not be reached. Please try again.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = httpError(response.status >= 500 ? 502 : 400, `Payment gateway: ${data.error?.message || 'request failed'}`);
    error.gatewayCode = data.error?.code;
    throw error;
  }
  return data;
}

const stripeClient = {
  createCheckoutSession: (params, idempotencyKey) => stripeRequest('POST', '/checkout/sessions', { body: params, idempotencyKey }),
  retrieveCheckoutSession: (id) => stripeRequest('GET', `/checkout/sessions/${encodeURIComponent(id)}`, { query: { expand: ['payment_intent'] } }),
  expireCheckoutSession: (id) => stripeRequest('POST', `/checkout/sessions/${encodeURIComponent(id)}/expire`),
  capturePaymentIntent: (id, idempotencyKey) => stripeRequest('POST', `/payment_intents/${encodeURIComponent(id)}/capture`, { idempotencyKey }),
  cancelPaymentIntent: (id) => stripeRequest('POST', `/payment_intents/${encodeURIComponent(id)}/cancel`),
};

function client() {
  if (override) return override;
  if (!secretKey()) throw notConfigured();
  return stripeClient;
}

/** Test hook: a fake client with the same five methods (or null to restore Stripe). */
export function setGatewayClientForTests(fake) {
  override = fake;
}

/** Stripe amounts are in the currency's minor unit (piastres for EGP). */
export const toMinorUnits = (amount) => Math.round(Number(amount) * 100);

/**
 * Opens a hosted Checkout page for one payment attempt. The record id is the idempotency key, so a
 * retried call never opens a second session for the same attempt.
 */
export async function createCheckout({ recordId, requestId, studentId, amount, currency, description, customerEmail, successUrl, cancelUrl }) {
  const session = await client().createCheckoutSession({
    mode: 'payment',
    success_url: successUrl,
    cancel_url: cancelUrl,
    customer_email: customerEmail,
    client_reference_id: recordId,
    expires_at: Math.floor(Date.now() / 1000) + 31 * 60, // Stripe's minimum is 30 minutes; 1 minute of slack
    line_items: [{
      quantity: 1,
      price_data: {
        currency: String(currency || 'EGP').toLowerCase(),
        unit_amount: toMinorUnits(amount),
        product_data: { name: description },
      },
    }],
    payment_intent_data: {
      capture_method: 'manual',
      description,
      metadata: { recordId, requestId, studentId },
    },
    metadata: { recordId, requestId, studentId },
  }, `checkout:${recordId}`);
  return { id: session.id, url: session.url };
}

/**
 * The real state of a checkout, read from Stripe (never from the redirect):
 *   'authorized' — card authorized (or already captured), ready to apply and capture
 *   'open'       — the student has not finished on Stripe's page
 *   'declined'   — closed after the card was declined
 *   'cancelled'  — closed or expired without a payment
 */
export async function readCheckout(sessionId) {
  const session = await client().retrieveCheckoutSession(sessionId);
  const intent = typeof session.payment_intent === 'object' ? session.payment_intent : null;
  const authorized = session.status === 'complete' && ['requires_capture', 'succeeded'].includes(intent?.status);
  let state;
  if (authorized) state = 'authorized';
  else if (session.status === 'open') state = 'open';
  else state = intent?.last_payment_error ? 'declined' : 'cancelled';
  return {
    state,
    sessionId: session.id,
    paymentIntentId: intent?.id ?? null,
    captured: intent?.status === 'succeeded',
    amount: session.amount_total,
    currency: session.currency,
    metadata: session.metadata || {},
    declineMessage: intent?.last_payment_error?.message ?? null,
  };
}

/** Closes an open checkout so it can no longer be paid (cancel / retry). */
export async function expireCheckout(sessionId) {
  try {
    await client().expireCheckoutSession(sessionId);
  } catch (error) {
    // Already complete or expired: the caller re-reads the session and settles from its real state.
    if (error.status !== 400) throw error;
  }
}

export async function capturePayment(paymentIntentId, recordId) {
  return client().capturePaymentIntent(paymentIntentId, `capture:${recordId}`);
}

/** Releases an authorization that will not be captured (the card is never charged). */
export async function releasePayment(paymentIntentId) {
  try {
    await client().cancelPaymentIntent(paymentIntentId);
  } catch (error) {
    if (error.status !== 400) throw error;
  }
}
