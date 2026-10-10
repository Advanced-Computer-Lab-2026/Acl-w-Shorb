// Shared by manual catalogue edits and CSV imports. Schema validation handles
// field enums, bounds, code format and language-course contact-hour rules.
import * as E from '../constants/index.js';
import httpError from '../utils/httpError.js';

export function readHours(contactHours = {}) {
  const hours = {
    lecture: Number(contactHours.lecture ?? 0),
    tutorial: Number(contactHours.tutorial ?? 0),
    lab: Number(contactHours.lab ?? 0),
  };
  if (Object.values(hours).some((h) => !Number.isInteger(h) || h < 0)) {
    throw httpError(400, 'Lecture, tutorial and lab hours must be whole numbers of 0 or more');
  }
  return hours;
}

const COURSE_MAJORS = [E.MAJORS.CS, E.MAJORS.DMET, 'ALL'];

export function readPlacements(placements) {
  if (!Array.isArray(placements) || !placements.length) {
    throw httpError(400, 'At least one major with its recommended semester is required');
  }
  const majors = placements.map((p) => p?.major);
  if (majors.some((m) => !COURSE_MAJORS.includes(m))) {
    throw httpError(400, `Major must be one of: ${COURSE_MAJORS.join(', ')}`);
  }
  const repeated = majors.find((m, i) => majors.indexOf(m) !== i);
  if (repeated) throw httpError(400, `${repeated} is listed more than once`);
  if (majors.includes('ALL') && majors.length > 1) throw httpError(400, 'ALL already covers CS and DMET');
  return placements;
}
