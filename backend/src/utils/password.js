// Minimum password strength. The frontend has the same rules in src/utils/validation.js — keep them in sync.
export const PASSWORD_RULES = [
  { test: (p) => p.length >= 8, message: 'at least 8 characters' },
  { test: (p) => /[A-Z]/.test(p), message: 'one capital letter' },
  { test: (p) => /\d/.test(p), message: 'one number' },
  { test: (p) => /[^A-Za-z0-9\s]/.test(p), message: 'one special character' },
];

/** Returns the rules the password breaks (empty array = strong enough). */
export function passwordProblems(password) {
  if (typeof password !== 'string') return PASSWORD_RULES.map((r) => r.message);
  return PASSWORD_RULES.filter((r) => !r.test(password)).map((r) => r.message);
}
