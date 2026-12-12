import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import app from '../app.js';
import { User } from '../models/User.js';
import WhatsAppConnection from '../models/WhatsAppConnection.js';
import { AUTH_COOKIE, setAuthCookie } from '../utils/tokens.js';

test('WhatsApp settings use the signed-in account and accept only its role’s switches', async (t) => {
  const previous = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'synthetic-whatsapp-settings-test-key';
  t.after(() => {
    if (previous === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previous;
  });
  const accounts = new Map([
    ['advising', { role: 'student', studentType: 'advising' }],
    ['normal', { role: 'student', studentType: 'normal' }],
    ['advisor', { role: 'advisor' }],
    ['coordinator', { role: 'coordinator' }],
    ['administrator', { role: 'administrator' }],
  ].map(([id, account]) => [id, { _id: id, tokenVersion: 0, isActive: true, accountStatus: 'active', ...account }]));
  t.mock.method(User, 'findById', (id) => ({
    select: () => ({ then: (resolve) => resolve(accounts.get(id)), lean: async () => accounts.get(id) }),
  }));
  const writes = t.mock.method(User, 'updateOne', async (scope, update) => {
    const account = accounts.get(scope._id);
    assert.equal(account.role, scope.role);
    assert.equal(scope.accountStatus, 'active');
    account.whatsappSettings = update.$set.whatsappSettings;
    return { matchedCount: 1 };
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}/api/whatsapp/settings`;
  const request = (account, input) => {
    const headers = {};
    if (account) setAuthCookie({ cookie: (_name, value) => { headers.cookie = `${AUTH_COOKIE}=${value}`; } }, accounts.get(account));
    if (input) headers['Content-Type'] = 'application/json';
    return fetch(url, { method: input ? 'PUT' : 'GET', headers, body: input && JSON.stringify(input) });
  };

  assert.equal((await request()).status, 401);
  for (const [account, keys] of [
    ['advising', ['nextClass', 'closingDeadlines']], ['normal', ['nextClass', 'closingDeadlines']],
    ['advisor', ['pendingSlotChanges', 'unfinishedSchedules']], ['coordinator', ['pendingReviews']],
    ['administrator', ['draftOfferings']],
  ]) {
    const response = await request(account);
    assert.equal(response.status, 200);
    const settings = await response.json();
    assert.deepEqual(settings.reminders, Object.fromEntries(keys.map((key) => [key, false])));
    assert.equal(settings.notes, '');
    if (account === 'advising') assert.match(settings.options[1].description, /advising cutoff/);
    if (account === 'normal') assert.match(settings.options[1].description, /schedule swap cutoff/);
  }

  const draft = { reminders: { nextClass: true, closingDeadlines: false }, notes: 'My notes' };
  let linkedAt = null;
  t.mock.method(WhatsAppConnection, 'findById', (id) => {
    assert.equal(id, 'advising');
    return { select: () => ({ lean: async () => linkedAt ? { linkedAt } : null }) };
  });
  assert.equal((await request('advisor', draft)).status, 400);
  assert.equal((await request('advising', { ...draft, userId: 'normal' })).status, 400);
  assert.equal((await request('advising', { ...draft, notes: 'a'.repeat(4001) })).status, 400);
  assert.equal(writes.mock.callCount(), 0);
  assert.equal((await request('advising', draft)).status, 200);
  assert.equal(writes.mock.callCount(), 1);
  assert.equal(writes.mock.calls[0].arguments[0].studentType, 'advising');
  const saved = await (await request('advising')).json();
  assert.deepEqual(saved.reminders, draft.reminders);
  assert.equal(saved.notes, draft.notes);
  assert.equal((await (await request('normal')).json()).notes, '');

  const phone = process.env.WHATSAPP_PHONE_NUMBER;
  delete process.env.WHATSAPP_PHONE_NUMBER;
  t.after(() => { if (phone !== undefined) process.env.WHATSAPP_PHONE_NUMBER = phone; });
  linkedAt = new Date();
  t.mock.method(WhatsAppConnection, 'deleteOne', async (scope) => {
    assert.deepEqual(scope, { _id: 'advising' });
    linkedAt = null;
  });
  const headers = {};
  setAuthCookie({ cookie: (_name, value) => { headers.cookie = `${AUTH_COOKIE}=${value}`; } }, accounts.get('advising'));
  const connectionUrl = url.replace('/settings', '/connection');
  assert.deepEqual(await (await fetch(connectionUrl, { headers })).json(), { available: false, connected: true });
  assert.equal((await fetch(connectionUrl, { headers, method: 'DELETE' })).status, 204);
  assert.deepEqual(await (await fetch(connectionUrl, { headers })).json(), { available: false, connected: false });
  assert.equal((await (await request('advising')).json()).notes, 'My notes');
});
