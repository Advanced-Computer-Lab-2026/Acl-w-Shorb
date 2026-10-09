// Req 16 (create) and Req 17 (update) academic terms, plus the read endpoints other pages need.
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  AcademicTerm, CourseOffering, Schedule, ScheduleGroup,
} from '../models/index.js';
import httpError from '../utils/httpError.js';
import { getCurrentTerm, saveTerm } from '../services/termService.js';
import { summerGapNeighbour, summerGapProblem } from '../utils/termRules.js';

// Every date a term needs (Req 16 rules), with the label used in error messages.
const DATE_FIELDS = {
  termStart: 'Term start',
  termEnd: 'Term end',
  teachingStart: 'Teaching start',
  teachingEnd: 'Teaching end',
  advisingDeadline: 'Advising deadline',
  swapDeadline: 'Swap deadline',
};
const REQUIRED_FIELDS = { academicYear: 'Academic year', season: 'Season', ...DATE_FIELDS };

function readDate(value, label) {
  const date = new Date(value);
  if (value === null || value === '' || Number.isNaN(date.getTime())) {
    throw httpError(400, `${label} is not a valid date`);
  }
  return date;
}

/** Copies only the editable term fields from the request body, checking their format. */
function readTermFields(body, { creating }) {
  const data = {};
  if (body.academicYear !== undefined) data.academicYear = String(body.academicYear).trim();
  if (body.season !== undefined) {
    const season = String(body.season).trim().toLowerCase();
    if (!E.values(E.SEASONS).includes(season)) throw httpError(400, 'Season must be winter, spring or summer');
    data.season = season;
  }
  Object.entries(DATE_FIELDS).forEach(([field, label]) => {
    if (body[field] !== undefined) data[field] = readDate(body[field], label);
  });
  // Optional: the next installment, used later for deferred extra-hours charges (Req 92).
  if (body.installment !== undefined) {
    const { label, dueDate } = body.installment || {};
    data.installment = {
      label: label ? String(label).trim() : undefined,
      dueDate: dueDate ? readDate(dueDate, 'Installment due date') : undefined,
    };
  }

  if (creating) {
    const missing = Object.entries(REQUIRED_FIELDS).filter(([field]) => data[field] === undefined);
    if (missing.length) throw httpError(400, `Missing required fields: ${missing.map(([, label]) => label).join(', ')}`);
  }
  return data;
}

const termName = (academicYear, season) => `${season[0].toUpperCase()}${season.slice(1)} ${academicYear}`;

async function assertYearAndSeasonFree(academicYear, season, exceptId = null) {
  const taken = await AcademicTerm.exists({ academicYear, season, _id: { $ne: exceptId } });
  if (taken) throw httpError(409, `${termName(academicYear, season)} already exists`);
}

// Offerings, templates and schedules point at a term by id, so its year and season stop being editable once used.
async function isTermInUse(termId) {
  const found = await Promise.all([
    CourseOffering.exists({ term: termId }),
    ScheduleGroup.exists({ term: termId }),
    Schedule.exists({ term: termId }),
  ]);
  return found.some(Boolean);
}

const dayText = (d) => new Date(d).toLocaleDateString('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});
const hasEnded = (term, now) => now > term.termEnd;

/**
 * Req 16/17: when a term may become the current one.
 *   - not one that has ended
 *   - not while the current term is still teaching (students and staff are working in it)
 *   - no skipping: every other term that starts earlier and has not ended must have been current first
 * `term` may be unsaved (create). Throws 409.
 */
async function assertCanBecomeCurrent(term, now = new Date()) {
  if (hasEnded(term, now)) throw httpError(409, `${term.name} has ended, so it cannot become the current term`);
  const current = await AcademicTerm.findOne({ isCurrent: true, _id: { $ne: term._id } });
  if (current && current.teachingStart <= now && now <= current.teachingEnd) {
    throw httpError(409, `${current.name} is still teaching until ${dayText(current.teachingEnd)}. Switch the current term after its teaching ends`);
  }
  const skipped = await AcademicTerm.findOne({
    _id: { $nin: [term._id, current?._id].filter(Boolean) },
    termStart: { $lt: term.termStart },
    termEnd: { $gte: now },
  }).sort({ termStart: 1 });
  if (skipped) throw httpError(409, `${skipped.name} comes first and has not ended. Make it the current term before ${term.name}`);
}

/** Summer must end at least 2 weeks before the next Winter starts (checked from whichever side is saved). */
async function assertSummerGap(term) {
  const neighbourKey = summerGapNeighbour(term.academicYear, term.season);
  if (!neighbourKey) return;
  const neighbour = await AcademicTerm.findOne(neighbourKey);
  const problem = summerGapProblem(term, neighbour);
  if (problem) throw httpError(400, problem.message, [problem]);
}

async function findTerm(id) {
  if (!mongoose.isValidObjectId(id)) throw httpError(400, 'Invalid term id');
  const term = await AcademicTerm.findById(id);
  if (!term) throw httpError(404, 'Academic term not found');
  return term;
}

// GET /api/terms — newest first
export async function listTerms(req, res) {
  const terms = await AcademicTerm.find().sort({ termStart: -1 });
  res.json(terms);
}

// GET /api/terms/current
export async function getCurrent(req, res) {
  res.json(await getCurrentTerm());
}

// GET /api/terms/:id
export async function getTerm(req, res) {
  res.json(await findTerm(req.params.id));
}

// POST /api/terms  (Administrator) — Req 16
// Body: academicYear, season, termStart, termEnd, teachingStart, teachingEnd,
//       advisingDeadline, swapDeadline, optional installment { label, dueDate } and isCurrent
export async function createTerm(req, res) {
  const data = readTermFields(req.body, { creating: true });
  await assertYearAndSeasonFree(data.academicYear, data.season);

  const term = new AcademicTerm({ ...data, createdBy: req.user._id, updatedBy: req.user._id });
  const makeCurrent = req.body.isCurrent === true;
  await term.validate(); // date problems first, so the message points at the field
  await assertSummerGap(term);
  if (makeCurrent) await assertCanBecomeCurrent(term);
  await saveTerm(term, { makeCurrent });
  res.status(201).json(term);
}

// PATCH /api/terms/:id  (Administrator) — Req 17. Send only the fields that change.
export async function updateTerm(req, res) {
  const term = await findTerm(req.params.id);
  const now = new Date();
  // Like ended offerings, an ended term is history: read-only.
  if (hasEnded(term, now)) throw httpError(409, `${term.name} has ended, so it can no longer be changed`);
  const data = readTermFields(req.body, { creating: false });
  const makeCurrent = req.body.isCurrent === true && !term.isCurrent;

  if (req.body.isCurrent === false && term.isCurrent) {
    throw httpError(400, 'There must always be a current term. Mark another term as current instead.');
  }
  if (!Object.keys(data).length && !makeCurrent) throw httpError(400, 'Nothing to update');

  const academicYear = data.academicYear ?? term.academicYear;
  const season = data.season ?? term.season;
  if (academicYear !== term.academicYear || season !== term.season) {
    if (await isTermInUse(term._id)) {
      throw httpError(409, 'This term already has offerings or schedules, so its academic year and season cannot change');
    }
    await assertYearAndSeasonFree(academicYear, season, term._id);
  }

  term.set(data);
  term.updatedBy = req.user._id;
  // Ending the current term early would lock everyone out of their work in it.
  if (term.isCurrent && hasEnded(term, now)) {
    throw httpError(409, 'The current term cannot end in the past. Make another term current first');
  }
  await term.validate();
  await assertSummerGap(term);
  if (makeCurrent) await assertCanBecomeCurrent(term, now);
  await saveTerm(term, { makeCurrent });
  res.json(term);
}
