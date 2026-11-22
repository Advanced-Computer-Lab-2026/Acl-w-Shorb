import test from 'node:test';
import assert from 'node:assert/strict';
import { createNotificationArrivalTracker, isNotificationSoundEnabled, setNotificationSoundEnabled,
  subscribeNotificationSound, prepareNotificationAudio, playNotificationSound } from './notificationSound.js';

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
  return { stored, window: globalThis.window };
}

test('sound is opt-in, account-specific, persistent and can be disabled', (t) => {
  const { stored } = browser(t);
  assert.equal(isNotificationSoundEnabled('alice'), false);
  setNotificationSoundEnabled('alice', true);
  assert.equal(isNotificationSoundEnabled('alice'), true);
  assert.equal(isNotificationSoundEnabled('bob'), false);
  assert.equal(stored.get('usms:notification-sound:alice'), 'true');
  setNotificationSoundEnabled('alice', false);
  assert.equal(isNotificationSoundEnabled('alice'), false);
  assert.equal(isNotificationSoundEnabled(undefined), false);
});

test('preference changes notify the page and synchronize with storage events from another tab', (t) => {
  const { window } = browser(t);
  let changes = 0;
  const unsubscribe = subscribeNotificationSound(() => { changes += 1; });
  setNotificationSoundEnabled('listener', true);
  window.dispatchEvent(new Event('storage'));
  assert.equal(changes, 2);
  unsubscribe();
  setNotificationSoundEnabled('listener', false);
  assert.equal(changes, 2);
});

test('restricted storage preserves a usable session-only mute control', (t) => {
  const { window } = browser(t);
  window.localStorage.getItem = () => { throw new Error('Storage blocked'); };
  window.localStorage.setItem = () => { throw new Error('Storage blocked'); };
  setNotificationSoundEnabled('private-browser', true);
  assert.equal(isNotificationSoundEnabled('private-browser'), true);
  setNotificationSoundEnabled('private-browser', false);
  assert.equal(isNotificationSoundEnabled('private-browser'), false);
});

const notification = (id, overrides = {}) => ({ id, createdAt: '2026-11-20T12:00:00Z', isRead: false, ...overrides });

test('initial backlog is silent, while new arrivals ring once even if unread totals stay equal', () => {
  const arrived = createNotificationArrivalTracker();
  assert.equal(arrived(notification('001')), false);
  assert.equal(arrived(notification('001')), false);
  assert.equal(arrived(notification('002')), true);
  assert.equal(arrived(notification('002')), false);
  assert.equal(arrived(notification('001')), false, 'reading the latest item exposes an older item without a sound');
  assert.equal(arrived(null), false, 'marking all read is silent');
  assert.equal(arrived(notification('003')), true);
  assert.equal(arrived(notification('004', { isRead: true })), false);
});

test('first arrival after an empty inbox is detected; timestamps take precedence over IDs', () => {
  const arrived = createNotificationArrivalTracker();
  assert.equal(arrived(null), false);
  assert.equal(arrived(notification('010')), true);
  assert.equal(arrived(notification('999', { createdAt: '2026-11-19T12:00:00Z' })), false);
  assert.equal(arrived(notification('001', { createdAt: '2026-11-21T12:00:00Z' })), true);
  assert.equal(arrived(notification('002', { createdAt: 'invalid' })), false);
});

test('unsupported audio fails quietly and never affects the inbox', async (t) => {
  browser(t);
  setNotificationSoundEnabled('unsupported', true);
  assert.equal(await prepareNotificationAudio(), false);
  assert.equal(playNotificationSound('unsupported'), false);
});

test('gesture preparation enables a short chime; muting prevents further audio', async (t) => {
  const { window } = browser(t);
  const notes = [];
  let resumes = 0;
  window.AudioContext = class {
    state = 'suspended';
    currentTime = 10;
    destination = {};
    async resume() { resumes += 1; this.state = 'running'; }
    createOscillator() {
      const note = { frequency: {}, connect() {}, disconnect() { this.disconnected = true; },
        start(at) { this.startAt = at; }, stop(at) { this.stopAt = at; } };
      notes.push(note); return note;
    }
    createGain() {
      return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, disconnect() {} };
    }
  };
  setNotificationSoundEnabled('audio', true);
  assert.equal(playNotificationSound('audio'), false, 'polling does not attempt blocked autoplay');
  assert.equal(await prepareNotificationAudio(), true);
  assert.equal(resumes, 1);
  assert.equal(playNotificationSound('audio', 'arrival-1'), true);
  assert.equal(notes.length, 2);
  assert.equal(playNotificationSound('audio', 'arrival-1'), false, 'another tab cannot replay the same stored arrival');
  assert.ok(notes.every((note) => note.stopAt - note.startAt < 0.3));
  notes.forEach((note) => note.onended());
  assert.ok(notes.every((note) => note.disconnected));
  setNotificationSoundEnabled('audio', false);
  assert.equal(playNotificationSound('audio'), false);
  assert.equal(notes.length, 2);
});
