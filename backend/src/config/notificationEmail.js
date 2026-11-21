// Default to restricted testing. Unknown modes disable delivery.
export function notificationEmailMode() {
  return (process.env.NOTIFICATION_EMAIL_MODE || 'allowlist').trim().toLowerCase();
}

// Exact addresses only; empty configuration disables email in allowlist mode.
export function notificationEmailAllowlist() {
  return new Set((process.env.NOTIFICATION_EMAIL_ALLOWLIST || '').split(',')
    .map((address) => address.trim().toLowerCase())
    .filter((address) => address && !address.includes('*') && /^[^\s@,]+@[^\s@,]+$/.test(address)));
}
