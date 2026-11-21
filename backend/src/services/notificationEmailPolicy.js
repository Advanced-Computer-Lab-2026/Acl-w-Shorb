import { notificationEmailAllowlist, notificationEmailMode } from '../config/notificationEmail.js';

export function notificationEmailAllowed(email) {
  if (typeof email !== 'string') return false;
  const address = email.trim().toLowerCase();
  if (address.includes('*') || !/^[^\s@,]+@[^\s@,]+$/.test(address)) return false;
  const mode = notificationEmailMode();
  return mode === 'all' || (mode === 'allowlist' && notificationEmailAllowlist().has(address));
}

export function notificationEmailDelivery(email) {
  const requested = notificationEmailAllowed(email);
  return { requested, status: requested ? 'pending' : 'skipped' };
}
