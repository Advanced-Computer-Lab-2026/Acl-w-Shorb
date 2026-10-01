// One-time codes (Req 2). Only a bcrypt hash of the code is stored; expired codes are deleted by a TTL index.
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { OtpToken } from '../models/index.js';
import { getSetting } from './settingsService.js';
import httpError from '../utils/httpError.js';

export const RESEND_COOLDOWN_SECONDS = 60;

const EXPIRED = 'This code has expired. Please request a new one.';
const TOO_MANY = 'Too many incorrect attempts. Please request a new code.';

const minutesFromNow = (minutes) => new Date(Date.now() + minutes * 60 * 1000);

/** Seconds the user must still wait before another code can be sent (0 = can send now). */
export async function cooldownRemaining(userId, purpose) {
  const last = await OtpToken.findOne({ user: userId, purpose }).sort({ createdAt: -1 }).lean();
  if (!last) return 0;
  const elapsed = (Date.now() - last.createdAt.getTime()) / 1000;
  return Math.max(0, Math.ceil(RESEND_COOLDOWN_SECONDS - elapsed));
}

/** Creates a new random 6-digit code. Any older unused code for the same purpose stops working. */
export async function issueOtp(userId, purpose) {
  const ttlMinutes = await getSetting('otp.ttlMinutes');
  const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
  await OtpToken.deleteMany({ user: userId, purpose, usedAt: null });
  await OtpToken.create({
    user: userId,
    purpose,
    codeHash: await bcrypt.hash(code, 10),
    expiresAt: minutesFromNow(ttlMinutes),
  });
  return { code, ttlMinutes };
}

/** Removes unused codes, e.g. when the email could not be sent. */
export async function cancelOtps(userId, purpose) {
  await OtpToken.deleteMany({ user: userId, purpose, usedAt: null });
}

/**
 * Checks a code against the user's latest one. A wrong guess uses up an attempt.
 * On success the code is marked verified and stays valid for another TTL period
 * so the user has time to choose a new password. Returns { otp, ttlMinutes }.
 */
export async function verifyOtp(userId, purpose, code) {
  const [ttlMinutes, maxAttempts] = await Promise.all([getSetting('otp.ttlMinutes'), getSetting('otp.maxAttempts')]);
  const otp = await OtpToken.findOne({ user: userId, purpose, usedAt: null })
    .sort({ createdAt: -1 })
    .select('+codeHash');

  if (!otp || otp.expiresAt <= new Date()) throw httpError(400, EXPIRED);
  if (otp.attempts >= maxAttempts) throw httpError(400, TOO_MANY);

  if (!(await bcrypt.compare(code, otp.codeHash))) {
    otp.attempts += 1;
    await otp.save();
    const left = maxAttempts - otp.attempts;
    throw httpError(400, left > 0 ? `Incorrect code. ${left} attempt${left === 1 ? '' : 's'} left.` : TOO_MANY);
  }

  otp.verifiedAt = new Date();
  otp.expiresAt = minutesFromNow(ttlMinutes);
  await otp.save();
  return { otp, ttlMinutes };
}

/**
 * Marks a verified code as used. Conditional update, so the same code can
 * reset the password only once. Returns false if it is not usable.
 */
export async function consumeVerifiedOtp(otpId, userId, purpose) {
  const used = await OtpToken.findOneAndUpdate(
    { _id: otpId, user: userId, purpose, verifiedAt: { $ne: null }, usedAt: null, expiresAt: { $gt: new Date() } },
    { $set: { usedAt: new Date() } },
  );
  return Boolean(used);
}
