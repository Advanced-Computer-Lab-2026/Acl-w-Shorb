// Req 116 — calendar sync: token encryption, OAuth state, event building, sync/disconnect safety, routes.
// Runs without a database or Google: pure functions, plus model statics and fetch stubbed per test.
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
const { AcademicTerm, CalendarConnection, Schedule, Student } = await import('../models/index.js');
const {
  accessToken, buildEvents, disconnectGoogle, getGoogleAuthUrl, inBatches, makeState, readState, syncSchedule,
} = await import('./calendarService.js');

/** Replaces obj[key] for one test and restores it afterwards. */
function stub(t, obj, key, value) {
  const original = obj[key];
  obj[key] = value;
  t.after(() => { obj[key] = original; });
}
const json = (status, body = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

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
test('116: OAuth state is signed, bound to the user and the browser nonce, and expires', () => {
  const now = Date.now();
  const state = makeState('user-1', 'nonce-1', now);
  assert.equal(readState(state, 'nonce-1', now), 'user-1');

  const [body, sig] = state.split('.');
  const forged = Buffer.from(JSON.stringify({ uid: 'someone-else', nonce: 'nonce-1', exp: now + 60000 })).toString('base64url');
  assert.throws(() => readState(`${forged}.${sig}`, 'nonce-1', now), /Invalid OAuth state/);
  assert.throws(() => readState(`${body}.x${sig.slice(1)}`, 'nonce-1', now), /Invalid OAuth state/);
  assert.throws(() => readState('', 'nonce-1', now), /Invalid OAuth state/);
  assert.throws(() => readState(state, 'nonce-1', now + 11 * 60 * 1000), /expired/);
});

test('116: a consent link forwarded to another browser cannot be completed (login CSRF)', () => {
  const state = makeState('student-a', 'nonce-of-a');
  assert.throws(() => readState(state, undefined), /this browser/, 'no nonce cookie');
  assert.throws(() => readState(state, 'nonce-of-b'), /this browser/, 'someone else\'s cookie');
});

test('116: the consent URL asks Google for calendar events access only, never a password', () => {
  const url = new URL(getGoogleAuthUrl('user-1', 'n1'));
  assert.equal(url.origin + url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('access_type'), 'offline');
  assert.match(url.searchParams.get('scope'), /calendar\.events/);
  assert.equal(readState(url.searchParams.get('state'), 'n1'), 'user-1');
  assert.ok(![...url.searchParams.keys()].some((k) => /password/i.test(k)));
});

test('116: connecting is refused up front (503) when the token key is missing', () => {
  const key = process.env.CALENDAR_TOKEN_KEY;
  try {
    delete process.env.CALENDAR_TOKEN_KEY;
    assert.throws(() => getGoogleAuthUrl('user-1', 'n1'), (e) => e.status === 503);
    process.env.CALENDAR_TOKEN_KEY = 'short';
    assert.throws(() => getGoogleAuthUrl('user-1', 'n1'), (e) => e.status === 503);
  } finally {
    process.env.CALENDAR_TOKEN_KEY = key;
  }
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
  // 23:59:59 Cairo time (UTC+2 in December) on the last teaching day.
  for (const e of events) assert.deepEqual(e.body.recurrence, ['RRULE:FREQ=WEEKLY;UNTIL=20261231T215959Z']);
});

test('116: UNTIL covers the whole last teaching day in a timezone behind UTC', () => {
  const nyTerm = {
    timezone: 'America/New_York',
    teachingStart: new Date('2026-09-19T12:00:00Z'),
    teachingEnd: new Date('2026-12-31T12:00:00Z'),
  };
  const [e] = buildEvents({ items: [{ ...schedule.items[0], sections: { lecture: schedule.items[0].sections.lecture } }] }, nyTerm);
  // 23:59:59 in New York (UTC-5 in winter) is 04:59:59Z the next day, so a 21:00 class on the 31st is kept.
  assert.deepEqual(e.body.recurrence, ['RRULE:FREQ=WEEKLY;UNTIL=20270101T045959Z']);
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

/* ---------- Google calls: batching and token refresh ---------- */
test('116: Google calls run a few at a time and every item is attempted even after a failure', async () => {
  let running = 0;
  let peak = 0;
  const { done, failed } = await inBatches([1, 2, 3, 4, 5, 6, 7], async (n) => {
    running += 1;
    peak = Math.max(peak, running);
    await new Promise((r) => { setTimeout(r, 5); });
    running -= 1;
    if (n === 2) throw new Error('boom');
    return n * 10;
  }, 3);
  assert.equal(peak, 3);
  assert.deepEqual(done.map((d) => d.value), [10, 30, 40, 50, 60, 70]);
  assert.deepEqual(failed.map((f) => f.item), [2]);
});

const expiredConn = () => ({
  _id: 'conn-1',
  encryptedAccessToken: encrypt('old-access'),
  encryptedRefreshToken: encrypt('refresh'),
  accessTokenExpiresAt: new Date(Date.now() - 1000),
  events: [],
});

test('116: a Google outage during refresh does not mark the connection revoked', async (t) => {
  const updates = [];
  stub(t, CalendarConnection, 'updateOne', async (...args) => { updates.push(args); return { matchedCount: 1 }; });
  stub(t, globalThis, 'fetch', async () => json(503, { error: 'backend_error' }));
  await assert.rejects(accessToken(expiredConn()), (e) => e.status === 502 && !e.revoked);
  assert.equal(updates.length, 0, 'status is left as connected');

  globalThis.fetch = async () => { throw new TypeError('fetch failed'); };
  await assert.rejects(accessToken(expiredConn()), (e) => e.status === 502);
  assert.equal(updates.length, 0);
});

test('116: only invalid_grant marks the connection revoked', async (t) => {
  const updates = [];
  stub(t, CalendarConnection, 'updateOne', async (...args) => { updates.push(args); return { matchedCount: 1 }; });
  stub(t, globalThis, 'fetch', async () => json(400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }));
  await assert.rejects(accessToken(expiredConn()), (e) => e.status === 409 && e.revoked);
  assert.equal(updates.length, 1);
  assert.equal(updates[0][1].$set.status, 'revoked');
});

test('116: a token the server cannot decrypt is a server error, not a revoked grant', async (t) => {
  const updates = [];
  stub(t, CalendarConnection, 'updateOne', async (...args) => { updates.push(args); return { matchedCount: 1 }; });
  const conn = { ...expiredConn(), encryptedRefreshToken: 'not.a.token' };
  await assert.rejects(accessToken(conn), (e) => e.status === 500 && /CALENDAR_TOKEN_KEY/.test(e.message));
  assert.equal(updates.length, 0);
});

/* ---------- sync / disconnect safety ---------- */
const query = (value) => ({ select: async () => value });

test('116: a second sync while one is running is refused instead of creating duplicates', async (t) => {
  stub(t, CalendarConnection, 'findOneAndUpdate', () => query(null)); // lock already held
  stub(t, CalendarConnection, 'exists', async () => ({ _id: 'conn-1' }));
  await assert.rejects(syncSchedule('user-1'), (e) => e.status === 409 && /already running/.test(e.message));
  await assert.rejects(disconnectGoogle('user-1'), (e) => e.status === 409 && /already running/.test(e.message));
});

test('116: syncing a revoked connection keeps its stored reason and touches neither Google nor its events', async (t) => {
  const revokedConn = {
    _id: 'conn-1', status: 'revoked', lastError: 'Access to your calendar was revoked. Connect it again.',
    events: [{ providerEventId: 'e1' }],
  };
  const updates = [];
  stub(t, CalendarConnection, 'findOneAndUpdate', () => query(revokedConn));
  stub(t, CalendarConnection, 'updateOne', async (...args) => { updates.push(args); return { matchedCount: 1 }; });
  stub(t, globalThis, 'fetch', async () => assert.fail('Google must not be called'));

  await assert.rejects(syncSchedule('user-1'), (e) => e.status === 409 && /revoked/.test(e.message));
  assert.equal(updates.length, 1, 'only the lock is released');
  assert.deepEqual(updates[0][1].$set, { syncLock: null, syncLockedAt: null });
});

test('116: a sync that Google stops part-way keeps the added events tracked and says how far it got', async (t) => {
  const freshConn = {
    _id: 'conn-1', status: 'connected',
    encryptedAccessToken: encrypt('access'),
    encryptedRefreshToken: encrypt('refresh'),
    accessTokenExpiresAt: new Date(Date.now() + 60_000),
    events: [{ providerEventId: 'old-1' }],
  };
  stub(t, CalendarConnection, 'findOneAndUpdate', () => query(freshConn));
  const updates = [];
  stub(t, CalendarConnection, 'updateOne', async (...args) => { updates.push(args); return { matchedCount: 1 }; });
  stub(t, Student, 'findById', () => ({ select: () => ({ lean: async () => ({ workflow: { term: 'term-1' } }) }) }));
  stub(t, AcademicTerm, 'findById', () => ({ lean: async () => ({ _id: 'term-1', ...term }) }));
  const chain = { sort: () => chain, populate: () => chain, then: (resolve) => resolve({ ...schedule, revision: 1 }) };
  stub(t, Schedule, 'findOne', () => chain);
  let created = 0;
  const calls = [];
  stub(t, globalThis, 'fetch', async (url, opts) => {
    calls.push(`${opts.method} ${url}`);
    if (opts.method === 'DELETE') return new Response(null, { status: 204 });
    created += 1;
    return created === 1 ? json(200, { id: 'new-1' }) : json(500, { error: { message: 'Backend Error' } });
  });

  await assert.rejects(syncSchedule('user-1'), (e) => e.status === 502 && /1 of 2 events were added/.test(e.message) && /Sync again/.test(e.message));
  assert.ok(calls.some((c) => c === `DELETE ${'https://www.googleapis.com/calendar/v3/calendars/primary/events/old-1'}`), 'old events removed first');
  const saved = updates.at(-1)[1].$set;
  assert.deepEqual(saved.events.map((e) => e.providerEventId), ['new-1'], 'the event that was added stays tracked');
  assert.match(saved.lastError, /1 of 2/);
  assert.equal(saved.lastSyncedAt, undefined, 'a partial sync is not recorded as a complete one');
});

test('116: disconnect tries every event, keeps the connection and reports an error if any removal failed', async (t) => {
  const freshConn = {
    _id: 'conn-1',
    encryptedAccessToken: encrypt('access'),
    encryptedRefreshToken: encrypt('refresh'),
    accessTokenExpiresAt: new Date(Date.now() + 60_000),
    events: ['e1', 'e2', 'e3'].map((id) => ({ providerEventId: id })),
  };
  const updates = [];
  let deleted = false;
  stub(t, CalendarConnection, 'findOneAndUpdate', () => query(freshConn));
  stub(t, CalendarConnection, 'updateOne', async (...args) => { updates.push(args); return { matchedCount: 1 }; });
  stub(t, CalendarConnection, 'deleteOne', async () => { deleted = true; });
  const calls = [];
  stub(t, globalThis, 'fetch', async (url, opts) => {
    calls.push(`${opts.method} ${url}`);
    return url.endsWith('/e2') ? json(500, { error: { message: 'Backend Error' } }) : new Response(null, { status: 204 });
  });

  await assert.rejects(disconnectGoogle('user-1'), (e) => e.status === 502 && /1 of 3/.test(e.message));
  assert.equal(calls.filter((c) => c.startsWith('DELETE')).length, 3, 'the failure did not stop the other deletions');
  assert.ok(!calls.some((c) => c.includes('/revoke')), 'the grant is not revoked while events remain');
  assert.equal(deleted, false, 'the connection is kept so a retry can finish the job');
  assert.deepEqual(updates.at(-1)[1].$set.events, [{ providerEventId: 'e2' }], 'only the leftover event stays tracked');
});

test('116: disconnect removes every event, revokes the grant, then deletes the connection', async (t) => {
  const freshConn = {
    _id: 'conn-1',
    encryptedAccessToken: encrypt('access'),
    encryptedRefreshToken: encrypt('refresh'),
    accessTokenExpiresAt: new Date(Date.now() + 60_000),
    events: ['e1', 'e2'].map((id) => ({ providerEventId: id })),
  };
  let deleted = false;
  stub(t, CalendarConnection, 'findOneAndUpdate', () => query(freshConn));
  stub(t, CalendarConnection, 'deleteOne', async () => { deleted = true; });
  const calls = [];
  stub(t, globalThis, 'fetch', async (url, opts) => { calls.push(`${opts.method} ${url}`); return new Response(null, { status: 200 }); });

  assert.deepEqual(await disconnectGoogle('user-1'), { removed: 2, leftBehind: 0 });
  assert.ok(calls.some((c) => c.includes('/revoke')));
  assert.equal(deleted, true);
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
  assert.equal(denied.headers.get('location'), 'http://localhost:5173/student/schedule?calendar=denied');

  const forged = await fetch(`${base}/google/callback?code=abc&state=forged.state`, { redirect: 'manual' });
  assert.equal(forged.status, 302);
  assert.equal(forged.headers.get('location'), 'http://localhost:5173/student/schedule?calendar=failed');

  // A valid state without the starting browser's nonce cookie is refused before any call to Google.
  const state = makeState('507f1f77bcf86cd799439011', 'nonce-a');
  const noCookie = await fetch(`${base}/google/callback?code=abc&state=${encodeURIComponent(state)}`, { redirect: 'manual' });
  assert.equal(noCookie.headers.get('location'), 'http://localhost:5173/student/schedule?calendar=failed');
});
