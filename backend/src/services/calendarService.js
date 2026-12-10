// Req 116 — Google Calendar OAuth + sync of the processed schedule as weekly recurring events.
// OAuth only: the platform never asks for or stores a calendar password. Tokens are encrypted at rest.
import crypto from 'crypto';
import * as E from '../constants/index.js';
import { AcademicTerm, CalendarConnection, Schedule, Student } from '../models/index.js';
import httpError from '../utils/httpError.js';
import { decrypt, encrypt, isTokenKeyConfigured } from '../utils/tokenCrypto.js';
import { activeTermFor } from './scheduleService.js';

const SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/calendar.events'];
const GOOGLE = E.CALENDAR_PROVIDERS.GOOGLE;
const EVENTS_API = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const STATE_TTL_MS = 10 * 60 * 1000;
const SYNC_LOCK_MS = 5 * 60 * 1000; // a crashed sync frees its lock after this long
const GOOGLE_CONCURRENCY = 5; // parallel Calendar API calls per sync
const JS_DAY = { SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6 };
const TYPE_LABEL = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
const REVOKED_MESSAGE = 'Access to your calendar was revoked. Connect it again.';

export const OAUTH_COOKIE = 'calendar_oauth';
export const OAUTH_STATE_TTL_MS = STATE_TTL_MS;

/* ---------- OAuth state: signed, short-lived, bound to the user AND to this browser ---------- */
const sign = (body) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(body).digest('base64url');
const sameString = (x, y) => {
  const a = Buffer.from(String(x));
  const b = Buffer.from(String(y));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

/** A random value stored in an httpOnly cookie when the flow starts; the state carries the same value. */
export const makeNonce = () => crypto.randomBytes(16).toString('base64url');

export function makeState(userId, nonce, now = Date.now()) {
  const body = Buffer.from(JSON.stringify({ uid: String(userId), nonce, exp: now + STATE_TTL_MS })).toString('base64url');
  return `${body}.${sign(body)}`;
}

/**
 * Returns the user id in the state. The state must be signed by us, unexpired, and its nonce must
 * match the cookie set in the browser that started the flow. That stops a student forwarding their
 * consent link so someone else's Google account gets attached to their user (login CSRF).
 */
export function readState(state, cookieNonce, now = Date.now()) {
  const [body, sig] = String(state || '').split('.');
  if (!body || !sig || !sameString(sig, sign(body))) throw httpError(400, 'Invalid OAuth state.');
  const { uid, nonce, exp } = JSON.parse(Buffer.from(body, 'base64url').toString());
  if (now > exp) throw httpError(400, 'The connection link expired. Try again.');
  if (!nonce || !cookieNonce || !sameString(nonce, cookieNonce)) {
    throw httpError(400, 'Start the connection from this browser and try again.');
  }
  return uid;
}

/** All four settings are needed; checked before the student is sent to Google's consent screen. */
function requireConfig() {
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET || !process.env.GOOGLE_REDIRECT_URI
    || !isTokenKeyConfigured()) {
    throw httpError(503, 'Google Calendar is not configured on the server.');
  }
}

/** Google's consent URL. The caller must also put `nonce` in the OAUTH_COOKIE. */
export function getGoogleAuthUrl(userId, nonce) {
  requireConfig();
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: process.env.GOOGLE_REDIRECT_URI,
    response_type: 'code',
    scope: SCOPES.join(' '),
    access_type: 'offline', // so Google returns a refresh token
    prompt: 'consent',
    state: makeState(userId, nonce),
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

async function tokenRequest(params) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      ...params,
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = httpError(502, json.error_description || 'Google rejected the request.');
    err.googleError = json.error; // 'invalid_grant' = the refresh token was revoked or expired
    throw err;
  }
  return json;
}

const expiresAt = (seconds) => new Date(Date.now() + (Number(seconds || 3600) - 60) * 1000);

async function fetchAccountEmail(token) {
  const info = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: `Bearer ${token}` },
  }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  if (!info.email) throw httpError(502, 'Could not read your Google account. Try again.');
  return String(info.email).toLowerCase();
}

/** Best effort: removes our events from a Google account we are about to forget, then revokes it. */
async function cleanUpOldAccount(conn) {
  try {
    const token = await accessToken(conn, { persist: false });
    const { failed } = await deleteAll(token, conn.events);
    if (failed.length) console.error(`Calendar: ${failed.length} events left in the previous Google account.`);
    await revokeGrant(token);
  } catch (err) {
    console.error('Calendar: could not clean up the previous Google account:', err.message);
  }
}

/** OAuth callback: exchanges the code and stores ENCRYPTED tokens. Returns the user id. */
export async function handleGoogleCallback(code, state, cookieNonce) {
  requireConfig();
  const userId = readState(state, cookieNonce);
  const tokens = await tokenRequest({
    code, grant_type: 'authorization_code', redirect_uri: process.env.GOOGLE_REDIRECT_URI,
  });
  const email = await fetchAccountEmail(tokens.access_token);

  const existing = await CalendarConnection.findOne({ user: userId, provider: GOOGLE })
    .select('+encryptedAccessToken +encryptedRefreshToken');
  const sameAccount = existing?.providerAccountEmail === email;
  // Switching Google accounts: the old account's events and tokens must not carry over, or the next
  // sync would delete them with the new account's token (404 = "done") and orphan them for good.
  if (existing && !sameAccount) await cleanUpOldAccount(existing);

  const refresh = tokens.refresh_token
    ?? (sameAccount && existing.encryptedRefreshToken ? decrypt(existing.encryptedRefreshToken) : null);
  if (!refresh) throw httpError(400, 'Google did not return a refresh token. Remove the app from your Google account and try again.');

  await CalendarConnection.findOneAndUpdate(
    { user: userId, provider: GOOGLE },
    {
      $set: {
        providerAccountEmail: email,
        calendarId: 'primary',
        scopes: SCOPES,
        encryptedAccessToken: encrypt(tokens.access_token),
        encryptedRefreshToken: encrypt(refresh),
        accessTokenExpiresAt: expiresAt(tokens.expires_in),
        status: 'connected',
        lastError: null,
        ...(sameAccount ? {} : { events: [], lastSyncedAt: null, lastSyncedScheduleRevision: null }),
      },
    },
    { upsert: true, returnDocument: 'after' },
  );
  return userId;
}

export async function getConnectionStatus(userId) {
  const c = await CalendarConnection.findOne({ user: userId, provider: GOOGLE });
  if (!c) return { connected: false, status: null };
  return {
    connected: c.status === 'connected',
    status: c.status,
    provider: GOOGLE,
    accountEmail: c.providerAccountEmail ?? null,
    lastSyncedAt: c.lastSyncedAt ?? null,
    lastError: c.lastError ?? null,
    eventCount: c.events.length,
  };
}

/* ---------- Google API helpers ---------- */

/**
 * A valid access token, refreshed if needed. Only Google's `invalid_grant` means the student revoked
 * access (status -> 'revoked'); a Google outage, a network error or a server key problem leaves the
 * connection as it is so a retry can work.
 */
export async function accessToken(conn, { persist = true } = {}) {
  if (conn.encryptedAccessToken && conn.accessTokenExpiresAt > new Date()) {
    try {
      return decrypt(conn.encryptedAccessToken);
    } catch { /* unreadable: fall through to a refresh */ }
  }
  let refreshToken;
  try {
    refreshToken = decrypt(conn.encryptedRefreshToken);
  } catch {
    throw httpError(500, 'The server cannot read the stored calendar tokens. Ask an administrator to check CALENDAR_TOKEN_KEY.');
  }
  let t;
  try {
    t = await tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken });
  } catch (err) {
    if (err.googleError === 'invalid_grant') {
      if (persist) {
        await CalendarConnection.updateOne({ _id: conn._id }, { $set: { status: 'revoked', lastError: REVOKED_MESSAGE } });
      }
      const revoked = httpError(409, REVOKED_MESSAGE);
      revoked.revoked = true;
      throw revoked;
    }
    throw err.status ? err : httpError(502, 'Could not reach Google. Try again in a moment.');
  }
  conn.encryptedAccessToken = encrypt(t.access_token);
  conn.accessTokenExpiresAt = expiresAt(t.expires_in);
  if (persist) {
    await CalendarConnection.updateOne(
      { _id: conn._id },
      { $set: { encryptedAccessToken: conn.encryptedAccessToken, accessTokenExpiresAt: conn.accessTokenExpiresAt } },
    );
  }
  return t.access_token;
}

async function createEvent(token, body) {
  const res = await fetch(EVENTS_API, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.id) throw httpError(502, json.error?.message || 'Google Calendar request failed.');
  return json;
}

/** Deleting an event the student already removed (404 / 410) counts as done. */
async function deleteEvent(token, eventId) {
  const res = await fetch(`${EVENTS_API}/${encodeURIComponent(eventId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.ok || res.status === 404 || res.status === 410) return;
  const json = await res.json().catch(() => ({}));
  throw httpError(502, json.error?.message || 'Could not remove an old calendar event.');
}

async function revokeGrant(token) {
  const res = await fetch('https://oauth2.googleapis.com/revoke', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token }),
  });
  if (!res.ok) throw httpError(502, 'Google did not confirm the revoke.');
}

/**
 * Runs `fn` over `items` a few at a time (Google Calendar calls are slow one by one).
 * Every item is attempted. Returns { done: [{ item, value }], failed: [{ item, error }] }.
 */
export async function inBatches(items, fn, size = GOOGLE_CONCURRENCY) {
  const done = [];
  const failed = [];
  for (let i = 0; i < items.length; i += size) {
    const chunk = items.slice(i, i + size);
    const results = await Promise.allSettled(chunk.map((item) => fn(item)));
    results.forEach((r, j) => {
      if (r.status === 'fulfilled') done.push({ item: chunk[j], value: r.value });
      else failed.push({ item: chunk[j], error: r.reason });
    });
  }
  return { done, failed };
}

const plain = (e) => (typeof e?.toObject === 'function' ? e.toObject() : e);
const deleteAll = (token, events) => inBatches(events.map(plain), (e) => deleteEvent(token, e.providerEventId));

/* ---------- Build events ---------- */
export const ymdIn = (date, tz) => new Intl.DateTimeFormat('en-CA', {
  timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date(date));
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** How far `tz` is ahead of UTC at instant `date`, in ms. */
function tzOffsetMs(date, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(date).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(date.getTime() / 1000) * 1000;
}

/** The UTC instant of wall-clock `ymd` + `time` in `tz` (the second pass settles a DST change). */
export function zonedToUtc(ymd, time, tz) {
  const naive = Date.parse(`${ymd}T${time}Z`);
  const guess = naive - tzOffsetMs(new Date(naive), tz);
  return new Date(naive - tzOffsetMs(new Date(guess), tz));
}

/** First date (YYYY-MM-DD, university timezone) on or after teachingStart that falls on `day`. */
function firstDate(teachingStart, day, tz) {
  const d = new Date(`${ymdIn(teachingStart, tz)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + ((JS_DAY[day] - d.getUTCDay() + 7) % 7));
  return d.toISOString().slice(0, 10);
}

/**
 * One weekly recurring Google event per section meeting, from teachingStart to teachingEnd in the
 * term's timezone. Each event has course code + name, slot type, time, room and instructor if known.
 * Pure: takes a populated schedule and a term, returns [{ section, meeting, body }].
 */
export function buildEvents(schedule, term) {
  const tz = term.timezone || 'Africa/Cairo';
  const lastDay = ymdIn(term.teachingEnd, tz);
  // RFC 5545 needs UNTIL in UTC when DTSTART has a timezone. Use the end of the last teaching day in
  // the term's own timezone, converted to UTC, so the whole day is included whatever the timezone.
  const until = zonedToUtc(lastDay, '23:59:59', tz).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const out = [];

  for (const item of schedule.items || []) {
    if (item.state === E.SCHEDULE_ITEM_STATES.REVOKED) continue;
    for (const kind of ['lecture', 'tutorial', 'lab']) {
      const section = item.sections?.[kind];
      if (!section?.meetings?.length) continue;
      for (const m of section.meetings) {
        if (!(m.day in JS_DAY)) continue;
        const date = firstDate(term.teachingStart, m.day, tz);
        if (date > lastDay) continue;
        const name = item.course?.name;
        const instructor = section.instructor?.fullName;
        const slot = section.label ? `${TYPE_LABEL[kind]} (${section.label})` : `${TYPE_LABEL[kind]} ${section.groupNumber}`;
        out.push({
          section: section._id,
          meeting: m._id,
          body: {
            summary: `${item.courseCode} ${TYPE_LABEL[kind]}${name ? ` - ${name}` : ''}`,
            location: m.room,
            description: [
              `Course: ${item.courseCode}${name ? ` ${name}` : ''}`,
              `Type: ${slot}`,
              `Time: ${hhmm(m.startMinute)}-${hhmm(m.endMinute)}`,
              m.room ? `Room: ${m.room}` : null,
              instructor ? `Instructor: ${instructor}` : null,
            ].filter(Boolean).join('\n'),
            start: { dateTime: `${date}T${hhmm(m.startMinute)}:00`, timeZone: tz },
            end: { dateTime: `${date}T${hhmm(m.endMinute)}:00`, timeZone: tz },
            recurrence: [`RRULE:FREQ=WEEKLY;UNTIL=${until}`],
            extendedProperties: { private: { usms: '1' } },
          },
        });
      }
    }
  }
  return out;
}

/** The student's processed schedule in their active term (same activeTermFor rule as My Schedule). */
export async function loadProcessedSchedule(userId, { kind } = {}) {
  const student = await Student.findById(userId).select('workflow').lean();
  if (!student) throw httpError(404, 'Student not found.');
  const term = await AcademicTerm.findById(await activeTermFor(student)).lean();
  if (!term) throw httpError(404, 'Academic term not found.');

  // Advising students may have several versions in a term; use the latest processed one.
  const schedule = await Schedule.findOne({
    student: userId, term: term._id, state: E.SCHEDULE_STATES.PROCESSED, ...(kind && { kind }),
  })
    .sort({ processedAt: -1, updatedAt: -1 })
    .populate({ path: 'items.course', select: 'name' })
    .populate({
      path: 'items.sections.lecture items.sections.tutorial items.sections.lab',
      select: 'type groupNumber label meetings instructor',
    });
  if (!schedule) throw httpError(409, 'You need a processed schedule before syncing.');
  return { schedule, term };
}

/* ---------- Per-connection lock: one sync or disconnect at a time ---------- */

/** Atomically claims the student's connection. Returns { conn: null } when there is none; 409 when busy. */
async function claimConnection(userId) {
  const lockId = crypto.randomUUID();
  const now = new Date();
  const conn = await CalendarConnection.findOneAndUpdate(
    {
      user: userId,
      provider: GOOGLE,
      $or: [{ syncLock: null }, { syncLockedAt: { $lt: new Date(now.getTime() - SYNC_LOCK_MS) } }],
    },
    { $set: { syncLock: lockId, syncLockedAt: now } },
    { returnDocument: 'after' },
  ).select('+encryptedAccessToken +encryptedRefreshToken');
  if (conn) return { conn, lockId };
  if (!(await CalendarConnection.exists({ user: userId, provider: GOOGLE }))) return { conn: null, lockId: null };
  throw httpError(409, 'A calendar sync is already running. Wait a moment and try again.');
}

/** Saves `fields` and frees the lock if we still hold it. Returns false when the lock was lost. */
async function releaseConnection(conn, lockId, fields = {}) {
  const res = await CalendarConnection.updateOne(
    { _id: conn._id, syncLock: lockId },
    { $set: { ...fields, syncLock: null, syncLockedAt: null } },
  );
  return res.matchedCount === 1;
}

/**
 * Replaces the events this app created earlier with the current processed schedule, so running it
 * again never duplicates anything. Two syncs for the same student never overlap (claimConnection),
 * and every event left in Google after a failure stays tracked so the next sync removes it.
 */
export async function syncSchedule(userId) {
  const { conn, lockId } = await claimConnection(userId);
  if (!conn) throw httpError(409, 'Connect your Google Calendar first.');

  if (conn.status !== 'connected') {
    // Keep the stored reason (e.g. "access was revoked") so the page can still show it.
    await releaseConnection(conn, lockId);
    throw httpError(409, conn.lastError || 'Connect your Google Calendar first.');
  }

  let tracked = conn.events.map(plain); // events of ours that are still in Google
  let total = null; // set once old events are gone and new ones are being created
  try {
    const { schedule, term } = await loadProcessedSchedule(userId);
    const events = buildEvents(schedule, term);
    const token = await accessToken(conn);

    const removal = await deleteAll(token, tracked);
    tracked = removal.failed.map((f) => f.item);
    if (removal.failed.length) throw removal.failed[0].error;

    total = events.length;
    const creation = await inBatches(events, (e) => createEvent(token, e.body));
    tracked = creation.done.map(({ item, value }) => ({
      section: item.section, meeting: item.meeting, providerEventId: value.id,
    }));
    if (creation.failed.length) throw creation.failed[0].error;

    const lastSyncedAt = new Date();
    await releaseConnection(conn, lockId, {
      events: tracked, lastError: null, lastSyncedAt, lastSyncedScheduleRevision: schedule.revision,
    });
    return { synced: tracked.length, lastSyncedAt };
  } catch (caught) {
    // Google failed part-way through adding events: say how far it got instead of Google's raw text.
    const err = total == null ? caught : httpError(
      caught.status || 502,
      `Sync stopped part-way: ${tracked.length} of ${total} events were added to your Google Calendar (${caught.message}). Sync again to finish.`,
    );
    const fields = { events: tracked };
    if (!err.revoked) fields.lastError = err.message; // the revoked path stored its own status + message
    const held = await releaseConnection(conn, lockId, fields).catch(() => true);
    if (!held && tracked.length) {
      // Our lock expired and another sync took over: append rather than overwrite its list.
      await CalendarConnection.updateOne({ _id: conn._id }, { $push: { events: { $each: tracked } } }).catch(() => {});
    }
    throw err;
  }
}

/**
 * Removes the events we created, revokes the grant at Google and deletes the stored tokens.
 * Returns { removed, leftBehind }. If some events cannot be removed while access still works, nothing
 * is disconnected: the connection keeps tracking just those events and a 502 asks the student to retry.
 */
export async function disconnectGoogle(userId) {
  const { conn, lockId } = await claimConnection(userId);
  if (!conn) return { removed: 0, leftBehind: 0 };

  let token;
  try {
    token = await accessToken(conn);
  } catch (err) {
    if (!err.revoked) {
      await releaseConnection(conn, lockId);
      throw err;
    }
    // Access is already gone, so nothing can be removed: forget the connection and report what's left.
    await CalendarConnection.deleteOne({ _id: conn._id });
    return { removed: 0, leftBehind: conn.events.length };
  }

  const { done, failed } = await deleteAll(token, conn.events);
  if (failed.length) {
    await releaseConnection(conn, lockId, { events: failed.map((f) => f.item) });
    throw httpError(502, `Could not remove ${failed.length} of ${conn.events.length} calendar events. Nothing was disconnected; try again.`);
  }
  try {
    await revokeGrant(token);
  } catch (err) {
    // We still delete every stored token below; the app just stays listed in the Google account.
    console.error('Calendar: revoke failed:', err.message);
  }
  await CalendarConnection.deleteOne({ _id: conn._id });
  return { removed: done.length, leftBehind: 0 };
}
