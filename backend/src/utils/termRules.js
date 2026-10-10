// Req 16, 17: the date rules every academic term follows (used by models/AcademicTerm.js and
// controllers/termController.js). The frontend repeats them in frontend/src/components/terms/termRules.js;
// keep both in step.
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
