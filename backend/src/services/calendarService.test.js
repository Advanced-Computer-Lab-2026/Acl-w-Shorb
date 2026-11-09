// Req 116 — calendar sync: token encryption, OAuth state, event building, and route guards.
// Runs without a database or Google: only pure functions and requests that never reach either.
// Run from backend/:  node --test src/services/calendarService.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';

process.env.JWT_SECRET ||= 'test-jwt-secret';
process.env.CALENDAR_TOKEN_KEY = crypto.randomBytes(32).toString('hex');
process.env.GOOGLE_CLIENT_ID = 'test-client';
process.env.GOOGLE_CLIENT_SECRET = 'test-secret';
process.env.GOOGLE_REDIRECT_URI = 'http://localhost:5000/api/calendar/google/callback';
process.env.CLIENT_URL = 'http://localhost:5173';

const { encrypt, decrypt } = await import('../utils/tokenCrypto.js');
const { buildEvents, getGoogleAuthUrl, makeState, readState } = await import('./calendarService.js');

/* ---------- token encryption ---------- */
test('116: tokens round-trip and are never stored in plain text', () => {
  const token = 'ya29.secret-access-token';
  const stored = encrypt(token);
  assert.notEqual(stored, token);
  assert.ok(!stored.includes(token));
  assert.equal(decrypt(stored), token);
  assert.notEqual(encrypt(token), stored, 'a fresh IV is used every time');
});

test('116: a tampered or wrongly keyed token fails to decrypt', () => {
  const stored = encrypt('refresh-token');
  const [iv, tag, data] = stored.split('.');
  const flipped = Buffer.from(data, 'base64');
  flipped[0] ^= 1;
  assert.throws(() => decrypt([iv, tag, flipped.toString('base64')].join('.')));

  const key = process.env.CALENDAR_TOKEN_KEY;
  process.env.CALENDAR_TOKEN_KEY = crypto.randomBytes(32).toString('hex');
  try {
    assert.throws(() => decrypt(stored));
  } finally {
    process.env.CALENDAR_TOKEN_KEY = key;
  }
});

test('116: a missing or malformed key is refused', () => {
  const key = process.env.CALENDAR_TOKEN_KEY;
  try {
    for (const bad of [undefined, 'abc', 'z'.repeat(64)]) {
      if (bad === undefined) delete process.env.CALENDAR_TOKEN_KEY; else process.env.CALENDAR_TOKEN_KEY = bad;
      assert.throws(() => encrypt('x'), /CALENDAR_TOKEN_KEY/);
    }
  } finally {
    process.env.CALENDAR_TOKEN_KEY = key;
  }
});

/* ---------- OAuth state + consent URL ---------- */
test('116: OAuth state is signed, bound to the user and expires', () => {
  const now = Date.now();
  const state = makeState('user-1', now);
  assert.equal(readState(state, now), 'user-1');

  const [body, sig] = state.split('.');
  const forged = Buffer.from(JSON.stringify({ uid: 'someone-else', exp: now + 60000 })).toString('base64url');
  assert.throws(() => readState(`${forged}.${sig}`, now), /Invalid OAuth state/);
  assert.throws(() => readState(`${body}.x${sig.slice(1)}`, now), /Invalid OAuth state/);
  assert.throws(() => readState('', now), /Invalid OAuth state/);
  assert.throws(() => readState(state, now + 11 * 60 * 1000), /expired/);
});

test('116: the consent URL asks Google for calendar events access only, never a password', () => {
  const url = new URL(getGoogleAuthUrl('user-1'));
  assert.equal(url.origin + url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('access_type'), 'offline');
  assert.match(url.searchParams.get('scope'), /calendar\.events/);
  assert.equal(readState(url.searchParams.get('state')), 'user-1');
  assert.ok(![...url.searchParams.keys()].some((k) => /password/i.test(k)));
});

/* ---------- event building ---------- */
const term = {
  timezone: 'Africa/Cairo',
  teachingStart: new Date('2026-09-19T00:00:00+03:00'), // Saturday
  teachingEnd: new Date('2026-12-31T23:59:00+02:00'),
};
const meeting = (day, startMinute, endMinute, room = 'H12') => ({ _id: `${day}-${startMinute}`, day, startMinute, endMinute, room });
const schedule = {
  items: [
    {
      courseCode: 'CSEN 901',
      course: { name: 'Artificial Intelligence' },
      state: 'active',
      sections: {
        lecture: {
          _id: 'lec', type: 'lecture', groupNumber: 1, meetings: [meeting('SUN', 495, 585)],
          instructor: { fullName: 'Dr. Ahmed Fathy' },
        },
        tutorial: {
          _id: 'tut', type: 'tutorial', groupNumber: 3, label: 'T03', meetings: [meeting('TUE', 600, 690, 'C7.201')],
          instructor: null,
        },
        lab: null,
      },
    },
    {
      courseCode: 'CSEN 999',
      course: { name: 'Dropped Course' },
      state: 'revoked',
      sections: { lecture: { _id: 'gone', type: 'lecture', groupNumber: 1, meetings: [meeting('MON', 495, 585)] } },
    },
  ],
};

test('116: one weekly event per meeting, in the university timezone, for the teaching period', () => {
  const events = buildEvents(schedule, term);
  assert.equal(events.length, 2, 'revoked courses are skipped');

  const [lecture, tutorial] = events;
  // Teaching starts on Saturday 19 Sep, so the first Sunday is the 20th and the first Tuesday the 22nd.
  assert.deepEqual(lecture.body.start, { dateTime: '2026-09-20T08:15:00', timeZone: 'Africa/Cairo' });
  assert.deepEqual(lecture.body.end, { dateTime: '2026-09-20T09:45:00', timeZone: 'Africa/Cairo' });
  assert.equal(tutorial.body.start.dateTime, '2026-09-22T10:00:00');
  for (const e of events) assert.deepEqual(e.body.recurrence, ['RRULE:FREQ=WEEKLY;UNTIL=20261231T235959Z']);
});

test('116: each event has course code and name, slot type, time, room and instructor when known', () => {
  const [lecture, tutorial] = buildEvents(schedule, term);
  assert.equal(lecture.body.summary, 'CSEN 901 Lecture - Artificial Intelligence');
  assert.equal(lecture.body.location, 'H12');
  assert.match(lecture.body.description, /Course: CSEN 901 Artificial Intelligence/);
  assert.match(lecture.body.description, /Type: Lecture 1/);
  assert.match(lecture.body.description, /Time: 08:15-09:45/);
  assert.match(lecture.body.description, /Room: H12/);
  assert.match(lecture.body.description, /Instructor: Dr\. Ahmed Fathy/);

  assert.match(tutorial.body.description, /Type: Tutorial \(T03\)/);
  assert.doesNotMatch(tutorial.body.description, /Instructor/, 'no instructor line when none is assigned');
  assert.deepEqual([lecture.section, lecture.meeting], ['lec', 'SUN-495'], 'events are tracked per section meeting');
});

test('116: an empty schedule produces no events', () => {
  assert.deepEqual(buildEvents({ items: [] }, term), []);
});

/* ---------- routes (no database or Google needed) ---------- */
test('116: routes need a signed-in student; a bad Google callback returns to the page', async (t) => {
  const { default: app } = await import('../app.js');
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}/api/calendar`;

  for (const [method, path] of [['GET', '/status'], ['GET', '/google/connect'], ['POST', '/sync'], ['DELETE', '/google']]) {
    const res = await fetch(base + path, { method });
    assert.equal(res.status, 401, `${method} ${path} without login`);
  }

  const denied = await fetch(`${base}/google/callback?error=access_denied`, { redirect: 'manual' });
  assert.equal(denied.status, 302);
  assert.equal(denied.headers.get('location'), 'http://localhost:5173/student/calendar?calendar=denied');

  const forged = await fetch(`${base}/google/callback?code=abc&state=forged.state`, { redirect: 'manual' });
  assert.equal(forged.status, 302);
  assert.equal(forged.headers.get('location'), 'http://localhost:5173/student/calendar?calendar=failed');
});
