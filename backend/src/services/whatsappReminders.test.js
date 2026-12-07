import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { request } from 'node:http';
import { test } from 'node:test';
import express from 'express';
import { AcademicTerm, Notification, Schedule, Student, User, WhatsAppConnection, WhatsAppReminder } from '../models/index.js';
import WhatsAppInboundMessage from '../models/WhatsAppInboundMessage.js';
import webhook from '../routes/whatsappWebhook.js';
import { enqueueWhatsAppMessage, processNextWhatsAppMessage } from './whatsappInbox.js';
import { deliverWhatsAppNotificationAlerts, deliverWhatsAppReminders } from './whatsappReminders.js';
import { sendWhatsAppText } from './whatsappDelivery.js';

function cursorQuery(records) {
  return {
    select() { return this; },
    sort() { return this; },
    lean() { return this; },
    async *cursor() { yield* records; },
  };
}

function mockInbox(t) {
  const records = new Map();
  function matches(record, filter) {
    return record && Object.entries(filter).every(([field, expected]) => {
      const value = record[field];
      if (expected?.$in) return expected.$in.includes(value);
      if (expected?.$gt) return value > expected.$gt;
      if (expected?.$lte) return value <= expected.$lte;
      if (expected?.$lt !== undefined) return value < expected.$lt;
      return value === expected;
    });
  }
  function update(record, update) {
    Object.assign(record, update.$set);
    for (const key of Object.keys(update.$unset ?? {})) delete record[key];
    for (const [key, amount] of Object.entries(update.$inc ?? {})) record[key] += amount;
  }
  t.mock.method(WhatsAppInboundMessage, 'updateOne', async (filter, changes) => {
    const record = records.get(filter._id);
    if (changes.$setOnInsert && !record) records.set(filter._id, { _id: filter._id, ...structuredClone(changes.$setOnInsert) });
    if (!matches(record, filter)) return { matchedCount: 0 };
    update(record, changes);
    return { matchedCount: 1 };
  });
  t.mock.method(WhatsAppInboundMessage, 'findOneAndUpdate', (filter, changes) => ({
    lean: async () => {
      const record = [...records.values()].sort((a, b) => a.readyAt - b.readyAt).find((candidate) => matches(candidate, filter));
      if (!record) return null;
      update(record, changes);
      return structuredClone(record);
    },
  }));
  return records;
}

test('the worker sends opted-in class and decision reminders once and only in the open window', async (t) => {
  let now = new Date('2026-12-06T08:00:00Z');
  const optedAt = new Date('2026-12-06T07:00:00Z');
  const connection = { _id: 'student', senderId: 'phone:123', linkedAt: optedAt, lastInboundAt: optedAt,
    notificationAlertsChangedAt: optedAt, decisionRemindersSince: optedAt, reminderRecipient: '123', reminderRecipientType: 'to' };
  const account = { _id: 'student', role: 'student', studentType: 'normal', whatsappSettings: { reminders: { nextClass: true } } };
  const upcoming = { summary: 'CSEN 101 Lecture', room: 'H1', timeZone: 'Africa/Cairo', meetingId: 'meeting', start: new Date('2026-12-06T08:30:00Z') };
  let notice = { _id: 'approved', title: 'Slot change approved' };
  let current = connection;
  t.mock.method(WhatsAppConnection, 'find', () => cursorQuery([connection]));
  t.mock.method(WhatsAppConnection, 'findOne', () => ({ lean: async () => current }));
  t.mock.method(User, 'findOne', () => ({ select: () => ({ lean: async () => account }) }));
  const access = t.mock.method(User, 'exists', async scope => scope['whatsappSettings.reminders.nextClass'] !== true
    || account.whatsappSettings.reminders.nextClass);
  t.mock.method(Student, 'findById', () => ({ select: () => ({ lean: async () => ({ workflow: { term: 'term' } }) }) }));
  t.mock.method(AcademicTerm, 'findById', () => ({ lean: async () => ({ _id: 'term' }) }));
  t.mock.method(Schedule, 'findOne', scope => {
    assert.deepEqual(scope, { student: 'student', term: 'term', state: 'processed', kind: 'standard' });
    return { sort() { return this; }, populate() { return this; }, then(resolve) { resolve({}); } };
  });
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
  assert.ok(access.mock.calls.some(({ arguments: [scope] }) => scope['whatsappSettings.reminders.nextClass'] === true));

  account.whatsappSettings.reminders.nextClass = false;
  upcoming.meetingId = 'disabled';
  await run();
  assert.equal(send.mock.callCount(), 2);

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

test('notification alerts send new inbox items only once and respect the chat window and opt-out', async (t) => {
  let now = new Date('2026-12-06T08:00:00Z');
  const optedAt = new Date(now - 20_000);
  const connection = { _id: 'advisor', senderId: 'phone:123', linkedAt: optedAt, lastInboundAt: optedAt,
    reminderRecipient: '123', reminderRecipientType: 'to' };
  let current = connection;
  const records = [
    { _id: 'old', title: 'Earlier notice', createdAt: new Date(now - 30_000) },
    { _id: 'decided', title: 'Slot change decided', type: 'slot_change_decided', createdAt: new Date(now - 5_000) },
    { _id: 'arrival', title: 'Schedule updated', message: 'Room H2', createdAt: now, readAt: now },
  ];
  const keys = new Set(['advisor:decisions:decided']);
  t.mock.method(WhatsAppConnection, 'find', () => cursorQuery([connection]));
  const lookup = t.mock.method(WhatsAppConnection, 'findOne', () => ({ lean: async () => current }));
  const user = t.mock.method(User, 'exists', async () => true);
  const notifications = t.mock.method(Notification, 'find', (filter) => cursorQuery(records.filter(
    ({ createdAt }) => createdAt >= filter.createdAt.$gte && createdAt <= filter.createdAt.$lte,
  )));
  t.mock.method(WhatsAppReminder, 'create', async ({ _id }) => {
    if (keys.has(_id)) throw Object.assign(new Error('Already reserved'), { code: 11000 });
    keys.add(_id);
  });
  t.mock.method(WhatsAppReminder, 'deleteOne', async ({ _id }) => { keys.delete(_id); });
  const send = t.mock.fn(async () => 200);
  const run = () => deliverWhatsAppNotificationAlerts({ clock: () => now, send });

  await Promise.all([run(), run()]);
  assert.deepEqual(send.mock.calls.map(({ arguments: args }) => args), [[{ to: '123' }, 'Schedule updated\nRoom H2']]);
  assert.deepEqual(user.mock.calls[0].arguments[0], { _id: 'advisor', accountStatus: 'active' });
  assert.deepEqual(notifications.mock.calls[0].arguments[0], { recipient: 'advisor', createdAt: { $gte: optedAt, $lte: now } });
  assert.equal(lookup.mock.calls[0].arguments[0].linkedAt, optedAt);

  current = { ...connection, notificationAlertsChangedAt: now };
  records.push({ _id: 'stopped', title: 'New notification', createdAt: now });
  await run();
  assert.equal(send.mock.callCount(), 1);
  assert.ok(!keys.has('advisor:notifications:stopped'));

  current = connection;
  now = new Date(+optedAt + 24 * 60 * 60_000);
  records.push({ _id: 'closed', title: 'New notification outside window', createdAt: now });
  await run();
  assert.equal(send.mock.callCount(), 1);
});

test('an approved template forwards a new notification after the text window closes', async (t) => {
  const now = new Date('2026-12-06T08:00:00Z');
  const link = { _id: 'student', senderId: 'phone:123', linkedAt: new Date('2026-12-01T08:00:00Z') };
  t.mock.method(WhatsAppConnection, 'find', filter => {
    assert.equal(filter.lastInboundAt, undefined);
    return cursorQuery([link]);
  });
  t.mock.method(WhatsAppConnection, 'findOne', () => ({ lean: async () => link }));
  t.mock.method(User, 'exists', async () => true);
  t.mock.method(Notification, 'find', () => cursorQuery([{ _id: 'notice', title: 'Updated timetable', message: 'Lab moved to H2.' }]));
  t.mock.method(WhatsAppReminder, 'create', async () => {});
  const post = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 200 }));
  const template = { name: 'compass_update', language: { code: 'en_US' } };

  await deliverWhatsAppNotificationAlerts({ clock: () => now, template, send: sendWhatsAppText });
  const payload = JSON.parse(post.mock.calls[0].arguments[1].body);
  assert.equal(payload.to, '123');
  assert.equal(payload.type, 'template');
  assert.deepEqual(payload.template, { ...template, components: [
    { type: 'body', parameters: [{ type: 'text', text: 'Updated timetable Lab moved to H2.' }] },
  ] });
});

test('a signed WhatsApp webhook processes reminder opt-in and opt-out through the delivery route', async (t) => {
  const inbox = mockInbox(t);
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
  let role = 'student';
  t.mock.method(User, 'findById', () => ({ select: async () => ({ _id: connection._id, role, isActive: true }) }));
  const update = t.mock.method(WhatsAppConnection, 'updateOne', async () => ({ matchedCount: 1 }));
  const settings = t.mock.method(User, 'updateOne', async () => ({ matchedCount: 1 }));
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
      messages: [{ id: text, from: '123', type: 'text', timestamp: String(time), text: { body: text } }],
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
  assert.equal(inbox.size, 0);
  assert.equal(await post('Remind me before class', { time: timestamp - 1 }), 200);
  assert.equal(await post('Remind me before class', { time: timestamp - 1 }), 200);
  assert.equal(graph.mock.callCount(), 0);
  assert.equal(inbox.size, 1);
  await processNextWhatsAppMessage();
  assert.equal(await post('Stop reminders'), 200);
  await processNextWhatsAppMessage();
  assert.equal(await post('Stop reminders'), 200);
  assert.equal(await processNextWhatsAppMessage(), false);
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
  assert.deepEqual(settings.mock.calls.map(({ arguments: [, change] }) => change.$set), [
    { 'whatsappSettings.reminders.nextClass': true },
    { 'whatsappSettings.reminders.nextClass': false, 'whatsappSettings.reminders.closingDeadlines': false },
  ]);
  role = 'advisor';
  assert.equal(await post('Turn on notification alerts'), 200);
  await processNextWhatsAppMessage();
  assert.match(JSON.parse(graph.mock.calls.at(-1).arguments[1].body).text.body, /Notification alerts are on/);
  assert.ok(update.mock.calls.some(({ arguments: [, write] }) => write?.[0]?.$set.notificationAlertsSince));
  assert.equal(await post('Stop notification alerts'), 200);
  await processNextWhatsAppMessage();
  assert.match(JSON.parse(graph.mock.calls.at(-1).arguments[1].body).text.body, /Notification alerts are off/);
  assert.deepEqual(update.mock.calls.at(-1).arguments[1].$unset, { notificationAlertsSince: 1 });
});

test('one inbox claim wins while generating and sending, while a distinct ID still gets a reply', async (t) => {
  const inbox = mockInbox(t);
  const now = new Date('2026-12-06T08:00:00Z');
  const message = { id: 'one', from: '123', text: { body: 'Hello' } };
  let started;
  let finishReply;
  const generating = new Promise((resolve) => { started = resolve; });
  const waitForReply = new Promise((resolve) => { finishReply = resolve; });
  const reply = t.mock.fn(async () => {
    started();
    await waitForReply;
    return 'Reminder settings saved.';
  });
  let entered;
  let release;
  const enteredSend = new Promise((resolve) => { entered = resolve; });
  const waitForSend = new Promise((resolve) => { release = resolve; });
  const send = t.mock.fn(async () => { entered(); await waitForSend; return 200; });
  const dependencies = { clock: () => now, reply, send, recordWindow: async () => {} };
  await enqueueWhatsAppMessage(message, now);
  const pending = processNextWhatsAppMessage(dependencies);
  await generating;
  await enqueueWhatsAppMessage(message, now);
  assert.equal(await processNextWhatsAppMessage(dependencies), false);
  finishReply();
  await enteredSend;
  await enqueueWhatsAppMessage(message, now);
  assert.equal(await processNextWhatsAppMessage(dependencies), false);
  release();
  await pending;
  await enqueueWhatsAppMessage(message, now);
  assert.equal(await processNextWhatsAppMessage(dependencies), false);
  assert.equal(inbox.get('one').state, 'sent');
  assert.equal(inbox.get('one').message, undefined);
  assert.equal(reply.mock.callCount(), 1);
  assert.equal(send.mock.callCount(), 1);
  await enqueueWhatsAppMessage({ ...message, id: 'two' }, now);
  await processNextWhatsAppMessage(dependencies);
  assert.equal(send.mock.callCount(), 2);
});

test('duplicate messages from an unlinked sender get one linking notice', async (t) => {
  const inbox = mockInbox(t);
  const now = new Date('2026-12-06T08:00:00Z');
  const message = { id: 'chat-disabled', from: '123', text: { body: 'Hello' } };
  t.mock.method(WhatsAppConnection, 'findOne', () => ({ lean: async () => null }));
  const recordWindow = t.mock.fn(async () => {});
  const send = t.mock.fn(async () => 200);
  const dependencies = { clock: () => now, send, recordWindow };

  await enqueueWhatsAppMessage(message, now);
  assert.equal(await processNextWhatsAppMessage(dependencies), true);
  await enqueueWhatsAppMessage(message, now);
  assert.equal(await processNextWhatsAppMessage(dependencies), false);
  assert.equal(recordWindow.mock.callCount(), 1);
  assert.equal(send.mock.callCount(), 1);
  assert.match(send.mock.calls[0].arguments[1], /Link an active Compass account/);
  assert.equal(inbox.get(message.id).state, 'sent');
  assert.equal(inbox.get(message.id).message, undefined);
});

test('an expired processing claim can restart but its old worker cannot send', async (t) => {
  const inbox = mockInbox(t);
  let now = new Date('2026-12-06T08:00:00Z');
  let started;
  let unblock;
  const firstStarted = new Promise((resolve) => { started = resolve; });
  const lateReply = new Promise((resolve) => { unblock = resolve; });
  const send = t.mock.fn(async () => 200);
  const dependencies = { clock: () => now, send, recordWindow: async () => {} };
  await enqueueWhatsAppMessage({ id: 'crashed', from: '123', text: { body: 'Hello' } }, now);
  const original = processNextWhatsAppMessage({ ...dependencies, reply: async () => {
    started();
    await lateReply;
    return 'Late greeting';
  } });
  await firstStarted;
  now = new Date(+now + 121_000);
  await processNextWhatsAppMessage({ ...dependencies, reply: async () => 'Recovered greeting' });
  unblock();
  await original;
  assert.deepEqual(send.mock.calls.map(({ arguments: args }) => args), [[{ to: '123' }, 'Recovered greeting']]);
  assert.equal(inbox.get('crashed').state, 'sent');
});

test('inbox retries pre-send failures and explicit rejections but never retries an ambiguous send', async (t) => {
  const inbox = mockInbox(t);
  let now = new Date('2026-12-06T08:00:00Z');
  let attempts = 0;
  let transmissions = 0;
  const dependencies = {
    clock: () => now, recordWindow: async () => {},
    reply: async () => { if (++attempts === 1) throw new Error('Transient database error'); return 'Hello'; },
    send: async () => { if (++transmissions === 1) return 429; throw new Error('Connection interrupted'); },
  };
  await enqueueWhatsAppMessage({ id: 'retry', from: '123', text: { body: 'Hello' } }, now);
  await processNextWhatsAppMessage(dependencies);
  assert.equal(inbox.get('retry').state, 'queued');
  assert.equal(transmissions, 0);
  now = new Date(+now + 5000);
  await processNextWhatsAppMessage(dependencies);
  assert.equal(inbox.get('retry').state, 'queued');
  now = new Date(+now + 10_000);
  await processNextWhatsAppMessage(dependencies);
  assert.equal(inbox.get('retry').state, 'uncertain');
  assert.equal(inbox.get('retry').message, undefined);
  now = new Date(+now + 60_000);
  assert.equal(await processNextWhatsAppMessage(dependencies), false);
  assert.equal(transmissions, 2);
});
