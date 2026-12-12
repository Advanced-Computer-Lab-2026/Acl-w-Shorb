/**
 * Registration rounds of a summer term (Sprint 3 extra feature). Each round has its own registration deadline, kept
 * on the term (AcademicTerm.summerDeadlines) and changed by the Administrator:
 *   Round 1  before the summer term starts            (end of June when not set)
 *   Round 2  after Round 1, before teaching ends      (end of July when not set)
 * Both are in the calendar year of the summer (Summer 2026 closes in 2026).
 * A deadline is a whole day: registration closes at the end of it, university time.
 */
import * as E from '../constants/index.js';
import { AcademicTerm } from '../models/index.js';
import httpError from '../utils/httpError.js';
import { ymdIn, zonedToUtc } from './calendarService.js';
import { summerName } from './summerYear.js';

const DAY = 24 * 60 * 60 * 1000;
const DEFAULT_DAY = { 1: '06-30', 2: '07-31' };
const tzOf = (term) => term.timezone || 'Africa/Cairo';
const endOfDay = (day, term) => zonedToUtc(day, '23:59:59', tzOf(term));
// Term and teaching dates are whole days stored as midnight UTC.
const utcDay = (date) => new Date(date).toISOString().slice(0, 10);
const dayBefore = (date) => utcDay(new Date(date).getTime() - DAY);
const dayText = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
});

/** Whether the summer term has begun (university time): courses can no longer be cancelled. */
export const summerStarted = (term, now = new Date()) => ymdIn(now, tzOf(term)) >= utcDay(term.termStart);

/** The last day a round can close on: the day before the term starts, or before teaching ends. */
const latestDay = (term, round) => dayBefore(round === 1 ? term.termStart : term.teachingEnd);

/** When a round's registration closes (the day in university time, e.g. '2027-06-30'). */
export function deadlineDay(term, round) {
  const stored = term.summerDeadlines?.[`round${round}`];
  if (stored) return ymdIn(stored, tzOf(term));
  const usual = `${String(term.academicYear).slice(5)}-${DEFAULT_DAY[round]}`;
  const latest = latestDay(term, round);
  return usual < latest ? usual : latest;
}
export const roundDeadline = (term, round) => endOfDay(deadlineDay(term, round), term);

/** Why a student cannot register for a summer course now (or at `at`), or null when registration is open. */
export function registrationClosedReason(offering, term, at = new Date()) {
  const code = offering.courseCode;
  if (offering.status !== E.SUMMER_OFFERING_STATUS.OPEN) return `${code} is no longer open for registration.`;
  if (offering.registrationClosedAt && at >= new Date(offering.registrationClosedAt)) return `Registration for ${code} is closed.`;
  if (at > roundDeadline(term, offering.round)) return `Round ${offering.round} registration closed on ${dayText(deadlineDay(term, offering.round))}.`;
  return null;
}

export const roundView = (term, round) => {
  const deadline = roundDeadline(term, round);
  return { round, deadline, deadlineDay: deadlineDay(term, round), deadlinePassed: new Date() > deadline };
};

/** PATCH /summer/admin/terms/:termId/rounds/:round { deadline: 'YYYY-MM-DD' } */
export async function setRoundDeadline(term, round, day) {
  if (!E.SUMMER_ROUNDS.includes(round)) throw httpError(400, 'Round must be 1 or 2.');
  const text = String(day || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(Date.parse(text)) || utcDay(text) !== text) throw httpError(400, 'Choose a real date for the deadline.');
  if (text < ymdIn(new Date(), tzOf(term))) throw httpError(400, 'The deadline cannot be in the past.');
  // The summer term always starts in the summer's calendar year (utils/termRules.js).
  const year = utcDay(term.termStart).slice(0, 4);
  if (text.slice(0, 4) !== year) throw httpError(400, `${summerName(term)} deadlines must be in ${year}.`);
  const latest = latestDay(term, round);
  if (text > latest) {
    throw httpError(400, round === 1
      ? `Round 1 registration must close before the summer term starts: by ${dayText(latest)}.`
      : `Round 2 registration must close before teaching ends: by ${dayText(latest)}.`);
  }
  const other = deadlineDay(term, round === 1 ? 2 : 1);
  if (round === 1 && text >= other) throw httpError(400, `Round 1 must close before Round 2, which closes on ${dayText(other)}.`);
  if (round === 2 && text <= other) throw httpError(400, `Round 2 must close after Round 1, which closes on ${dayText(other)}.`);
  const updated = await AcademicTerm.findOneAndUpdate(
    { _id: term._id },
    { $set: { [`summerDeadlines.round${round}`]: endOfDay(text, term) } },
    { returnDocument: 'after' },
  ).lean();
  return roundView(updated, round);
}
