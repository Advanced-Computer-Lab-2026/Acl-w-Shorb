import test from 'node:test';
import assert from 'node:assert/strict';
import { areNotificationPopupsEnabled, setNotificationPopupsEnabled, subscribeNotificationPopups,
  collectNotificationArrivals, notificationPosition } from './notificationPopups.js';

const note = (id, isRead = false) => ({ id, isRead, createdAt: '2026-11-21T12:00:00Z' });
function browser(t) {
  const previous = globalThis.window;
  const stored = new Map();
  const events = new EventTarget();
  globalThis.window = {
    localStorage: { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) },
    addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events),
    dispatchEvent: events.dispatchEvent.bind(events),
  };
  t.after(() => { if (previous === undefined) delete globalThis.window; else globalThis.window = previous; });
}

test('popup preference defaults on, stays per account, notifies listeners and supports restricted storage', (t) => {
  browser(t);
  assert.equal(areNotificationPopupsEnabled('student'), true);
  assert.equal(areNotificationPopupsEnabled(null), false);
  let events = 0;
  const unsubscribe = subscribeNotificationPopups(() => events++);
  setNotificationPopupsEnabled('student', false);
  assert.equal(areNotificationPopupsEnabled('student'), false);
  assert.equal(areNotificationPopupsEnabled('advisor'), true);
  window.dispatchEvent(new Event('storage'));
  assert.equal(events, 2);
  unsubscribe();
  window.localStorage.getItem = () => { throw new Error('Blocked'); };
  window.localStorage.setItem = () => { throw new Error('Blocked'); };
  setNotificationPopupsEnabled('student', true);
  assert.equal(areNotificationPopupsEnabled('student'), true);
  setNotificationPopupsEnabled('student', false);
  assert.equal(areNotificationPopupsEnabled('student'), false);
  assert.equal(events, 2);
});

test('initial history is silent; every new unread arrival is collected oldest first across pages', async () => {
  const list = async ({ cursor }) => cursor ? { notifications: [note('03'), note('02')], unreadCount: 4 }
    : { notifications: [note('06'), note('05', true), note('04')], unreadCount: 4, nextCursor: 'older' };
  const initial = await collectNotificationArrivals(list, null, false);
  assert.deepEqual(initial.arrivals, []);
  assert.deepEqual(initial.boundary, notificationPosition(note('06')));
  const next = await collectNotificationArrivals(list, notificationPosition(note('02')), true);
  assert.deepEqual(next.arrivals.map((n) => n.id), ['03', '04', '06']);
  assert.equal(next.unreadCount, 4);
  const repeated = await collectNotificationArrivals(list, next.boundary, true);
  assert.deepEqual(repeated.arrivals, []);
});

test('arrival detection survives an empty inbox and ignores marking older notifications unread', async () => {
  const empty = await collectNotificationArrivals(async () => ({ notifications: [], unreadCount: 0 }), null, false);
  const first = await collectNotificationArrivals(async () => ({ notifications: [note('02')], unreadCount: 1 }), empty.boundary, true);
  assert.deepEqual(first.arrivals.map((n) => n.id), ['02']);
  const old = await collectNotificationArrivals(async () => ({ notifications: [note('02', true), note('01')], unreadCount: 1 }), first.boundary, true);
  assert.deepEqual(old.arrivals, []);
  assert.deepEqual(old.boundary, first.boundary);
});

test('a partial pagination failure cannot silently consume the unseen batch', async () => {
  const boundary = notificationPosition(note('01'));
  await assert.rejects(collectNotificationArrivals(async ({ cursor }) => {
    if (cursor) throw new Error('Offline');
    return { notifications: [note('03')], nextCursor: 'older' };
  }, boundary, true), /Offline/);
  assert.deepEqual(boundary, notificationPosition(note('01')));
});

