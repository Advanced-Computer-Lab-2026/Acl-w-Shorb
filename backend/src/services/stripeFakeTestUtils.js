// In-memory stand-in for the five Stripe calls paymentGatewayService makes (tests only).
// Drive it like a student on Stripe's page: pay(sessionId), decline(sessionId), or leave it open.
export default function createStripeFake() {
  const sessions = new Map();
  const intents = new Map();
  let counter = 0;
  const calls = [];
  const failNext = {}; // method -> error to throw once

  const maybeFail = (method) => {
    const error = failNext[method];
    if (error) { delete failNext[method]; throw error; }
  };
  const view = (session) => ({ ...session, payment_intent: session.payment_intent ? { ...intents.get(session.payment_intent) } : null });

  const fake = {
    calls,
    sessions,
    intents,
    failNext,
    async createCheckoutSession(params, idempotencyKey) {
      calls.push(['create', params, idempotencyKey]);
      maybeFail('create');
      const existing = [...sessions.values()].find((s) => s.idempotencyKey === idempotencyKey);
      if (existing) return view(existing);
      counter += 1;
      const id = `cs_test_${counter}`;
      const item = params.line_items[0];
      const session = {
        id,
        idempotencyKey,
        url: `https://checkout.stripe.test/c/${id}`,
        status: 'open',
        payment_intent: null,
        amount_total: item.price_data.unit_amount * item.quantity,
        currency: item.price_data.currency,
        metadata: params.metadata,
        params,
      };
      sessions.set(id, session);
      return view(session);
    },
    async retrieveCheckoutSession(id) {
      calls.push(['retrieve', id]);
      maybeFail('retrieve');
      const session = sessions.get(id);
      if (!session) throw Object.assign(new Error('No such checkout session'), { status: 400 });
      return view(session);
    },
    async expireCheckoutSession(id) {
      calls.push(['expire', id]);
      const session = sessions.get(id);
      if (session.status !== 'open') throw Object.assign(new Error('Only open sessions can be expired'), { status: 400 });
      session.status = 'expired';
      // Like Stripe: closing the page cancels its payment intent and the decline is no longer reported.
      const intent = session.payment_intent && intents.get(session.payment_intent);
      if (intent) { intent.status = 'canceled'; intent.last_payment_error = null; }
      return view(session);
    },
    async capturePaymentIntent(id, idempotencyKey) {
      calls.push(['capture', id, idempotencyKey]);
      maybeFail('capture');
      const intent = intents.get(id);
      if (intent.status === 'succeeded') return intent;
      if (intent.status !== 'requires_capture') throw Object.assign(new Error('This PaymentIntent could not be captured'), { status: 400 });
      intent.status = 'succeeded';
      return intent;
    },
    async cancelPaymentIntent(id) {
      calls.push(['cancel', id]);
      const intent = intents.get(id);
      if (intent.status === 'canceled') throw Object.assign(new Error('Already canceled'), { status: 400 });
      intent.status = 'canceled';
      return intent;
    },
    // ---- what the student does on Stripe's page ----
    pay(sessionId) {
      const session = sessions.get(sessionId);
      const intentId = `pi_test_${sessionId}`;
      intents.set(intentId, { id: intentId, status: 'requires_capture', amount: session.amount_total, last_payment_error: null });
      session.payment_intent = intentId;
      session.status = 'complete';
    },
    decline(sessionId, message = 'Your card was declined.') {
      const session = sessions.get(sessionId);
      const intentId = `pi_test_${sessionId}`;
      intents.set(intentId, { id: intentId, status: 'requires_payment_method', amount: session.amount_total, last_payment_error: { message } });
      session.payment_intent = intentId;
    },
    lastSession() {
      return [...sessions.values()].at(-1);
    },
  };
  return fake;
}
