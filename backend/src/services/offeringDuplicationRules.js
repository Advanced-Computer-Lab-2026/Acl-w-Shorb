import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { effectiveInstructor, findResourceConflicts, sectionLabel } from './courseOfferingRules.js';

const pick = (value, fields) => Object.fromEntries(fields.filter((key) => value?.[key] !== undefined).map((key) => [key, value[key]]));
const instructor = (value) => pick(value, ['instructorId', 'kind', 'user', 'fullName', 'email']);

// Explicit allowlists keep enrolment, publication and audit data out of the copies.
export function buildOfferingCopies(source, sections, existing, targetTerm, staffId) {
  const occupied = new Set(existing.map((o) => String(o.course)));
  const skipped = source.filter((o) => occupied.has(String(o.course))).map((o) => ({ courseCode: o.courseCode, reason: 'Already offered in the target term' }));
  const offerings = source.filter((o) => !occupied.has(String(o.course))).map((o) => ({
    _id: new mongoose.Types.ObjectId(), term: targetTerm, course: o.course, courseCode: o.courseCode,
    instructors: (o.instructors || []).map(instructor),
    eligibleGroups: (o.eligibleGroups || []).map((g) => pick(g, ['major', 'semester'])),
    status: E.PUBLICATION_STATUS.DRAFT, duplicatedFrom: o._id, createdBy: staffId, updatedBy: staffId,
  }));
  const bySource = new Map(offerings.map((o) => [String(o.duplicatedFrom), o]));
  const copies = sections.filter((s) => bySource.has(String(s.offering))).map((s) => ({
    ...pick(s, ['type', 'groupNumber', 'label', 'major', 'semester', 'studyGroup', 'capacity']),
    _id: new mongoose.Types.ObjectId(), offering: bySource.get(String(s.offering))._id,
    term: targetTerm, course: s.course, assignedCount: 0,
    instructor: instructor(s.instructor),
    meetings: (s.meetings || []).map((m) => pick(m, ['day', 'startMinute', 'endMinute', 'room'])),
  }));
  return { offerings, sections: copies, skipped };
}

export function flagCopiedConflicts(copies, existingSections, existingOfferings) {
  const offerings = new Map([...existingOfferings, ...copies.offerings].map((o) => [String(o._id), o]));
  const slot = (s) => {
    const o = offerings.get(String(s.offering));
    return { id: s._id, label: sectionLabel(s, o?.courseCode), meetings: s.meetings, instructor: effectiveInstructor(s, o?.instructors || []) };
  };
  const conflicts = findResourceConflicts(copies.sections.map(slot), existingSections.map(slot));
  for (const o of copies.offerings) {
    const own = new Set(copies.sections.filter((s) => String(s.offering) === String(o._id)).map((s) => String(s._id)));
    o.conflictFlags = conflicts.filter((c) => own.has(String(c.section)) || own.has(String(c.conflictingSection)))
      .map((c) => own.has(String(c.section)) ? c : { ...c, section: c.conflictingSection, conflictingSection: c.section });
  }
  return conflicts;
}

export function summarizeOfferingPreview(originals, sections, copies) {
  const bySource = new Map(copies.offerings.map((o) => [String(o.duplicatedFrom), o]));
  const offerings = originals.map((original) => {
    const copy = bySource.get(String(original._id));
    const ownSections = sections.filter((s) => String(s.offering) === String(original._id));
    const conflicts = copy?.conflictFlags || [];
    return {
      sourceOfferingId: original._id,
      courseCode: original.courseCode,
      sectionCount: ownSections.length,
      totalCapacity: ownSections.reduce((sum, s) => sum + (s.capacity || 0), 0),
      outcome: !copy ? 'skipped' : conflicts.length ? 'conflict' : 'ready',
      conflicts,
    };
  });
  return {
    offerings,
    counts: {
      total: offerings.length,
      ready: offerings.filter((o) => o.outcome === 'ready').length,
      conflicts: offerings.filter((o) => o.outcome === 'conflict').length,
      skipped: offerings.filter((o) => o.outcome === 'skipped').length,
    },
  };
}
