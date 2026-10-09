/**
 * Seats in lecture, tutorial and lab sections: Req 30 (assign to a group), and later 37 (swap),
 * 48 (approved slot change) and 76-78 (assign, change or remove a slot).
 *
 * Every change goes through adjustSeats(), so assignedCount is never read, changed and written back,
 * and two users can never take the same last seat (see models/Section.js). Typical use:
 *   const deltas = addSeatDeltas(new Map(), oldSectionIds, newSectionIds); // per student moved
 *   await adjustSeats(deltas, session);                                     // inside a transaction
 */
import { Section } from '../models/index.js';
import httpError from '../utils/httpError.js';
import { minutesToHHmm } from '../models/_shared.js';

/**
 * Adds one student's move from the sections `fromIds` to `toIds` to `deltas` (Map sectionId -> change).
 * A section in both lists (e.g. a lecture shared by two groups) keeps its seat untouched.
 */
export function addSeatDeltas(deltas, fromIds = [], toIds = []) {
  const from = new Set(fromIds.filter(Boolean).map(String));
  const to = new Set(toIds.filter(Boolean).map(String));
  from.forEach((id) => { if (!to.has(id)) deltas.set(id, (deltas.get(id) || 0) - 1); });
  to.forEach((id) => { if (!from.has(id)) deltas.set(id, (deltas.get(id) || 0) + 1); });
  return deltas;
}

async function noSeatsError(id, wanted, session) {
  const section = await Section.findById(id).populate('course', 'code').session(session).lean();
  if (!section) return httpError(404, 'One of the sections no longer exists');
  const name = `${section.course?.code || ''} ${section.label || `${section.type} ${section.groupNumber}`}`.trim();
  const left = Math.max(0, section.capacity - section.assignedCount);
  const when = section.meetings?.[0] ? ` (${section.meetings[0].day} ${minutesToHHmm(section.meetings[0].startMinute)})` : '';
  return httpError(409, `${name}${when} needs ${wanted} more seat${wanted === 1 ? '' : 's'} but only ${left} ${left === 1 ? 'is' : 'are'} left`);
}

/**
 * Applies every seat change in `deltas`. Run it inside a transaction: when one section is full
 * it throws 409 and the transaction undoes the sections already changed.
 * Taking seats is guarded by capacity; giving seats back never goes below zero.
 */
export async function adjustSeats(deltas, session) {
  // eslint-disable-next-line no-restricted-syntax
  for (const [id, delta] of deltas) {
    if (delta > 0) {
      // eslint-disable-next-line no-await-in-loop
      const { modifiedCount } = await Section.updateOne(
        { _id: id, $expr: { $lte: [{ $add: ['$assignedCount', delta] }, '$capacity'] } },
        { $inc: { assignedCount: delta } },
        { session },
      );
      // eslint-disable-next-line no-await-in-loop
      if (!modifiedCount) throw await noSeatsError(id, delta, session);
    } else if (delta < 0) {
      // eslint-disable-next-line no-await-in-loop
      const { modifiedCount } = await Section.updateOne(
        { _id: id, assignedCount: { $gte: -delta } },
        { $inc: { assignedCount: delta } },
        { session },
      );
      // The counter was already lower than expected (e.g. edited by hand): settle at zero.
      // eslint-disable-next-line no-await-in-loop
      if (!modifiedCount) await Section.updateOne({ _id: id }, { $set: { assignedCount: 0 } }, { session });
    }
  }
}
