// JWT helpers: the login session token (stored in an httpOnly cookie) and the short-lived password-reset token.
import jwt from 'jsonwebtoken';

export const AUTH_COOKIE = 'token';
const SESSION_MS = 24 * 60 * 60 * 1000; // stay logged in for 1 day
const RESET_PURPOSE = 'password_reset';

const secret = () => process.env.JWT_SECRET;

// httpOnly: page JavaScript can't read the cookie. secure: HTTPS only once deployed.
export const authCookieOptions = () => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
});

export function setAuthCookie(res, user) {
  const token = jwt.sign(
    { id: user._id, role: user.role, kind: user.kind, tokenVersion: user.tokenVersion },
    secret(),
    { expiresIn: SESSION_MS / 1000 },
  );
  res.cookie(AUTH_COOKIE, token, { ...authCookieOptions(), maxAge: SESSION_MS });
}

export function clearAuthCookie(res) {
  res.clearCookie(AUTH_COOKIE, authCookieOptions());
}

/** Throws if the token is missing, tampered with or expired. */
export function verifyAuthToken(token) {
  return jwt.verify(token, secret());
}

/** Issued after a correct reset code; proves the code step was passed. */
export function signResetToken(userId, otpId, minutes) {
  return jwt.sign({ id: userId, otpId, purpose: RESET_PURPOSE }, secret(), { expiresIn: minutes * 60 });
}

/** Returns the payload, or null if the reset token is invalid or expired. */
export function verifyResetToken(token) {
  try {
    const payload = jwt.verify(token, secret());
    return payload.purpose === RESET_PURPOSE ? payload : null;
  } catch {
    return null;
  }
}
