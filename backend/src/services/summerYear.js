/**
 * Which summer is which (Sprint 3 extra feature). A summer is named after the calendar year it runs in: the summer
 * term of 2025/2026 is "Summer 2026". Students register only for the summer of the academic year they are in, which
 * is the academic year of the current term; the Administrator can prepare later summers ahead of time.
 */
import { AcademicTerm } from '../models/index.js';

/** The calendar year of a summer term: '2026' for 2025/2026. */
export const summerYear = (academicYear) => String(academicYear || '').slice(5);
export const summerName = (term) => (term?.academicYear ? `Summer ${summerYear(term.academicYear)}` : term?.name);

let yearForTests = null;
/** Tests use terms in a far-away year and cannot change the current term of a developer's database. */
export function setAcademicYearForTests(year) { yearForTests = year; }

/** The academic year students are in now ('2025/2026'), or null when no term is current. */
export async function currentAcademicYear(session = null) {
  if (yearForTests) return yearForTests;
  const term = await AcademicTerm.findOne({ isCurrent: true }).select('academicYear').session(session).lean();
  return term?.academicYear ?? null;
}
