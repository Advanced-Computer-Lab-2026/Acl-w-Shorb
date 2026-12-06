import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { request } from 'node:http';
import { test } from 'node:test';
import express from 'express';
import { AcademicTerm, Notification, Schedule, Student, User, WhatsAppConnection, WhatsAppReminder } from '../models/index.js';
import webhook from '../routes/whatsappWebhook.js';
import { deliverWhatsAppReminders } from './whatsappReminders.js';

function cursorQuery(records) {
  return {
    select() { return this; },
    lean() { return this; },
    async *cursor() { yield* records; },
  };
}

test('the worker sends opted-in class and decision reminders once and only in the open window', async (t) => {
  let now = new Date('2026-12-06T08:00:00Z');
  const optedAt = new Date('2026-12-06T07:00:00Z');
  const connection = { _id: 'student', senderId: 'phone:123', linkedAt: optedAt, lastInboundAt: optedAt,
    classRemindersSince: optedAt, decisionRemindersSince: optedAt, reminderRecipient: '123', reminderRecipientType: 'to' };
  const upcoming = { summary: 'CSEN 101 Lecture', room: 'H1', timeZone: 'Africa/Cairo', meetingId: 'meeting', start: new Date('2026-12-06T08:30:00Z') };
  let notice = { _id: 'approved', title: 'Slot change approved' };
  let current = connection;
  t.mock.method(WhatsAppConnection, 'find', () => cursorQuery([connection]));
  t.mock.method(WhatsAppConnection, 'findOne', () => ({ lean: async () => current }));
  t.mock.method(User, 'exists', async () => true);
  t.mock.method(Student, 'findById', () => ({ select: () => ({ lean: async () => ({ workflow: { term: 'term' } }) }) }));
  t.mock.method(AcademicTerm, 'findById', () => ({ lean: async () => ({ _id: 'term' }) }));
  t.mock.method(Schedule, 'findOne', () => ({ sort() { return this; }, populate() { return this; }, then(resolve) { resolve({}); } }));
  const notifications = t.mock.method(Notification, 'find', () => cursorQuery([notice]));
  const keys = new Set();
  t.mock.method(WhatsAppReminder, 'create', async ({ _id }) => {
    if (keys.has(_id)) throw Object.assign(new Error('Already reserved'), { code: 11000 });
    keys.add(_id);
  });
  const release = t.mock.method(WhatsAppReminder, 'deleteOne', async ({ _id }) => { keys.delete(_id); });
  const send = t.mock.fn(async () => 200);
  const run = () => deliverWhatsAppReminders((schedule, term, day) => day === 0 ? [upcoming] : [], { clock: () => now, send });

  await Promise.all([run(), run()]);
  assert.equal(send.mock.callCount(), 2);
  const messages = send.mock.calls.map(({ arguments: [recipient, body] }) => { assert.deepEqual(recipient, { to: '123' }); return body; });
  assert.ok(messages.includes('Heads up: CSEN 101 Lecture starts at 10:30 am in H1.'));
  assert.ok(messages.includes('Compass update: Slot change approved.'));
  assert.equal(notifications.mock.calls[0].arguments[0].recipient, 'student');
  assert.equal(notifications.mock.calls[0].arguments[0].createdAt.$gte.getTime(), optedAt.getTime());

  notice = { _id: 'new', title: 'Exit exam approved' };
  current = null;
  await run();
  assert.equal(send.mock.callCount(), 2);
  assert.equal(release.mock.callCount(), 1);

  current = connection;
  now = new Date('2026-12-07T07:00:00Z');
  await run();
  assert.equal(send.mock.callCount(), 2);
});

test('a signed WhatsApp webhook processes reminder opt-in and opt-out through the delivery route', async (t) => {
  const env = { WHATSAPP_APP_SECRET: 'synthetic-app-secret', WHATSAPP_PHONE_NUMBER_ID: 'test-sender', WHATSAPP_ACCESS_TOKEN: 'synthetic-token' };
  const previousEnv = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  Object.assign(process.env, env);
  t.after(() => {
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const connection = { _id: 'student', senderId: 'phone:123', linkedAt: new Date(Date.now() - 60_000) };
  t.mock.method(WhatsAppConnection, 'findOne', () => ({ lean: async () => connection }));
  t.mock.method(User, 'findById', () => ({ select: async () => ({ _id: connection._id, role: 'student', isActive: true }) }));
  const update = t.mock.method(WhatsAppConnection, 'updateOne', async () => ({ matchedCount: 1 }));
  const graph = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 200 }));

  const app = express();
  app.use('/api/whatsapp/webhook', webhook);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const timestamp = Math.floor(Date.now() / 1000);
  const post = (text, { signed = true, time = timestamp } = {}) => {
    const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'messages', value: {
      metadata: { phone_number_id: env.WHATSAPP_PHONE_NUMBER_ID },
      messages: [{ from: '123', type: 'text', timestamp: String(time), text: { body: text } }],
    } }] }] });
    const signature = createHmac('sha256', signed ? env.WHATSAPP_APP_SECRET : 'wrong-key').update(body).digest('hex');
    return new Promise((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port: server.address().port, path: '/api/whatsapp/webhook', method: 'POST', headers: {
        'content-type': 'application/json', 'content-length': Buffer.byteLength(body), 'x-hub-signature-256': `sha256=${signature}`,
      } }, (res) => { res.resume(); res.once('end', () => resolve(res.statusCode)); });
      req.once('error', reject);
      req.end(body);
    });
  };

  assert.equal(await post('Turn on reminders', { signed: false }), 403);
  assert.equal(update.mock.callCount(), 0);
  assert.equal(graph.mock.callCount(), 0);
  assert.equal(await post('Remind me before class', { time: timestamp - 1 }), 200);
  assert.equal(await post('Stop reminders'), 200);
  const payloads = graph.mock.calls.map(({ arguments: [, { body }] }) => JSON.parse(body));
  assert.deepEqual(payloads.map(({ to }) => to), ['123', '123']);
  assert.match(payloads[0].text.body, /class reminders 30 minutes before class/);
  assert.equal(payloads[1].text.body, 'All WhatsApp reminders are off.');
  const [, [onScope, onUpdate], , , [offScope, offUpdate]] = update.mock.calls.map(({ arguments: args }) => args);
  assert.equal(onScope._id, 'student');
  assert.equal(onScope.$or[0].classRemindersChangedAt.$lt.getTime(), (timestamp - 1) * 1000);
  assert.ok(onUpdate[0].$set.classRemindersSince.$ifNull);
  assert.equal(offScope.$or[0].classRemindersChangedAt.$lt.getTime(), timestamp * 1000);
  assert.deepEqual(offUpdate.$unset, { classRemindersSince: 1 });
});
