import { notificationEmailAllowlist } from '../config/notificationEmail.js';

export function notificationEmailAllowed(email) {
  return typeof email === 'string' && notificationEmailAllowlist().has(email.trim().toLowerCase());
}

export function notificationEmailDelivery(email) {
  const requested = notificationEmailAllowed(email);
  return { requested, status: requested ? 'pending' : 'skipped' };
}
