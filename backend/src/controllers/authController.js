// Req 1 (login), 2 (password reset with a one-time code), 3 (logout).
import bcrypt from 'bcryptjs';
import * as E from '../constants/index.js';
import { User, STUDENT_EMAIL, STAFF_EMAIL } from '../models/User.js';
import httpError from '../utils/httpError.js';
import { passwordProblems } from '../utils/password.js';
import {
  setAuthCookie, clearAuthCookie, signResetToken, verifyResetToken,
} from '../utils/tokens.js';
import { sendPasswordResetCode } from '../services/emailService.js';
import { getSetting } from '../services/settingsService.js';
import {
  RESEND_COOLDOWN_SECONDS, cooldownRemaining, issueOtp, cancelOtps, verifyOtp, consumeVerifiedOtp,
} from '../services/otpService.js';

const RESET = E.OTP_PURPOSES.PASSWORD_RESET;
// Only reveal account status after verifying the password.
const INVALID_LOGIN = 'Invalid email or password';
const RESET_EXPIRED = 'Your reset session has expired. Please start again.';

/** Trims + lowercases the email and checks it is a GUC address. */
function readGucEmail(body) {
  const email = String(body.email ?? '').trim().toLowerCase();
  if (!email) throw httpError(400, 'Email is required');
  if (!STUDENT_EMAIL.test(email) && !STAFF_EMAIL.test(email)) {
    throw httpError(400, `Email must end in ${E.EMAIL_DOMAINS.STAFF} or ${E.EMAIL_DOMAINS.STUDENT}`);
  }
  return email;
}

// POST /api/auth/login  { email, password }
export async function login(req, res) {
  const email = readGucEmail(req.body);
  const { password } = req.body;
  if (typeof password !== 'string' || !password) throw httpError(400, 'Password is required');

  const user = await User.findOne({ email }).select('+passwordHash +tokenVersion');
  const valid = user && (await bcrypt.compare(password, user.passwordHash));
  if (!valid) throw httpError(401, INVALID_LOGIN);
  if (!user.isActive) throw httpError(403, 'Your account is disabled. Please contact an administrator for assistance.');

  await User.updateOne({ _id: user._id }, { lastLoginAt: new Date() });
  setAuthCookie(res, user);
  res.json(user); // toJSON strips passwordHash and tokenVersion
}

// POST /api/auth/logout
export function logout(req, res) {
  clearAuthCookie(res);
  res.json({ message: 'Logged out' });
}

// GET /api/auth/me  (requireAuth) — restores the session after a page refresh
export function me(req, res) {
  res.json(req.user);
}

// POST /api/auth/forgot-password  { email }  — also used for "Resend code"
export async function forgotPassword(req, res) {
  const email = readGucEmail(req.body);
  const user = await User.findOne({ email });

  // Unknown or deactivated emails get the same answer, but no code is sent.
  if (user && user.isActive) {
    const wait = await cooldownRemaining(user._id, RESET);
    if (wait > 0) throw httpError(429, `Please wait ${wait} seconds before requesting a new code.`);

    const { code, ttlMinutes } = await issueOtp(user._id, RESET);
    try {
      await sendPasswordResetCode(user, code, ttlMinutes);
    } catch (err) {
      console.error('Could not send the reset email:', err.message);
      await cancelOtps(user._id, RESET);
      throw httpError(503, 'We could not send the email right now. Please try again later.');
    }
  }

  res.json({
    message: 'If this email is registered, a verification code has been sent to it.',
    cooldownSeconds: RESEND_COOLDOWN_SECONDS,
    expiresInMinutes: await getSetting('otp.ttlMinutes'),
  });
}

// POST /api/auth/verify-otp  { email, code }  →  { resetToken }
export async function verifyResetCode(req, res) {
  const email = readGucEmail(req.body);
  const code = String(req.body.code ?? '');
  if (!/^\d{6}$/.test(code)) throw httpError(400, 'Enter the 6-digit code');

  const user = await User.findOne({ email });
  if (!user || !user.isActive) throw httpError(400, 'This code has expired. Please request a new one.');

  const { otp, ttlMinutes } = await verifyOtp(user._id, RESET, code);
  res.json({ resetToken: signResetToken(user._id, otp._id, ttlMinutes) });
}

// POST /api/auth/reset-password  { resetToken, password, confirmPassword }
export async function resetPassword(req, res) {
  const { resetToken, password, confirmPassword } = req.body;

  // Check the new password first so a typo doesn't use up the verified code.
  const problems = passwordProblems(password);
  if (problems.length) throw httpError(400, `Password must contain ${problems.join(', ')}`);
  if (password !== confirmPassword) throw httpError(400, 'Passwords do not match');

  const payload = verifyResetToken(resetToken);
  if (!payload || !(await consumeVerifiedOtp(payload.otpId, payload.id, RESET))) {
    throw httpError(400, RESET_EXPIRED);
  }

  // tokenVersion + 1 logs the user out everywhere (old session cookies stop working).
  await User.updateOne(
    { _id: payload.id },
    { $set: { passwordHash: await bcrypt.hash(password, 10), passwordChangedAt: new Date() }, $inc: { tokenVersion: 1 } },
  );
  clearAuthCookie(res);
  res.json({ message: 'Your password has been updated. You can now sign in.' });
}
