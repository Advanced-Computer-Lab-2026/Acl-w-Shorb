// Copy of backend/src/utils/termRules.js (Req 16, 17), plus helpers for the term form. Keep both in step.
// The backend enforces them in models/AcademicTerm.js and controllers/termController.js.
//
//   Teaching follows the season (academic year X/X+1):
//     Winter  teaching starts in September X and ends in January X+1
//     Spring  teaching starts in February X+1 and ends in June X+1
//     Summer  teaching starts in July or August X+1 and lasts exactly 4 weeks (one summer term per year)
//   The term wraps teaching: it may start up to 4 weeks before teaching (registration, advising) and end up
//   to 4 weeks after it (exams).   term start <= teaching start < teaching end <= term end
//   Consecutive terms leave a gap of at least 1 week (this also stops terms overlapping; it needs the other
//   terms, so it is checked by neighbourGapProblems()).
//   Swap deadline:      from teaching start to the end of the 2nd week of teaching
//   Advising deadline:  from the term start (when it becomes the current term) to the end of the 2nd week of teaching
//   Installment:        due between the term start and 6 months after the term ends
// Term and teaching dates are whole days stored as midnight UTC, so months and days are read in UTC.

const DAY = 24 * 60 * 60 * 1000;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// Teaching windows. month: 0 = January. year: 0 = first year of "X/X+1", 1 = second year.
const TEACHING_WINDOWS = {
  winter: { start: [8], end: [0], startYear: 0, endYear: 1 },
  spring: { start: [1], end: [5], startYear: 1, endYear: 1 },
  summer: { start: [6, 7], startYear: 1, lengthDays: 28 },
};

export const TERM_MARGIN_DAYS = 28; // how far the term may reach before and after teaching
export const DEADLINE_WEEKS = 2; // deadlines close by the end of this teaching week
export const TERM_GAP_DAYS = 7; // minimum days between one term's end and the next term's start

const valid = (d) => d instanceof Date && !Number.isNaN(d.getTime());
const plusDays = (d, n) => new Date(d.getTime() + n * DAY);
const monthNames = (months, year) => `${months.map((m) => MONTHS[m]).join(' or ')} ${year}`;
const dayText = (d) => d.toLocaleDateString('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const weeksText = (days) => `${days / 7} week${days === 7 ? '' : 's'}`;

/** Deadlines must be before this (exclusive): midnight after the last day of the 2nd teaching week. */
export const deadlinesCloseBy = (teachingStart) => plusDays(teachingStart, DEADLINE_WEEKS * 7 + 1);

/**
 * Every rule a term breaks on its own: [{ field, message }] (empty = valid). `term` holds Date objects plus
 * academicYear and season; missing values are skipped (required-field checks happen elsewhere).
 */
export function termDateProblems(term) {
  const problems = [];
  const add = (field, message) => { if (!problems.some((p) => p.field === field)) problems.push({ field, message }); };
  const {
    academicYear, season, termStart, termEnd, teachingStart, teachingEnd, advisingDeadline, swapDeadline, installment,
  } = term;

  // Teaching follows the season: year, months and (for Summer) length.
  const window = TEACHING_WINDOWS[season];
  const firstYear = /^\d{4}\/\d{4}$/.test(academicYear || '') ? Number(academicYear.slice(0, 4)) : null;
  if (window && firstYear) {
    const name = `${cap(season)} ${academicYear}`;
    const inWindow = (d, months, year) => d.getUTCFullYear() === year && months.includes(d.getUTCMonth());
    const startYear = firstYear + window.startYear;
    if (valid(teachingStart) && !inWindow(teachingStart, window.start, startYear)) {
      add('teachingStart', `${name} teaching must start in ${monthNames(window.start, startYear)}`);
    }
    if (window.lengthDays) {
      if (valid(teachingStart) && valid(teachingEnd) && teachingEnd.getTime() !== plusDays(teachingStart, window.lengthDays).getTime()) {
        add('teachingEnd', `${name} teaching lasts exactly ${weeksText(window.lengthDays)}, so it must end on ${dayText(plusDays(teachingStart, window.lengthDays))}`);
      }
    } else if (valid(teachingEnd) && !inWindow(teachingEnd, window.end, firstYear + window.endYear)) {
      add('teachingEnd', `${name} teaching must end in ${monthNames(window.end, firstYear + window.endYear)}`);
    }
  }

  // Order, and the term wrapping teaching by at most 4 weeks on each side.
  if (valid(teachingStart) && valid(teachingEnd) && teachingEnd <= teachingStart) add('teachingEnd', 'Teaching must end after it starts');
  if (valid(termStart) && valid(teachingStart)) {
    if (termStart > teachingStart) add('termStart', 'The term cannot start after teaching starts');
    else if (termStart < plusDays(teachingStart, -TERM_MARGIN_DAYS)) {
      add('termStart', `The term can start at most 4 weeks before teaching: on or after ${dayText(plusDays(teachingStart, -TERM_MARGIN_DAYS))}`);
    }
  }
  if (valid(termEnd) && valid(teachingEnd)) {
    if (termEnd < teachingEnd) add('termEnd', 'The term cannot end before teaching ends');
    else if (termEnd > plusDays(teachingEnd, TERM_MARGIN_DAYS)) {
      add('termEnd', `The term can end at most 4 weeks after teaching: by ${dayText(plusDays(teachingEnd, TERM_MARGIN_DAYS))}`);
    }
  }

  // Deadlines (Req 16): both close by the end of the 2nd week of teaching.
  if (valid(teachingStart)) {
    const closeBy = deadlinesCloseBy(teachingStart);
    const lastDay = dayText(plusDays(closeBy, -1));
    if (valid(swapDeadline) && (swapDeadline < teachingStart || swapDeadline >= closeBy)) {
      add('swapDeadline', `The swap deadline must be in the first 2 weeks of teaching: ${dayText(teachingStart)} to ${lastDay}`);
    }
    // Advising happens in the current term, which a term becomes when it starts.
    if (valid(advisingDeadline) && valid(termStart) && (advisingDeadline < termStart || advisingDeadline >= closeBy)) {
      add('advisingDeadline', `The advising deadline must be between ${dayText(termStart)} (the term start) and ${lastDay} (the end of the 2nd week of teaching)`);
    }
  }

  // Installment: optional, but a due date needs a name and must belong to this term's payments.
  const due = installment?.dueDate;
  if (valid(due)) {
    if (!installment.label) add('installment.label', 'Name the installment, e.g. Spring 2027 installment');
    if (valid(termStart) && valid(termEnd) && (due < termStart || due > plusDays(termEnd, 183))) {
      add('installment.dueDate', 'The installment is due between the term start and 6 months after the term ends');
    }
  }
  return problems;
}

/**
 * The gap to the neighbouring terms (needs the other terms): the previous term must end, and the next one
 * start, at least 1 week away. Also rules out overlaps.
 *   term   = { name?, season, termStart, termEnd } (Dates)
 *   others = every other term, same shape (the term itself excluded)
 * Returns [{ field, message }].
 */
export function neighbourGapProblems(term, others) {
  if (!valid(term.termStart) || !valid(term.termEnd)) return [];
  const before = others.filter((t) => t.termStart < term.termStart).sort((a, b) => b.termStart - a.termStart)[0];
  const after = others.filter((t) => t.termStart >= term.termStart).sort((a, b) => a.termStart - b.termStart)[0];
  const problems = [];
  if (before) {
    const days = TERM_GAP_DAYS;
    const earliest = plusDays(before.termEnd, days);
    if (term.termStart < earliest) {
      problems.push({ field: 'termStart', message: `${before.name} ends ${dayText(before.termEnd)}, so this term must start on or after ${dayText(earliest)} (${weeksText(days)} later)` });
    }
  }
  if (after) {
    const days = TERM_GAP_DAYS;
    const latest = plusDays(after.termStart, -days);
    if (term.termEnd > latest) {
      problems.push({ field: 'termEnd', message: `${after.name} starts ${dayText(after.termStart)}, so this term must end by ${dayText(latest)} (${weeksText(days)} before it)` });
    }
  }
  return problems;
}

/* ------------------------------------------------------------------ */
/* Form helpers (frontend only)                                        */
/* ------------------------------------------------------------------ */

const iso = (d) => d.toISOString().slice(0, 10);
const utc = (year, month, day) => new Date(Date.UTC(year, month, day));

/**
 * A typical GUC calendar for the season, to pre-fill a new term (the Administrator adjusts it). The suggested
 * terms leave the required gaps between them (Winter ends 24 Jan, Spring starts 1 Feb, Spring ends 18 Jun,
 * Summer starts 3 Jul and ends 21 Aug, next Winter starts 8 Sep). Days as "YYYY-MM-DD", deadlines local "T23:59".
 */
export function suggestedDates(academicYear, season) {
  if (!/^\d{4}\/\d{4}$/.test(academicYear || '') || !TEACHING_WINDOWS[season]) return null;
  const y = Number(academicYear.slice(0, 4));
  const plans = { // [term start, teaching start, teaching end, term end]
    winter: [utc(y, 8, 8), utc(y, 8, 22), utc(y + 1, 0, 8), utc(y + 1, 0, 24)],
    spring: [utc(y + 1, 1, 1), utc(y + 1, 1, 8), utc(y + 1, 5, 4), utc(y + 1, 5, 18)],
    summer: [utc(y + 1, 6, 3), utc(y + 1, 6, 10), utc(y + 1, 7, 7), utc(y + 1, 7, 21)],
  };
  const [termStart, teachingStart, teachingEnd, termEnd] = plans[season];
  const deadline = `${iso(plusDays(teachingStart, 7))}T23:59`;
  return {
    termStart: iso(termStart), teachingStart: iso(teachingStart), teachingEnd: iso(teachingEnd), termEnd: iso(termEnd),
    advisingDeadline: deadline, swapDeadline: deadline,
  };
}

/**
 * The suggested calendar assumes the typical dates of the neighbouring terms. When the previous term
 * actually ends later, move the suggested term start to 1 week after it (never past teaching start),
 * so the pre-filled dates pass neighbourGapProblems(). `terms` are the loaded terms (GET /terms).
 */
export function fitAfterPreviousTerm(dates, terms) {
  if (!dates) return dates;
  const teachingStart = new Date(dates.teachingStart);
  const previousEnd = terms.map((t) => new Date(t.termEnd)).filter((end) => valid(end) && end < teachingStart).sort((a, b) => b - a)[0];
  if (!previousEnd) return dates;
  const earliest = plusDays(previousEnd, TERM_GAP_DAYS);
  if (earliest <= new Date(dates.termStart) || earliest > teachingStart) return dates;
  return { ...dates, termStart: iso(earliest) };
}

/**
 * min / max ("YYYY-MM-DD") for the teaching start and end pickers, from the season. A Summer's teaching end
 * is fixed by its start (exactly 4 weeks), so pass teachingStart for it.
 */
export function teachingBounds(academicYear, season, teachingStart) {
  const window = TEACHING_WINDOWS[season];
  if (!window || !/^\d{4}\/\d{4}$/.test(academicYear || '')) return {};
  const first = Number(academicYear.slice(0, 4));
  const range = (months, year) => ({
    min: iso(utc(year, months[0], 1)),
    max: iso(utc(year, months[months.length - 1] + 1, 0)), // last day of the last month
  });
  const start = range(window.start, first + window.startYear);
  if (window.lengthDays) {
    const fixed = /^\d{4}-\d{2}-\d{2}$/.test(teachingStart || '') ? iso(plusDays(new Date(teachingStart), window.lengthDays)) : undefined;
    return { start, end: { min: fixed, max: fixed } };
  }
  return { start, end: range(window.end, first + window.endYear) };
}

/**
 * The gap to the neighbouring terms for the form, using the terms already loaded (GET /terms).
 * `values` are the form's values; `termId` is the term being edited (left out of its own neighbours).
 */
export function neighbourGapsFor(values, terms, termId) {
  if (!values.termStart || !values.termEnd || !values.season) return [];
  const others = terms.filter((t) => t._id !== termId).map((t) => ({
    name: t.name, season: t.season, termStart: new Date(t.termStart), termEnd: new Date(t.termEnd),
  }));
  return neighbourGapProblems({ season: values.season, termStart: new Date(values.termStart), termEnd: new Date(values.termEnd) }, others);
}
