import mongoose from 'mongoose';
import { AcademicTerm, CourseOffering, Section } from '../models/index.js';
import httpError from '../utils/httpError.js';
import { buildOfferingCopies, flagCopiedConflicts, summarizeOfferingPreview } from './offeringDuplicationRules.js';

function validateTerms({ sourceTerm, targetTerm } = {}) {
  if (![sourceTerm, targetTerm].every((id) => typeof id === 'string' && /^[a-f\d]{24}$/i.test(id))) {
    throw httpError(400, 'Choose valid source and target academic terms');
  }
  if (sourceTerm === targetTerm) throw httpError(400, 'Source and target terms must be different');
}

async function prepareCopies({ sourceTerm, targetTerm }, staff, session = null) {
  const source = await AcademicTerm.findById(sourceTerm).session(session).lean();
  const target = await AcademicTerm.findById(targetTerm).session(session).lean();
  if (!source || !target) throw httpError(404, 'Academic term not found');
  if (source.termStart >= target.termStart) throw httpError(400, 'Choose a source term earlier than the target term');
  if (target.termEnd < new Date()) throw httpError(409, 'The target academic term has ended');

  const originals = await CourseOffering.find({ term: sourceTerm }).session(session).lean();
  const existing = await CourseOffering.find({ term: targetTerm }).session(session).lean();
  const sections = await Section.find({ offering: { $in: originals.map((o) => o._id) } }).session(session).lean();
  const existingSections = await Section.find({ term: targetTerm }).session(session).lean();
  const copies = buildOfferingCopies(originals, sections, existing, target._id, staff._id);
  flagCopiedConflicts(copies, existingSections, existing);
  return { source, target, originals, sections, copies };
}

export async function previewDuplicateOfferings(body, staff) {
  validateTerms(body ?? {});
  const { source, target, originals, sections, copies } = await prepareCopies(body, staff);
  return {
    sourceTerm: { id: source._id, name: source.name },
    targetTerm: { id: target._id, name: target.name },
    ...summarizeOfferingPreview(originals, sections, copies),
  };
}

export async function duplicateOfferings(body, staff) {
  validateTerms(body ?? {});
  try {
    return await mongoose.connection.transaction(async (session) => {
      // Re-read inside the transaction: a preview is advisory, never write authority.
      const { source, target, copies } = await prepareCopies(body, staff, session);
      if (copies.offerings.length) {
        await CourseOffering.insertMany(copies.offerings, { session });
        if (copies.sections.length) await Section.insertMany(copies.sections, { session });
      }
      return {
        sourceTerm: { id: source._id, name: source.name }, targetTerm: { id: target._id, name: target.name },
        copied: copies.offerings.map((o) => ({ id: o._id, courseCode: o.courseCode, conflicts: o.conflictFlags })),
        skipped: copies.skipped,
        message: `${copies.offerings.length} offering${copies.offerings.length === 1 ? '' : 's'} copied as drafts; ${copies.skipped.length} existing offering${copies.skipped.length === 1 ? '' : 's'} skipped. Review the drafts before publishing.`,
      };
    });
  } catch (error) {
    // A competing import/create may win a unique course/term index during the transaction.
    if (error.code === 11000) throw httpError(409, 'The target offerings changed. Nothing was copied; retry to skip the new offerings.');
    throw error;
  }
}
