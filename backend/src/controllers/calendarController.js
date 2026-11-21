// Req 116 — connect Google Calendar and sync the processed schedule (normal and advising students).
import {
  OAUTH_COOKIE, OAUTH_STATE_TTL_MS,
  disconnectGoogle, getConnectionStatus, getGoogleAuthUrl, handleGoogleCallback, makeNonce, syncSchedule,
} from '../services/calendarService.js';
import { authCookieOptions } from '../utils/tokens.js';

const clientUrl = () => process.env.CLIENT_URL || 'http://localhost:5173';
const backToPage = (result) => `${clientUrl()}/student/schedule?calendar=${result}`;

// Only sent back to the OAuth callback. sameSite 'lax' still sends it on Google's top-level redirect.
const oauthCookieOptions = () => ({ ...authCookieOptions(), path: '/api/calendar/google' });

// GET /api/calendar/status
export async function status(req, res) {
  res.json(await getConnectionStatus(req.user._id));
}

// GET /api/calendar/google/connect — returns Google's consent URL; the page then redirects there.
// The nonce cookie ties the flow to this browser, so a forwarded consent link cannot be completed elsewhere.
export function connectGoogle(req, res) {
  const nonce = makeNonce();
  const url = getGoogleAuthUrl(req.user._id, nonce); // throws 503 before setting anything if not configured
  res.cookie(OAUTH_COOKIE, nonce, { ...oauthCookieOptions(), maxAge: OAUTH_STATE_TTL_MS });
  res.json({ url });
}

// GET /api/calendar/google/callback — Google redirects the browser here. No login check: the signed
// state names the user and the nonce cookie proves it is the same browser that started the flow.
export async function googleCallback(req, res) {
  const cookieNonce = req.cookies?.[OAUTH_COOKIE];
  res.clearCookie(OAUTH_COOKIE, oauthCookieOptions()); // one use only
  if (req.query.error || !req.query.code) return res.redirect(backToPage('denied'));
  try {
    await handleGoogleCallback(req.query.code, req.query.state, cookieNonce);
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

// DELETE /api/calendar/google — { removed, leftBehind }; 502 (still connected) if some events could not be removed.
export async function disconnect(req, res) {
  res.json(await disconnectGoogle(req.user._id));
}
