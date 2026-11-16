// Academic terms (Req 16, 17) and the deadline checks other features use.
//
// Blocking an action after its deadline, e.g. in a swap controller:
//   const term = await getCurrentTerm();
//   assertBeforeDeadline(term, E.TERM_DEADLINES.SWAP);
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { AcademicTerm, SwapRequest } from '../models/index.js';
import httpError from '../utils/httpError.js';
import { effectiveDeadline } from '../utils/devDeadlines.js';
import { WorkflowService } from './workflowService.js';

const DEADLINE_LABELS = {
  [E.TERM_DEADLINES.ADVISING]: 'advising deadline',
  [E.TERM_DEADLINES.SWAP]: 'schedule swap deadline',
};

const formatDate = (date, timeZone) => date.toLocaleDateString('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone,
});

/** The term marked as current. Throws 404 if none is set, unless `required` is false. */
export async function getCurrentTerm({ required = true } = {}) {
  const term = await AcademicTerm.findOne({ isCurrent: true });
  if (!term && required) throw httpError(404, 'No current academic term has been set');
  return term;
}

/** A term by id, or the current term when no id is given. Throws 400/404. */
export async function resolveTerm(termId) {
  if (termId === undefined || termId === null || termId === '') return getCurrentTerm();
  if (!mongoose.isValidObjectId(termId)) throw httpError(400, 'Invalid term id');
  const term = await AcademicTerm.findById(termId);
  if (!term) throw httpError(404, 'Academic term not found');
  return term;
}

/** Throws 409 once the term is over, e.g. to stop preparing schedules for a past term. */
export function assertTermNotEnded(term, now = new Date()) {
  // Same status as the offerings' ended-term rule (courseOfferingService.assertTermOpen).
  if (now > term.termEnd) throw httpError(409, `${term.name} has already ended`);
}

export function isBeforeDeadline(term, deadline, now = new Date()) {
  return now <= effectiveDeadline(term, deadline); // the stored deadline unless DEV_DEADLINES_OPEN is set
}

/** Throws 403 once the given deadline (E.TERM_DEADLINES.*) of the term has passed. */
export function assertBeforeDeadline(term, deadline, now = new Date()) {
  if (isBeforeDeadline(term, deadline, now)) return;
  const when = formatDate(term[deadline], term.timezone);
  throw httpError(403, `The ${DEADLINE_LABELS[deadline]} for ${term.name} passed on ${when}`);
}

/**
 * Saves a new or edited term inside one transaction. A changed swap deadline is copied to the term's
 * open swap requests (SwapRequest.expiresAt). Which term is current is decided by syncCurrentTerm().
 */
export async function saveTerm(term) {
  const swapDeadlineChanged = !term.isNew && term.isModified('swapDeadline');
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await term.save({ session });
      if (swapDeadlineChanged) {
        await SwapRequest.updateMany(
          { term: term._id, status: E.SWAP_STATUS.OPEN },
          { $set: { expiresAt: term.swapDeadline } },
          { session },
        );
      }
    });
  } finally {
    await session.endSession();
  }
  return term;
}

/** The term that should be current at `now`: the one that started most recently, else the next one to start. */
export async function termThatShouldBeCurrent(now = new Date()) {
  return (await AcademicTerm.findOne({ termStart: { $lte: now } }).sort({ termStart: -1 }))
    || AcademicTerm.findOne().sort({ termStart: 1 });
}

/**
 * Req 16/17: the current term changes by itself when the next term starts (terms never overlap, so
 * "started most recently" is always one term). When it changes, the flag moves and every student's
 * workflow moves to the new term, in one transaction. Runs when the server starts, every few minutes,
 * and after a term is created or edited. Returns the current term.
 */
export async function syncCurrentTerm(now = new Date()) {
  const target = await termThatShouldBeCurrent(now);
  if (!target || target.isCurrent) return target;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await AcademicTerm.updateMany({ _id: { $ne: target._id }, isCurrent: true }, { $set: { isCurrent: false } }, { session });
      await AcademicTerm.updateOne({ _id: target._id }, { $set: { isCurrent: true } }, { session });
      await WorkflowService.moveToTerm(target._id, session);
    });
  } finally {
    await session.endSession();
  }
  console.log(`Current academic term is now ${target.name}`);
  return AcademicTerm.findById(target._id);
}
