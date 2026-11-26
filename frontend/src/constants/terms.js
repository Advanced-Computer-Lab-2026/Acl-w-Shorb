// Must match SEASONS and the AcademicTerm date rules in the backend (models/AcademicTerm.js).

export const SEASON_OPTIONS = Object.freeze([
  { value: 'winter', label: 'Winter' },
  { value: 'spring', label: 'Spring' },
  { value: 'summer', label: 'Summer' },
]);

// Term and teaching dates are whole days (stored as midnight UTC, like the seed).
// Teaching first: it follows the season, and the term dates are set around it.
export const TERM_DAY_FIELDS = Object.freeze([
  { name: 'teachingStart', label: 'Teaching start' },
  { name: 'teachingEnd', label: 'Teaching end' },
  { name: 'termStart', label: 'Term start' },
  { name: 'termEnd', label: 'Term end' },
]);

// Deadlines have a time: actions are blocked right after it (Req 16, 17).
export const TERM_DEADLINE_FIELDS = Object.freeze([
  { name: 'advisingDeadline', label: 'Advising deadline', hint: 'Advising schedules, slot changes and preferences close after this.' },
  { name: 'swapDeadline', label: 'Swap deadline', hint: 'Normal students can no longer swap whole schedules after this.' },
]);

export const ACADEMIC_YEAR_PATTERN = /^\d{4}\/\d{4}$/;

// --- Date helpers. Inputs use "YYYY-MM-DD" (day) and "YYYY-MM-DDTHH:mm" (local deadline). ---

const pad = (n) => String(n).padStart(2, '0');

/** ISO date -> "YYYY-MM-DD" for a date input (the UTC day, so it never shifts a day). */
export const toDayInput = (iso) => (iso ? new Date(iso).toISOString().slice(0, 10) : '');

/** ISO date -> "YYYY-MM-DDTHH:mm" in the browser's time zone, for a datetime-local input. */
export function toDeadlineInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "12 Oct 2026" for a whole-day date. */
export const formatDay = (iso) => (iso
  ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  : '—');

/** "21 Jan 2027, 23:59" for a deadline, in the browser's time zone. */
export const formatDeadline = (iso) => (iso
  ? new Date(iso).toLocaleString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  })
  : '—');

/** How each term status reads on the terms list and a term's page. */
export const TERM_STATUS_LABELS = Object.freeze({
  current: 'Current', upcoming: 'Upcoming', ended: 'Ended', past: 'Not current',
});

/** current / upcoming / ended / past, for the status shown with a term. */
export function termStatus(term, now = new Date()) {
  if (term.isCurrent) return 'current';
  if (new Date(term.termEnd) < now) return 'ended';
  if (new Date(term.termStart) > now) return 'upcoming';
  return 'past';
}

/** "Winter 2026/2027", the same name the backend generates. */
export const termName = (academicYear, season) => (season && academicYear
  ? `${season[0].toUpperCase()}${season.slice(1)} ${academicYear}`
  : 'New term');
