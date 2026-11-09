// Req 116 — connect Google Calendar and sync the processed schedule (normal and advising students).
import {
  disconnectGoogle, getConnectionStatus, getGoogleAuthUrl, handleGoogleCallback, syncSchedule,
} from '../services/calendarService.js';

const clientUrl = () => process.env.CLIENT_URL || 'http://localhost:5173';
const backToPage = (result) => `${clientUrl()}/student/calendar?calendar=${result}`;

// GET /api/calendar/status
export async function status(req, res) {
  res.json(await getConnectionStatus(req.user._id));
}

// GET /api/calendar/google/connect — returns Google's consent URL; the page then redirects there.
export function connectGoogle(req, res) {
  res.json({ url: getGoogleAuthUrl(req.user._id) });
}

// GET /api/calendar/google/callback — Google redirects the browser here; the signed state names the user.
export async function googleCallback(req, res) {
  if (req.query.error || !req.query.code) return res.redirect(backToPage('denied'));
  try {
    await handleGoogleCallback(req.query.code, req.query.state);
    return res.redirect(backToPage('connected'));
  } catch (err) {
    console.error('Google Calendar connect failed:', err.message);
    return res.redirect(backToPage('failed'));
  }
}

// POST /api/calendar/sync
export async function sync(req, res) {
  res.json(await syncSchedule(req.user._id));
}

// DELETE /api/calendar/google
export async function disconnect(req, res) {
  await disconnectGoogle(req.user._id);
  res.status(204).end();
}
