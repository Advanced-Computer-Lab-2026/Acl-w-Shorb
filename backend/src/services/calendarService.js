// Req 116 — Google Calendar OAuth + sync of the processed schedule as weekly recurring events.
// OAuth only: the platform never asks for or stores a calendar password. Tokens are encrypted at rest.
import crypto from 'crypto';
import * as E from '../constants/index.js';
import { AcademicTerm, CalendarConnection, Schedule, Student } from '../models/index.js';
import httpError from '../utils/httpError.js';
import { decrypt, encrypt } from '../utils/tokenCrypto.js';
import { getCurrentTerm } from './termService.js';

const SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/calendar.events'];
const GOOGLE = E.CALENDAR_PROVIDERS.GOOGLE;
const EVENTS_API = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const STATE_TTL_MS = 10 * 60 * 1000;
const JS_DAY = { SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6 };
const TYPE_LABEL = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };

/* ---------- OAuth state: signed, short-lived, bound to the user ---------- */
const sign = (body) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(body).digest('base64url');

export function makeState(userId, now = Date.now()) {
  const body = Buffer.from(JSON.stringify({ uid: String(userId), exp: now + STATE_TTL_MS })).toString('base64url');
  return `${body}.${sign(body)}`;
}

export function readState(state, now = Date.now()) {
  const [body, sig] = String(state || '').split('.');
  if (!body || !sig) throw httpError(400, 'Invalid OAuth state.');
  const a = Buffer.from(sig);
  const b = Buffer.from(sign(body));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw httpError(400, 'Invalid OAuth state.');
  const { uid, exp } = JSON.parse(Buffer.from(body, 'base64url').toString());
  if (now > exp) throw httpError(400, 'The connection link expired. Try again.');
  return uid;
}

function requireConfig() {
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET || !process.env.GOOGLE_REDIRECT_URI) {
    throw httpError(503, 'Google Calendar is not configured on the server.');
  }
}

export function getGoogleAuthUrl(userId) {
  requireConfig();
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: process.env.GOOGLE_REDIRECT_URI,
    response_type: 'code',
    scope: SCOPES.join(' '),
    access_type: 'offline', // so Google returns a refresh token
    prompt: 'consent',
    state: makeState(userId),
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
  if (!res.ok) throw httpError(502, json.error_description || 'Google rejected the request.');
  return json;
}

const expiresAt = (seconds) => new Date(Date.now() + (Number(seconds || 3600) - 60) * 1000);

/** OAuth callback: exchanges the code and stores ENCRYPTED tokens. Returns the user id. */
export async function handleGoogleCallback(code, state) {
  requireConfig();
  const userId = readState(state);
  const tokens = await tokenRequest({
    code, grant_type: 'authorization_code', redirect_uri: process.env.GOOGLE_REDIRECT_URI,
  });

  const info = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  }).then((r) => r.json()).catch(() => ({}));

  const existing = await CalendarConnection.findOne({ user: userId, provider: GOOGLE }).select('+encryptedRefreshToken');
  const refresh = tokens.refresh_token
    ?? (existing?.encryptedRefreshToken ? decrypt(existing.encryptedRefreshToken) : null);
  if (!refresh) throw httpError(400, 'Google did not return a refresh token. Remove the app from your Google account and try again.');

  await CalendarConnection.findOneAndUpdate(
    { user: userId, provider: GOOGLE },
    {
      $set: {
        providerAccountEmail: info.email,
        calendarId: 'primary',
        scopes: SCOPES,
        encryptedAccessToken: encrypt(tokens.access_token),
        encryptedRefreshToken: encrypt(refresh),
        accessTokenExpiresAt: expiresAt(tokens.expires_in),
        status: 'connected',
        lastError: null,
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
async function accessToken(conn) {
  if (conn.encryptedAccessToken && conn.accessTokenExpiresAt > new Date()) return decrypt(conn.encryptedAccessToken);
  try {
    const t = await tokenRequest({ grant_type: 'refresh_token', refresh_token: decrypt(conn.encryptedRefreshToken) });
    conn.encryptedAccessToken = encrypt(t.access_token);
    conn.accessTokenExpiresAt = expiresAt(t.expires_in);
    await conn.save();
    return t.access_token;
  } catch {
    conn.status = 'revoked';
    conn.lastError = 'Access to your calendar was revoked. Connect it again.';
    await conn.save();
    throw httpError(409, conn.lastError);
  }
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

/* ---------- Build events ---------- */
const ymdIn = (date, tz) => new Intl.DateTimeFormat('en-CA', {
  timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date(date));
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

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
  // RFC 5545 needs UNTIL in UTC when DTSTART has a timezone. 23:59:59Z on the last teaching day is
  // early the next morning in Cairo (UTC+2/+3), before any class, so the last day is included.
  const until = `${lastDay.replaceAll('-', '')}T235959Z`;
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

/** The student's processed schedule in their active term (same rule as the My Schedule page). */
async function loadProcessedSchedule(userId) {
  const student = await Student.findById(userId).select('workflow').lean();
  const termId = student?.workflow?.term ?? (await getCurrentTerm())?._id;
  if (!termId) throw httpError(409, 'There is no current academic term.');
  const term = await AcademicTerm.findById(termId).lean();
  if (!term) throw httpError(409, 'There is no current academic term.');

  // Advising students may have several versions in a term; use the latest processed one.
  const schedule = await Schedule.findOne({ student: userId, term: term._id, state: E.SCHEDULE_STATES.PROCESSED })
    .sort({ processedAt: -1, updatedAt: -1 })
    .populate({ path: 'items.course', select: 'name' })
    .populate({
      path: 'items.sections.lecture items.sections.tutorial items.sections.lab',
      select: 'type groupNumber label meetings instructor',
    });
  if (!schedule) throw httpError(409, 'You need a processed schedule before syncing.');
  return { schedule, term };
}

/**
 * Replaces the events this app created earlier with the current processed schedule, so running it
 * again never duplicates anything.
 */
export async function syncSchedule(userId) {
  const conn = await CalendarConnection.findOne({ user: userId, provider: GOOGLE })
    .select('+encryptedAccessToken +encryptedRefreshToken');
  if (!conn || conn.status !== 'connected') throw httpError(409, 'Connect your Google Calendar first.');

  const { schedule, term } = await loadProcessedSchedule(userId);
  const events = buildEvents(schedule, term);
  const token = await accessToken(conn);

  // Remove what we created last time. A failure here leaves the stored list untouched, so retrying works.
  for (const e of conn.events) await deleteEvent(token, e.providerEventId);
  conn.events = [];

  const created = [];
  try {
    for (const e of events) {
      const made = await createEvent(token, e.body);
      created.push({ section: e.section, meeting: e.meeting, providerEventId: made.id });
    }
    conn.lastError = null;
  } catch (err) {
    conn.lastError = err.message;
    throw err;
  } finally {
    // Remember whatever was created, even on a partial failure, so the next sync removes it.
    conn.events = created;
    conn.lastSyncedAt = new Date();
    conn.lastSyncedScheduleRevision = schedule.revision;
    await conn.save();
  }
  return { synced: created.length, lastSyncedAt: conn.lastSyncedAt };
}

/** Removes the events we created, revokes the grant at Google and deletes the stored tokens. */
export async function disconnectGoogle(userId) {
  const conn = await CalendarConnection.findOne({ user: userId, provider: GOOGLE })
    .select('+encryptedAccessToken +encryptedRefreshToken');
  if (!conn) return;
  try {
    const token = await accessToken(conn);
    for (const e of conn.events) await deleteEvent(token, e.providerEventId);
    await fetch('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token }),
    });
  } catch { /* best effort: the connection and its tokens are removed either way */ }
  await CalendarConnection.deleteOne({ _id: conn._id });
}
