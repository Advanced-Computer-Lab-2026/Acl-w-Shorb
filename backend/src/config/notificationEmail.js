// Exact addresses only; empty configuration disables notification email.
export function notificationEmailAllowlist() {
  return new Set((process.env.NOTIFICATION_EMAIL_ALLOWLIST || '').split(',')
    .map((address) => address.trim().toLowerCase())
    .filter((address) => address && !address.includes('*') && /^[^\s@,]+@[^\s@,]+$/.test(address)));
}
