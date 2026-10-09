// Req 16 (create) and Req 17 (update) academic terms, plus the read endpoints other pages need.
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  AcademicTerm, CourseOffering, Schedule, ScheduleGroup,
} from '../models/index.js';
import httpError from '../utils/httpError.js';
import { getCurrentTerm, saveTerm } from '../services/termService.js';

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
  await saveTerm(term, { makeCurrent: req.body.isCurrent === true });
  res.status(201).json(term);
}

// PATCH /api/terms/:id  (Administrator) — Req 17. Send only the fields that change.
export async function updateTerm(req, res) {
  const term = await findTerm(req.params.id);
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
  await saveTerm(term, { makeCurrent });
  res.json(term);
}
