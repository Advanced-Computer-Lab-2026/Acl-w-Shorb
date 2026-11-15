// DEVELOPMENT ONLY: keep term deadlines (Req 16) open for manual testing.
//
// The R16 rules only allow a deadline up to the end of the 2nd teaching week, so once that has passed a real
// term cannot be reopened. Setting DEV_DEADLINES_OPEN in backend/.env makes the chosen deadlines close at the
// term end instead (the term-ended checks still apply):
//   DEV_DEADLINES_OPEN=advising,swap   (or "all"; leave empty for the real deadlines)
// The stored deadlines never change. Ignored when NODE_ENV=production and inside `node --test`, so the
// deadline tests always check the real rules.
import { TERM_DEADLINES } from '../constants/index.js';

const NAMES = { advising: TERM_DEADLINES.ADVISING, swap: TERM_DEADLINES.SWAP };

/** The deadline fields (E.TERM_DEADLINES.*) the setting keeps open, plus any names it did not recognise. */
export function parseDevDeadlines(env = process.env) {
  const opened = new Set();
  const unknown = [];
  if (env.NODE_ENV === 'production' || env.NODE_TEST_CONTEXT) return { opened, unknown };
  const names = String(env.DEV_DEADLINES_OPEN || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  names.forEach((name) => {
    if (name === 'all') Object.values(NAMES).forEach((field) => opened.add(field));
    else if (NAMES[name]) opened.add(NAMES[name]);
    else unknown.push(name);
  });
  return { opened, unknown };
}

/**
 * When the action behind `field` (E.TERM_DEADLINES.*) really closes: the stored deadline, or the term end
 * (if later) while DEV_DEADLINES_OPEN keeps it open. Works on documents and lean objects.
 */
export function effectiveDeadline(term, field, env = process.env) {
  const deadline = term[field];
  if (!parseDevDeadlines(env).opened.has(field) || !term.termEnd) return deadline;
  return deadline && deadline > term.termEnd ? deadline : term.termEnd;
}

/** Startup warning, so nobody forgets the setting is on. Returns the lines it printed. */
export function warnDevDeadlines(env = process.env, log = console.warn) {
  const { opened, unknown } = parseDevDeadlines(env);
  const lines = [];
  if (opened.size) lines.push(`DEV_DEADLINES_OPEN: ${[...opened].join(', ')} stay open until the term ends (development only).`);
  if (unknown.length) lines.push(`DEV_DEADLINES_OPEN: ignoring unknown value(s) ${unknown.join(', ')} (use advising, swap or all).`);
  lines.forEach((line) => log(line));
  return lines;
}
