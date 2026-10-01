// Client-side checks. The backend repeats all of them, these only give faster feedback.

const GUC_EMAIL = /^[^\s@]+@(student\.)?guc\.edu\.eg$/i;

export const EMAIL_DOMAIN_MESSAGE = 'Email must end in @guc.edu.eg or @student.guc.edu.eg';

export const isGucEmail = (email) => GUC_EMAIL.test(email.trim());

// Same rules as backend/src/utils/password.js — keep them in sync.
export const PASSWORD_RULES = [
  { id: 'length', label: 'At least 8 characters', test: (p) => p.length >= 8 },
  { id: 'capital', label: 'One capital letter', test: (p) => /[A-Z]/.test(p) },
  { id: 'number', label: 'One number', test: (p) => /\d/.test(p) },
  { id: 'special', label: 'One special character', test: (p) => /[^A-Za-z0-9\s]/.test(p) },
];

export const meetsPasswordRules = (password) => PASSWORD_RULES.every((r) => r.test(password));
