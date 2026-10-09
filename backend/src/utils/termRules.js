// Req 16, 17: the date rules every academic term follows (used by models/AcademicTerm.js).
// The frontend repeats them in frontend/src/components/terms/termRules.js; keep both in step.
//
//   Academic year X/X+1:
//     Winter  starts in September X,  ends in January X+1
//     Spring  starts in February X+1, ends in June X+1
//     Summer  starts in July or August X+1 and lasts exactly 4 weeks (one summer term per year,
//             as in the requirements); it must end at least 2 weeks before the next Winter starts
//             (that check needs the other term: controllers/termController.js)
//   These windows also keep terms from overlapping and keep their lengths sensible.
//   Order:  term start <= teaching start < teaching end <= term end
//   Swap deadline:      within the first week of teaching (teaching start to 7 days after it)
//   Advising deadline:  from 8 weeks before the term starts to the end of the first week of teaching
//   Installment:        due between the term start and 6 months after the term ends
// Term and teaching dates are whole days stored as midnight UTC, so months and days are read in UTC.

const DAY = 24 * 60 * 60 * 1000;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// month: 0 = January. yearOffset: 0 = first year of "X/X+1", 1 = second year.
const SEASON_WINDOWS = {
  winter: { start: [8], end: [0], startYear: 0, endYear: 1 },
  spring: { start: [1], end: [5], startYear: 1, endYear: 1 },
  summer: { start: [6, 7], startYear: 1, lengthDays: 28 },
};

/** Days a summer term lasts, and the gap it needs before the next Winter starts. */
export const SUMMER_LENGTH_DAYS = 28;
export const SUMMER_TO_WINTER_GAP_DAYS = 14;

const valid = (d) => d instanceof Date && !Number.isNaN(d.getTime());
const monthNames = (months, year) => `${months.map((m) => MONTHS[m]).join(' or ')} ${year}`;
const dayText = (d) => d.toLocaleDateString('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});
const cap = (s) => s[0].toUpperCase() + s.slice(1);

/** End of the first week of teaching (exclusive): midnight after the 7th day from teaching start. */
export const firstWeekEnd = (teachingStart) => new Date(teachingStart.getTime() + 8 * DAY);
/** Earliest advising deadline: 8 weeks before the term starts. */
export const advisingOpensAt = (termStart) => new Date(termStart.getTime() - 56 * DAY);

/**
 * Every rule a term breaks: [{ field, message }] (empty = valid). `term` holds Date objects plus
 * academicYear and season; missing values are skipped (required-field checks happen elsewhere).
 */
export function termDateProblems(term) {
  const problems = [];
  const add = (field, message) => { if (!problems.some((p) => p.field === field)) problems.push({ field, message }); };
  const {
    academicYear, season, termStart, termEnd, teachingStart, teachingEnd, advisingDeadline, swapDeadline, installment,
  } = term;

  // Season windows (Req 16): they decide the year, the months and therefore the length.
  const window = SEASON_WINDOWS[season];
  const firstYear = /^\d{4}\/\d{4}$/.test(academicYear || '') ? Number(academicYear.slice(0, 4)) : null;
  if (window && firstYear) {
    const name = `${cap(season)} ${academicYear}`;
    const inWindow = (d, months, year) => d.getUTCFullYear() === year && months.includes(d.getUTCMonth());
    const startYear = firstYear + window.startYear;
    const endYear = firstYear + (window.endYear ?? window.startYear);
    if (valid(termStart) && !inWindow(termStart, window.start, startYear)) {
      add('termStart', `${name} must start in ${monthNames(window.start, startYear)}`);
    }
    if (window.lengthDays) {
      if (valid(termStart) && valid(termEnd) && termEnd.getTime() !== termStart.getTime() + window.lengthDays * DAY) {
        add('termEnd', `${name} lasts exactly ${window.lengthDays / 7} weeks, so it must end on ${dayText(new Date(termStart.getTime() + window.lengthDays * DAY))}`);
      }
    } else if (valid(termEnd) && !inWindow(termEnd, window.end, endYear)) {
      add('termEnd', `${name} must end in ${monthNames(window.end, endYear)}`);
    }
  }

  // Order: term start <= teaching start < teaching end <= term end.
  if (valid(termStart) && valid(termEnd) && termStart > termEnd) add('termEnd', 'Term end must be after term start');
  if (valid(termStart) && valid(teachingStart) && teachingStart < termStart) add('teachingStart', 'Teaching cannot start before the term starts');
  if (valid(teachingStart) && valid(teachingEnd) && teachingEnd <= teachingStart) add('teachingEnd', 'Teaching must end after it starts');
  if (valid(teachingEnd) && valid(termEnd) && teachingEnd > termEnd) add('teachingEnd', 'Teaching cannot end after the term ends');

  // Deadlines (Req 16): swaps close in the first week of teaching; advising opens up to 8 weeks before the term.
  if (valid(teachingStart)) {
    const weekEnd = firstWeekEnd(teachingStart);
    const lastDay = dayText(new Date(weekEnd.getTime() - DAY));
    if (valid(swapDeadline) && (swapDeadline < teachingStart || swapDeadline >= weekEnd)) {
      add('swapDeadline', `The swap deadline must be in the first week of teaching: ${dayText(teachingStart)} to ${lastDay}`);
    }
    if (valid(advisingDeadline) && valid(termStart)
      && (advisingDeadline < advisingOpensAt(termStart) || advisingDeadline >= weekEnd)) {
      add('advisingDeadline', `The advising deadline must be between ${dayText(advisingOpensAt(termStart))} (8 weeks before the term starts) and ${lastDay} (the first week of teaching)`);
    }
  }

  // Installment: optional, but a due date needs a name and must belong to this term's payments.
  const due = installment?.dueDate;
  if (valid(due)) {
    if (!installment.label) add('installment.label', 'Name the installment, e.g. Spring 2027 installment');
    if (valid(termStart) && valid(termEnd) && (due < termStart || due > new Date(termEnd.getTime() + 183 * DAY))) {
      add('installment.dueDate', 'The installment is due between the term start and 6 months after the term ends');
    }
  }
  return problems;
}

/**
 * Summer -> next Winter gap (needs both terms): the Winter term of the following academic year must
 * start at least 2 weeks after the Summer term ends. Returns the problem for `term`, or null.
 *   neighbour = the other term (the next Winter for a Summer term, the previous Summer for a Winter term)
 */
export function summerGapProblem(term, neighbour) {
  if (!neighbour || !valid(term.termStart) || !valid(term.termEnd)) return null;
  const summer = term.season === 'summer' ? term : neighbour;
  const winter = term.season === 'winter' ? term : neighbour;
  const latestWinterStart = new Date(summer.termEnd.getTime() + SUMMER_TO_WINTER_GAP_DAYS * DAY);
  if (winter.termStart >= latestWinterStart) return null;
  return term.season === 'summer'
    ? { field: 'termEnd', message: `${neighbour.name} starts ${dayText(winter.termStart)}, so this Summer term must end by ${dayText(new Date(winter.termStart.getTime() - SUMMER_TO_WINTER_GAP_DAYS * DAY))} (2 weeks before it)` }
    : { field: 'termStart', message: `${neighbour.name} ends ${dayText(summer.termEnd)}, so this Winter term must start on or after ${dayText(latestWinterStart)} (2 weeks later)` };
}

/** The academic year of the neighbour summerGapProblem() needs: next year's Winter, or last year's Summer. */
export function summerGapNeighbour(academicYear, season) {
  if (!/^\d{4}\/\d{4}$/.test(academicYear || '')) return null;
  const first = Number(academicYear.slice(0, 4));
  if (season === 'summer') return { academicYear: `${first + 1}/${first + 2}`, season: 'winter' };
  if (season === 'winter') return { academicYear: `${first - 1}/${first}`, season: 'summer' };
  return null;
}
