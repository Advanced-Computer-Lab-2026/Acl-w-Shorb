// AES-256-GCM for calendar OAuth tokens (Req 116). Key: CALENDAR_TOKEN_KEY (64 hex chars) in .env.
// Output is "iv.tag.data" in base64; a tampered value fails to decrypt instead of returning garbage.
import crypto from 'crypto';

const KEY_PATTERN = /^[0-9a-fA-F]{64}$/;

/** True when CALENDAR_TOKEN_KEY is set and well formed. */
export const isTokenKeyConfigured = () => KEY_PATTERN.test(process.env.CALENDAR_TOKEN_KEY || '');

function key() {
  const hex = process.env.CALENDAR_TOKEN_KEY;
  if (!hex || !KEY_PATTERN.test(hex)) throw new Error('CALENDAR_TOKEN_KEY must be 64 hex characters.');
  return Buffer.from(hex, 'hex');
}

export function encrypt(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64')).join('.');
}

export function decrypt(payload) {
  const [iv, tag, data] = String(payload).split('.').map((s) => Buffer.from(s, 'base64'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}
