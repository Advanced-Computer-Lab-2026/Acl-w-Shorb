/**
 * Course offerings and their lecture / tutorial / lab slots (Sections): Reqs 22, 23, 25, 26, 27.
 * Pure checks live in courseOfferingRules.js; this file loads data, enforces the rules and writes.
 *
 * Invariants kept here (later features rely on them):
 *   - A new offering is always an unpublished draft; only publish/unpublish change status (Req 27).
 *   - A published offering has at least one slot for every component its course needs (Req 27, 79).
 *   - No two slots in a term share a room or an instructor at the same time (Req 22, 25).
 *   - assignedCount is never written here except by the conditional filters below, and a slot with
 *     assigned students, or used by a schedule / template / pending slot-change, is never deleted (Req 26).
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  AcademicTerm, Course, CourseOffering, Instructor, Schedule, ScheduleGroup, Section, SlotChangeRequest,
} from '../models/index.js';
import httpError from '../utils/httpError.js';
import { minutesToHHmm } from '../models/_shared.js';
import { describeMeetings } from '../utils/timetable.js';
import {
  parseMeetings, parseCapacity, parseSectionType, parseGroupNumber, normalizeEligibleGroups,
  missingComponents, nextGroupNumbers, findResourceConflicts, findTimetableClashes,
  sectionLabel, sortSections, effectiveInstructor, meetingCountProblem, instructorKey, isTermEnded,
  normalizeEmail, matchInstructor, instructorProblems, instructorKindFor, instructorKindProblem, tutorialOnlyProblem,
  parseStudyGroupTag, slotNumberKey, tutorialGroupProblem, isEligibleCohort, taggableCohorts, STUDY_GROUP_FIELDS,
  slotsLosingTheirInstructor,
} from './courseOfferingRules.js';

const COURSE_FIELDS = 'code name creditHours contactHours courseType discipline offeringSeasons placements isArchived';
const SECTION_REF_PATHS = E.values(E.COMPONENT_TYPES); // items.sections.<type> / entries.sections.<type>
const LIVE_ITEM = { $ne: E.SCHEDULE_ITEM_STATES.REVOKED };
const MAX_LISTED = 5; // how many students / templates an error message names before "and N more"
const BULK_BATCH = 10; // offerings checked at once by bulk publish / unpublish

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const idOf = (v) => String(v?._id ?? v);

function namesList(names) {
  const shown = names.slice(0, MAX_LISTED).join(', ');
  return names.length > MAX_LISTED ? `${shown} and ${names.length - MAX_LISTED} more` : shown;
}

/* ------------------------------------------------------------------ */
/* Serialization                                                       */
/* ------------------------------------------------------------------ */

/** Slot as sent to the client, with HH:mm times and the computed remaining capacity (Req 22). */
export function serializeSection(section) {
  const s = section.toJSON ? section.toJSON() : { ...section };
  return {
    ...s,
    meetings: (s.meetings || []).map((m) => ({
      ...m, startTime: minutesToHHmm(m.startMinute), endTime: minutesToHHmm(m.endMinute),
    })),
    remainingCapacity: Math.max(0, (s.capacity || 0) - (s.assignedCount || 0)),
  };
}

/* ------------------------------------------------------------------ */
/* Loading + input helpers                                             */
/* ------------------------------------------------------------------ */

async function loadTerm(termId) {
  if (!termId) throw httpError(400, 'Academic term is required');
  if (!mongoose.isValidObjectId(termId)) throw httpError(400, 'Invalid academic term');
  const term = await AcademicTerm.findById(termId);
  if (!term) throw httpError(404, 'Academic term not found');
  return term;
}

async function loadCourse({ course, courseCode }) {
  let doc = null;
  if (course) {
    if (!mongoose.isValidObjectId(course)) throw httpError(400, 'Invalid course');
    doc = await Course.findById(course).select(COURSE_FIELDS);
  } else if (courseCode) {
    doc = await Course.findOne({ code: String(courseCode).trim() }).select(COURSE_FIELDS);
  } else {
    throw httpError(400, 'Course is required');
  }
  if (!doc) throw httpError(404, 'Course not found in the catalogue');
  return doc;
}

async function loadOffering(offeringId) {
  if (!mongoose.isValidObjectId(offeringId)) throw httpError(400, 'Invalid course offering');
  const offering = await CourseOffering.findById(offeringId).populate('course', COURSE_FIELDS);
  if (!offering) throw httpError(404, 'Course offering not found');
  return offering;
}

/** Ended terms are read-only: no create, update, delete, publish or unpublish (Reqs 22, 25–27). */
function assertTermOpen(term) {
  if (isTermEnded(term)) throw httpError(409, `${term.name} has ended; its course offerings can no longer be changed`);
}

/** loadOffering() for any change: also refuses offerings of an ended term. offering.term stays an id. */
async function loadEditableOffering(offeringId) {
  const offering = await loadOffering(offeringId);
  const term = await AcademicTerm.findById(offering.term).select('name termEnd');
  if (term) assertTermOpen(term);
  return offering;
}

async function loadSection(offering, sectionId) {
  if (!mongoose.isValidObjectId(sectionId)) throw httpError(400, 'Invalid slot');
  const section = await Section.findOne({ _id: sectionId, offering: offering._id });
  if (!section) throw httpError(404, 'Slot not found in this course offering');
  return section;
}

/**
 * Catalogue rules every offering must satisfy (Req 22, 27): active course, offered in the term's season,
 * and English / German courses listed with tutorial hours only.
 */
function catalogueProblems(course, term) {
  const problems = [];
  if (course.isArchived) problems.push(`${course.code} is archived in the course catalogue`);
  if (!(course.offeringSeasons || []).includes(term.season)) {
    problems.push(`${course.code} is not offered in ${term.season} (catalogue seasons: ${(course.offeringSeasons || []).join(', ') || 'none'})`);
  }
  const tutorialOnly = tutorialOnlyProblem(course);
  if (tutorialOnly) problems.push(tutorialOnly);
  return problems;
}

// Req 22, 25: instructors are the active doctors and TAs of the Instructor collection. They are not
// user accounts (they cannot log in); their only purpose is to be assigned to slots.
const INSTRUCTOR_FIELDS = 'fullName email kind department';
const KIND_NAMES = { doctor: 'doctor', ta: 'TA' };

/** Req 22, 25: the doctors and TAs an Administrator can pick as instructors, doctors first, by name. */
export async function listInstructorAccounts() {
  return Instructor.find({ isActive: true }).select(INSTRUCTOR_FIELDS).sort({ kind: 1, fullName: 1 }).lean();
}

/** An Instructor document as stored on an offering or slot. */
const instructorRef = (doc) => ({ instructorId: doc._id, kind: doc.kind, fullName: doc.fullName, email: doc.email });

/**
 * Offering instructors (Req 22, 25): [{ instructorId } | { email }] -> [{ instructorId, kind, fullName, email }].
 * Every entry must be an active doctor or TA; the same person listed twice is kept once.
 */
async function resolveOfferingInstructors(raw) {
  if (!Array.isArray(raw)) throw httpError(400, 'Instructors must be a list');
  const refs = raw.map((item, i) => {
    const what = item?.fullName || item?.email || item?.instructorId || `Instructor ${i + 1}`;
    if (item?.instructorId) {
      if (!mongoose.isValidObjectId(item.instructorId)) throw httpError(400, `${what} is not a valid doctor or TA`);
      return { what, id: String(item.instructorId) };
    }
    const email = normalizeEmail(item?.email);
    if (!email) throw httpError(400, `${what} is not a doctor or TA; choose instructors from the list of doctors and TAs`);
    return { what, email };
  });

  const found = refs.length ? await Instructor.find({
    $or: [{ _id: { $in: refs.filter((r) => r.id).map((r) => r.id) } }, { email: { $in: refs.filter((r) => r.email).map((r) => r.email) } }],
  }).select(`${INSTRUCTOR_FIELDS} isActive`).lean() : [];

  const result = new Map();
  refs.forEach((ref) => {
    const doc = found.find((d) => (ref.id ? idOf(d._id) === ref.id : d.email === ref.email));
    if (!doc) throw httpError(400, `${ref.what} is not an existing doctor or TA; only doctors and TAs can be instructors`);
    if (!doc.isActive) throw httpError(400, `${doc.fullName} is no longer an active ${KIND_NAMES[doc.kind]}`);
    result.set(idOf(doc._id), instructorRef(doc));
  });
  return [...result.values()];
}

/**
 * Slot instructor (Req 25): required, must be one of the offering's instructors, and of the right kind:
 * a doctor for a lecture, a TA for a tutorial or lab. Given as { instructorId } or { email }
 * (or { fullName } when that is unambiguous).
 */
export function resolveSectionInstructor(raw, offeringInstructors, type) {
  const needed = KIND_NAMES[instructorKindFor(type)];
  if (!instructorKey(raw)) {
    throw httpError(400, offeringInstructors?.some((i) => i.kind === instructorKindFor(type))
      ? `Instructor is required: choose one of the offering's ${needed}s`
      : `Instructor is required: add a ${needed} to the offering first`);
  }
  const match = matchInstructor(offeringInstructors, raw);
  if (!match) {
    const who = raw.fullName || raw.email || 'This instructor';
    throw httpError(400, `${who} is not one of this offering's instructors; add them to the offering first`);
  }
  if (!match.instructorId) throw httpError(400, `${match.fullName} is not a doctor or TA; choose one of the offering's ${needed}s`);
  const kindProblem = instructorKindProblem(type, match);
  if (kindProblem) throw httpError(400, kindProblem);
  // Fields read one by one: `match` may be a Mongoose subdocument, whose fields a `{ ...match }` spread drops.
  return instructorRef({
    _id: match.instructorId, kind: match.kind, fullName: match.fullName, email: normalizeEmail(match.email) || undefined,
  });
}

/**
 * Validates one slot payload for creation. groupNumber may stay undefined (assigned later).
 * The optional study-group tag { major, semester, studyGroup } must name one of the offering's eligible groups.
 */
async function parseNewSection(raw, offeringInstructors, index, eligibleGroups = []) {
  const where = index === undefined ? '' : `Slot ${index + 1}: `;
  try {
    const type = parseSectionType(raw?.type);
    return {
      type,
      groupNumber: parseGroupNumber(raw?.groupNumber),
      label: raw?.label ? String(raw.label).trim() : undefined,
      meetings: parseMeetings(raw?.meetings),
      instructor: resolveSectionInstructor(raw?.instructor, offeringInstructors, type),
      capacity: parseCapacity(raw?.capacity),
      ...(parseStudyGroupTag(raw, eligibleGroups) || {}),
    };
  } catch (err) {
    if (where && err.status === 400) err.message = `${where}${err.message}`;
    throw err;
  }
}

/**
 * Gives new slots without a group number the next free one, and rejects duplicates (Req 22).
 * Numbers count per type, and per cohort for slots tagged with a study group (slotNumberKey).
 */
function assignGroupNumbers(newSections, existingSections, courseCode) {
  const taken = new Set(existingSections.map((s) => `${slotNumberKey(s)}:${s.groupNumber}`));
  newSections.forEach((s) => {
    if (s.groupNumber === undefined) return;
    const key = `${slotNumberKey(s)}:${s.groupNumber}`;
    if (taken.has(key)) throw httpError(409, `${courseCode} already has ${sectionLabel(s)}`);
    taken.add(key);
  });
  const numbered = [...existingSections, ...newSections.filter((s) => s.groupNumber !== undefined)];
  newSections.forEach((s) => {
    if (s.groupNumber !== undefined) return;
    const next = nextGroupNumbers(numbered.filter((o) => slotNumberKey(o) === slotNumberKey(s)));
    s.groupNumber = next[s.type];
    numbered.push(s);
  });
}

/**
 * Reqs 28-30: Tut N / Lab N of a cohort must be in one study group in every course of the term.
 * `slots` are the new or changed slots (with _id when changed). Throws 409 listing every problem.
 */
async function assertTutorialGroups(termId, slots) {
  const tagged = slots.filter((s) => s.major && s.type !== E.COMPONENT_TYPES.LECTURE);
  if (!tagged.length) return;
  const others = await Section.find({
    term: termId,
    type: { $ne: E.COMPONENT_TYPES.LECTURE },
    $or: tagged.map((s) => ({ major: s.major, semester: s.semester, groupNumber: s.groupNumber })),
  }).select('type groupNumber major semester studyGroup').populate('course', 'code').lean();
  const withCodes = others.map((o) => ({ ...o, courseCode: o.course?.code }));
  const problems = [];
  tagged.forEach((s, i) => {
    // New slots are compared with each other too (their _id may be missing).
    const batch = tagged.filter((_, j) => j !== i).map((o) => ({ ...o, _id: o._id || `new-${i}` }));
    const problem = tutorialGroupProblem(s, [...withCodes, ...batch]);
    if (problem && !problems.includes(problem)) problems.push(problem);
  });
  if (problems.length) throw httpError(409, problems.join('; '), problems);
}

/* ------------------------------------------------------------------ */
/* Conflict + usage checks                                             */
/* ------------------------------------------------------------------ */

/** A slot as { id, label, meetings, instructor } for clash checks; instructor = who effectively teaches it. */
function toSlot(section, courseCode, offeringInstructors) {
  return {
    id: section._id,
    label: sectionLabel(section, courseCode),
    meetings: section.meetings,
    instructor: effectiveInstructor(section, offeringInstructors),
  };
}

/** Other slots of the term for clash checks. */
async function termSlots(termId, { excludeOffering } = {}) {
  const filter = { term: termId };
  if (excludeOffering) filter.offering = { $ne: excludeOffering };
  const sections = await Section.find(filter).populate('course', 'code').populate('offering', 'instructors').lean();
  return sections.map((s) => ({ ...toSlot(s, s.course?.code, s.offering?.instructors), offeringId: s.offering?._id }));
}

/* ------------------------------------------------------------------ */
/* Req 24: duplicate offerings                                         */
/* ------------------------------------------------------------------ */

export function assertDuplicationTerms(source, target) {
  if (String(source._id) === String(target._id)) {
    throw httpError(400, 'Source and target terms must be different');
  }
  if (!E.values(E.SEASONS).includes(source.season)) {
    throw httpError(400, 'The source term must be Winter, Spring or Summer');
  }
  if (new Date(source.termStart) >= new Date(target.termStart)) {
    throw httpError(400, 'The source term must be earlier than the target term');
  }
  assertTermOpen(target);
}

function duplicationCourseSummary(offering, sections, duplicate, conflicts = []) {
  const capacity = sections.reduce((sum, section) => sum + (section.capacity || 0), 0);
  return {
    sourceOfferingId: offering._id,
    courseCode: offering.courseCode,
    courseName: offering.course?.name || offering.courseCode,
    instructors: offering.instructors.map((instructor) => ({
      fullName: instructor.fullName,
      email: instructor.email,
      kind: instructor.kind,
    })),
    eligibleGroups: offering.eligibleGroups,
    sectionCount: sections.length,
    totalCapacity: capacity,
    outcome: duplicate ? 'skipped' : conflicts.length ? 'conflict' : 'ready',
    conflicts,
  };
}

async function loadDuplicationContext(sourceTermId, targetTermId) {
  const [source, target] = await Promise.all([
    loadTerm(sourceTermId),
    loadTerm(targetTermId),
  ]);
  assertDuplicationTerms(source, target);

  const [sourceOfferings, targetOfferings] = await Promise.all([
    CourseOffering.find({ term: source._id }).populate('course', COURSE_FIELDS).lean(),
    CourseOffering.find({ term: target._id }).select('course courseCode').lean(),
  ]);
  const sourceIds = sourceOfferings.map((offering) => offering._id);
  const [sourceSections, targetSections] = await Promise.all([
    sourceIds.length ? Section.find({ offering: { $in: sourceIds } }).lean() : [],
    Section.find({ term: target._id }).populate('course', 'code').populate('offering', 'instructors').lean(),
  ]);
  const sectionsByOffering = new Map();
  sourceSections.forEach((section) => {
    const key = idOf(section.offering);
    const list = sectionsByOffering.get(key) || [];
    list.push(section);
    sectionsByOffering.set(key, list);
  });
  const existingCourses = new Set(targetOfferings.map((offering) => idOf(offering.course)));
  const targetSlots = targetSections.map((section) => ({
    ...toSlot(section, section.course?.code, section.offering?.instructors),
    offeringId: section.offering?._id,
  }));

  return {
    source,
    target,
    sourceOfferings,
    sectionsByOffering,
    existingCourses,
    targetSlots,
  };
}

function duplicationPreviewFromContext(context) {
  const candidates = context.sourceOfferings
    .filter((offering) => !context.existingCourses.has(idOf(offering.course)))
    .flatMap((offering) => (context.sectionsByOffering.get(idOf(offering._id)) || [])
      .map((section) => ({
        ...toSlot(section, offering.courseCode, offering.instructors),
        offeringId: offering._id,
      })));
  const conflicts = findResourceConflicts(candidates, context.targetSlots);
  const conflictsByOffering = new Map();
  conflicts.forEach((conflict) => {
    const sourceSection = candidates.find((candidate) => String(candidate.id) === String(conflict.section));
    const conflictingSection = [...context.targetSlots, ...candidates]
      .find((candidate) => String(candidate.id) === String(conflict.conflictingSection));
    const key = sourceSection?.offeringId ? idOf(sourceSection.offeringId) : null;
    if (!key) return;
    const list = conflictsByOffering.get(key) || [];
    list.push({
      type: conflict.type,
      section: conflict.section,
      conflictingSection: conflict.conflictingSection,
      message: conflict.message,
      conflictingOfferingId: conflictingSection?.offeringId || null,
    });
    conflictsByOffering.set(key, list);
    const otherKey = conflictingSection?.offeringId ? idOf(conflictingSection.offeringId) : null;
    if (otherKey && otherKey !== key && candidates.includes(conflictingSection)) {
      const otherConflicts = conflictsByOffering.get(otherKey) || [];
      otherConflicts.push({
        type: conflict.type,
        section: conflict.conflictingSection,
        conflictingSection: conflict.section,
        message: conflict.message,
        conflictingOfferingId: sourceSection.offeringId,
      });
      conflictsByOffering.set(otherKey, otherConflicts);
    }
  });

  const offerings = context.sourceOfferings.map((offering) => {
    const sourceSections = context.sectionsByOffering.get(idOf(offering._id)) || [];
    const duplicate = context.existingCourses.has(idOf(offering.course));
    return duplicationCourseSummary(offering, sourceSections, duplicate, conflictsByOffering.get(idOf(offering._id)) || []);
  });
  return {
    sourceTerm: {
      _id: context.source._id,
      name: context.source.name,
      academicYear: context.source.academicYear,
      season: context.source.season,
    },
    targetTerm: {
      _id: context.target._id,
      name: context.target.name,
      academicYear: context.target.academicYear,
      season: context.target.season,
    },
    counts: {
      total: offerings.length,
      ready: offerings.filter((offering) => offering.outcome === 'ready').length,
      conflicts: offerings.filter((offering) => offering.outcome === 'conflict').length,
      skipped: offerings.filter((offering) => offering.outcome === 'skipped').length,
    },
    offerings,
  };
}

export async function previewDuplicateOfferings({ sourceTerm, targetTerm }) {
  if (!sourceTerm || !targetTerm) throw httpError(400, 'Source and target terms are required');
  return duplicationPreviewFromContext(await loadDuplicationContext(sourceTerm, targetTerm));
}

function copiedSectionData(section, offeringId, termId) {
  const data = section.toObject ? section.toObject() : section;
  return {
    offering: offeringId,
    term: termId,
    course: data.course,
    type: data.type,
    groupNumber: data.groupNumber,
    label: data.label,
    major: data.major,
    semester: data.semester,
    studyGroup: data.studyGroup,
    meetings: data.meetings,
    instructor: data.instructor,
    capacity: data.capacity,
    assignedCount: 0,
  };
}

function conflictFlagFor(conflict, sectionId, conflictingSectionId) {
  return {
    type: conflict.type,
    section: sectionId,
    conflictingSection: conflictingSectionId,
    message: conflict.message,
    resolved: false,
  };
}

async function copyInTransaction(copy) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await mongoose.connection.transaction(copy);
    } catch (error) {
      if (error.code !== 11000 || !error.keyPattern?.term || !error.keyPattern?.course) throw error;
    }
  }
  throw httpError(409, 'The target offerings changed during the copy. Review the target term and try again.');
}

export async function duplicateOfferings({ sourceTerm, targetTerm }, user) {
  if (!sourceTerm || !targetTerm) throw httpError(400, 'Source and target terms are required');
  const context = await loadDuplicationContext(sourceTerm, targetTerm);

  const result = await copyInTransaction(async (session) => {
    const copied = [];
    const skipped = [];
    const currentTargetOfferings = await CourseOffering.find({ term: context.target._id })
      .select('course courseCode').session(session).lean();
    const existingCourses = new Set(currentTargetOfferings.map((offering) => idOf(offering.course)));
    const created = [];

    // The unique (term, course) index remains the final concurrency guard. A duplicate found
    // during this transaction is reported as skipped rather than overwriting the target.
    // eslint-disable-next-line no-restricted-syntax
    for (const sourceOffering of context.sourceOfferings) {
      if (existingCourses.has(idOf(sourceOffering.course))) {
        skipped.push({ sourceOfferingId: sourceOffering._id, courseCode: sourceOffering.courseCode });
        continue;
      }
      const offering = await new CourseOffering({
        term: context.target._id,
        course: idOf(sourceOffering.course),
        courseCode: sourceOffering.courseCode,
        instructors: sourceOffering.instructors,
        eligibleGroups: sourceOffering.eligibleGroups,
        status: E.PUBLICATION_STATUS.DRAFT,
        duplicatedFrom: sourceOffering._id,
        createdBy: user?._id,
        updatedBy: user?._id,
      }).save({ session });
      const sourceSections = context.sectionsByOffering.get(idOf(sourceOffering._id)) || [];
      const sections = sourceSections.map((section) => copiedSectionData(section, offering._id, context.target._id));
      const createdSections = sections.length ? await Section.insertMany(sections, { session }) : [];
      created.push({ sourceOffering, offering, sourceSections, createdSections });
      existingCourses.add(idOf(sourceOffering.course));
    }

    const targetSections = await Section.find({ term: context.target._id })
      .populate('course', 'code').populate('offering', 'instructors').session(session).lean();
    const targetSlots = targetSections.map((section) => ({
      ...toSlot(section, section.course?.code, section.offering?.instructors),
      offeringId: section.offering?._id,
    }));
    const candidates = created.flatMap(({ offering, createdSections }) => createdSections
      .map((section) => ({
        ...toSlot(section, offering.courseCode, offering.instructors),
        offeringId: offering._id,
      })));
    const conflicts = findResourceConflicts(candidates, targetSlots);
    const createdById = new Map(created.map((item) => [idOf(item.offering._id), item]));

    for (const conflict of conflicts) {
      const sourceSection = candidates.find((candidate) => String(candidate.id) === String(conflict.section));
      const conflictingSection = [...targetSlots, ...candidates]
        .find((candidate) => String(candidate.id) === String(conflict.conflictingSection));
      const owner = sourceSection?.offeringId ? createdById.get(idOf(sourceSection.offeringId)) : null;
      if (!owner || !conflictingSection) continue;
      const ownerFlags = owner.flags || (owner.flags = []);
      ownerFlags.push(conflictFlagFor(conflict, conflict.section, conflict.conflictingSection));

      const conflictingOwner = conflictingSection.offeringId
        ? createdById.get(idOf(conflictingSection.offeringId))
        : null;
      if (conflictingOwner && idOf(conflictingOwner.offering._id) !== idOf(owner.offering._id)) {
        const reciprocal = {
          ...conflict,
          section: conflict.conflictingSection,
          conflictingSection: conflict.section,
          message: conflict.message,
        };
        (conflictingOwner.flags || (conflictingOwner.flags = []))
          .push(conflictFlagFor(reciprocal, reciprocal.section, reciprocal.conflictingSection));
      }
    }

    // eslint-disable-next-line no-restricted-syntax
    for (const item of created) {
      // eslint-disable-next-line no-await-in-loop
      await CourseOffering.updateOne(
        { _id: item.offering._id },
        { $set: { conflictFlags: item.flags || [], updatedBy: user?._id } },
        { session },
      );
      copied.push({
        offeringId: item.offering._id,
        courseCode: item.offering.courseCode,
        conflictCount: (item.flags || []).length,
      });
    }
    return { copied, skipped };
  });

  return {
    message: `Copied ${result.copied.length} course offering${result.copied.length === 1 ? '' : 's'} as unpublished drafts`,
    sourceTermId: context.source._id,
    targetTermId: context.target._id,
    copied: result.copied,
    skipped: result.skipped,
    counts: {
      copied: result.copied.length,
      skipped: result.skipped.length,
      conflicts: result.copied.filter((item) => item.conflictCount > 0).length,
    },
  };
}

/** Throws 400 when a slot's meeting count does not match its course (Req 22, curriculum "2 hours = 1 session"). */
function assertMeetingCounts(course, sections) {
  const problems = sections.map((s) => meetingCountProblem(course, s)).filter(Boolean);
  if (problems.length) throw httpError(400, problems.join('; '), problems);
}

/** Throws 409 listing every room / instructor double-booking the candidates would create. */
async function assertNoResourceConflicts(termId, candidates) {
  const conflicts = findResourceConflicts(candidates, await termSlots(termId));
  if (conflicts.length) {
    throw httpError(409, `Timetable conflict: ${conflicts.map((c) => c.message).join('; ')}`, conflicts);
  }
}

/**
 * Req 25: changing a slot's meetings must not create a clash in the timetable of any student
 * assigned to it, or of any standard schedule template (Req 28–30) that uses it.
 */
async function assertNoTimetableClashes(section, meetings) {
  const path = `sections.${section.type}`;
  const [schedules, templates] = await Promise.all([
    Schedule.find({ term: section.term, items: { $elemMatch: { [path]: section._id, state: LIVE_ITEM } } })
      .select('studentId items').lean(),
    ScheduleGroup.find({ term: section.term, [`entries.${path}`]: section._id })
      .select('major semester groupNumber label entries.sections entries.tutorialNumber').lean(),
  ]);
  if (!schedules.length && !templates.length) return;

  const otherIds = (slotSets) => slotSets.flatMap((sets) => SECTION_REF_PATHS.map((t) => sets?.[t]))
    .filter((id) => id && idOf(id) !== idOf(section._id));
  const scheduleSlots = schedules.map((s) => otherIds(s.items.filter((i) => i.state !== E.SCHEDULE_ITEM_STATES.REVOKED).map((i) => i.sections)));
  // A template has one timetable per tutorial (entry.tutorialNumber, Reqs 28-30): check each tutorial
  // that uses this slot on its own, since Tut 1 and Tut 2 of a group may meet at the same time.
  const timetables = templates.flatMap((t) => {
    const uses = (e) => SECTION_REF_PATHS.some((p) => idOf(e.sections?.[p]) === idOf(section._id));
    const tutorials = [...new Set(t.entries.filter(uses).map((e) => e.tutorialNumber ?? null))];
    return tutorials.map((n) => ({ template: t, tutorialNumber: n, entries: t.entries.filter((e) => (e.tutorialNumber ?? null) === n) }));
  });
  const templateSlots = timetables.map((tt) => otherIds(tt.entries.map((e) => e.sections)));

  const allIds = [...new Set([...scheduleSlots, ...templateSlots].flat().map(idOf))];
  const loaded = await Section.find({ _id: { $in: allIds } }).populate('course', 'code').lean();
  const byId = new Map(loaded.map((s) => [idOf(s._id), { label: sectionLabel(s, s.course?.code), meetings: s.meetings }]));
  const slotsFor = (ids) => ids.map((id) => byId.get(idOf(id))).filter(Boolean);

  const conflicts = [];
  schedules.forEach((s, i) => {
    const clashes = findTimetableClashes(meetings, slotsFor(scheduleSlots[i]));
    if (clashes.length) {
      conflicts.push({ type: 'student_schedule', studentId: s.studentId, message: `Student ${s.studentId} would clash with ${clashes.join(', ')}` });
    }
  });
  timetables.forEach(({ template: t, tutorialNumber }, i) => {
    const clashes = findTimetableClashes(meetings, slotsFor(templateSlots[i]));
    if (clashes.length) {
      const name = `${t.label || `${t.major} semester ${t.semester} group ${t.groupNumber}`}${tutorialNumber ? ` Tutorial ${tutorialNumber}` : ''}`;
      conflicts.push({ type: 'template', scheduleGroup: t._id, message: `Schedule template ${name} would clash with ${clashes.join(', ')}` });
    }
  });
  if (conflicts.length) {
    throw httpError(409, `Timetable conflict: ${conflicts.map((c) => c.message).join('; ')}`, conflicts);
  }
}

/**
 * What still uses these slots / this offering (Req 26, 27). Exported for later features.
 *   sectionIds:  slots to check
 *   offeringId:  also count schedule items / template entries pointing at the offering itself
 *   publishedTemplatesOnly: unpublishing only cares about templates students can be assigned from
 * Returns schedule references, matching template names, published template names, and usage counts.
 */
export async function findUsage({ sectionIds = [], offeringId, publishedTemplatesOnly = false }) {
  const sectionOr = SECTION_REF_PATHS.map((t) => ({ [`sections.${t}`]: { $in: sectionIds } }));
  const itemMatch = { state: LIVE_ITEM, $or: offeringId ? [...sectionOr, { offering: offeringId }] : sectionOr };
  const entryOr = SECTION_REF_PATHS.map((t) => ({ [`entries.sections.${t}`]: { $in: sectionIds } }));
  if (offeringId) entryOr.push({ 'entries.offering': offeringId });
  const templateFilter = { $or: entryOr };
  if (publishedTemplatesOnly) templateFilter.status = E.PUBLICATION_STATUS.PUBLISHED;

  const [schedules, templates, pendingSlotChanges, assigned] = await Promise.all([
    Schedule.find({ items: { $elemMatch: itemMatch } }).select('studentId state').lean(),
    ScheduleGroup.find(templateFilter).select('major semester groupNumber label status').lean(),
    SlotChangeRequest.countDocuments({
      status: E.SLOT_CHANGE_STATUS.PENDING,
      $or: [{ currentSection: { $in: sectionIds } }, { approvedSection: { $in: sectionIds } }],
    }),
    Section.aggregate([
      { $match: { _id: { $in: sectionIds.map((id) => new mongoose.Types.ObjectId(idOf(id))) } } },
      { $group: { _id: null, total: { $sum: '$assignedCount' } } },
    ]),
  ]);
  const templateName = (t) => t.label || `${t.major} semester ${t.semester} group ${t.groupNumber}`;
  return {
    schedules: schedules.map((s) => ({ studentId: s.studentId, state: s.state })),
    templates: templates.map(templateName),
    publishedTemplates: templates.filter((t) => t.status === E.PUBLICATION_STATUS.PUBLISHED).map(templateName),
    pendingSlotChanges,
    assignedStudents: assigned[0]?.total || 0,
  };
}

/** Human-readable reasons from findUsage(); empty when nothing blocks. */
function usageReasons(usage, { countAssigned = true, includeReferences = true } = {}) {
  const reasons = [];
  if (countAssigned && usage.assignedStudents) {
    reasons.push(`${usage.assignedStudents} student seat${usage.assignedStudents === 1 ? ' is' : 's are'} assigned; move or remove those students first`);
  }
  if (usage.schedules.length) {
    const references = includeReferences ? ` (${namesList(usage.schedules.map((s) => s.studentId))})` : '';
    reasons.push(`used by ${usage.schedules.length} student schedule${usage.schedules.length === 1 ? '' : 's'}${references}`);
  }
  if (usage.templates.length) {
    const references = includeReferences ? ` (${namesList(usage.templates)})` : '';
    reasons.push(`used by ${usage.templates.length} schedule template${usage.templates.length === 1 ? '' : 's'}${references}`);
  }
  if (usage.pendingSlotChanges) {
    reasons.push(`${usage.pendingSlotChanges} pending slot-change request${usage.pendingSlotChanges === 1 ? '' : 's'} refer${usage.pendingSlotChanges === 1 ? 's' : ''} to it`);
  }
  return reasons;
}

function unpublishUsage(usage, options) {
  const completed = usage.schedules.filter((s) => s.state !== E.SCHEDULE_STATES.DRAFT);
  const problems = usageReasons({ ...usage, schedules: completed }, { ...options, countAssigned: false });
  if (usage.assignedStudents && !completed.length) {
    problems.push(`${usage.assignedStudents} student seat${usage.assignedStudents === 1 ? ' is' : 's are'} still assigned`);
  }
  return { problems, draftSchedules: usage.schedules.length - completed.length };
}

/* ------------------------------------------------------------------ */
/* Req 23: view                                                        */
/* ------------------------------------------------------------------ */

/** Req 23: the academic terms an Administrator can pick from, newest first, flagging the current and ended ones. */
export async function listTerms() {
  const terms = await AcademicTerm.find().select('name academicYear season termStart termEnd isCurrent')
    .sort({ termStart: -1 }).lean();
  return { terms: terms.map((t) => ({ ...t, isEnded: isTermEnded(t) })) };
}

/** Seat and slot totals per offering, from one aggregation. */
async function sectionSummaries(offeringIds) {
  const rows = await Section.aggregate([
    { $match: { offering: { $in: offeringIds } } },
    {
      $group: {
        _id: { offering: '$offering', type: '$type' },
        count: { $sum: 1 },
        capacity: { $sum: '$capacity' },
        assigned: { $sum: '$assignedCount' },
      },
    },
  ]);
  const map = new Map();
  rows.forEach((r) => {
    const key = idOf(r._id.offering);
    const s = map.get(key) || { sectionCount: 0, slotCounts: { lecture: 0, tutorial: 0, lab: 0 }, totalCapacity: 0, assignedCount: 0 };
    s.sectionCount += r.count;
    s.slotCounts[r._id.type] = r.count;
    s.totalCapacity += r.capacity;
    s.assignedCount += r.assigned;
    map.set(key, s);
  });
  return map;
}

/**
 * Req 23: offerings of one term. Defaults to the current term.
 * Filters: status (draft | published), search (course code or name), major + semester (eligible groups;
 * an 'ALL' group matches every major).
 */
export async function listOfferings({ term: termId, status, search, major, semester } = {}) {
  let term;
  if (termId) term = await loadTerm(termId);
  else {
    term = await AcademicTerm.findOne({ isCurrent: true });
    if (!term) throw httpError(400, 'Choose an academic term (no term is marked as current)');
  }

  const filter = { term: term._id };
  if (status) {
    if (!E.values(E.PUBLICATION_STATUS).includes(status)) throw httpError(400, `Status must be one of ${E.values(E.PUBLICATION_STATUS).join(', ')}`);
    filter.status = status;
  }
  const text = typeof search === 'string' ? search.trim() : '';
  if (text) {
    const rx = new RegExp(escapeRegex(text), 'i');
    const courseIds = await Course.find({ $or: [{ code: rx }, { name: rx }] }).distinct('_id');
    filter.course = { $in: courseIds };
  }
  if (major || semester) {
    const match = {};
    if (major) match.major = { $in: [String(major).toUpperCase(), 'ALL'] };
    if (semester) {
      const n = Number(semester);
      if (!Number.isInteger(n)) throw httpError(400, 'Semester must be a whole number');
      match.semester = n;
    }
    filter.eligibleGroups = { $elemMatch: match };
  }

  const offerings = await CourseOffering.find(filter)
    .populate('course', COURSE_FIELDS)
    .sort({ courseCode: 1 });
  const summaries = await sectionSummaries(offerings.map((o) => o._id));

  return {
    term: { _id: term._id, name: term.name, academicYear: term.academicYear, season: term.season },
    offerings: offerings.map((o) => {
      const summary = summaries.get(idOf(o._id))
        || { sectionCount: 0, slotCounts: { lecture: 0, tutorial: 0, lab: 0 }, totalCapacity: 0, assignedCount: 0 };
      const types = Object.entries(summary.slotCounts).filter(([, n]) => n > 0).map(([t]) => ({ type: t }));
      return {
        ...o.toJSON(),
        summary: { ...summary, remainingCapacity: Math.max(0, summary.totalCapacity - summary.assignedCount) },
        missingComponents: missingComponents(o.course, types),
      };
    }),
  };
}

/**
 * Req 23: one offering with every slot, computed remaining capacities, missing components and any
 * live room / instructor conflicts (e.g. on copies made by duplication, Req 24).
 */
export async function getOfferingDetails(offeringId) {
  const offering = await loadOffering(offeringId);
  const termId = offering.term;
  const [, rawSections, others] = await Promise.all([
    offering.populate('term', 'name academicYear season termEnd'),
    Section.find({ offering: offering._id }),
    termSlots(termId, { excludeOffering: offering._id }),
  ]);
  const sections = sortSections(rawSections);
  const termEnded = isTermEnded(offering.term);
  const endedReasons = termEnded ? [`${offering.term.name} has ended`] : [];
  const usage = termEnded ? null : await findUsage({ sectionIds: sections.map((s) => s._id), offeringId: offering._id });
  const detailReasons = { includeReferences: false };

  const own = sections.map((s) => toSlot(s, offering.courseCode, offering.instructors));
  const conflicts = findResourceConflicts(own, others);
  const json = offering.toJSON();
  delete json.sections; // replaced below by the sorted, serialized list

  // Instructor clashes cannot be checked for a lecture group when nobody is known to teach it.
  // (Only older slots lack an instructor; every new or edited slot must name one.)
  const warnings = own
    .filter((slot, i) => sections[i].type === E.COMPONENT_TYPES.LECTURE && !instructorKey(slot.instructor))
    .map((slot) => `${slot.label} has no instructor of its own, so instructor clashes are not checked for it`);

  return {
    ...json,
    sections: sections.map(serializeSection),
    missingComponents: missingComponents(offering.course, sections),
    catalogueProblems: catalogueProblems(offering.course, offering.term),
    meetingProblems: sections.map((s) => meetingCountProblem(offering.course, s)).filter(Boolean),
    instructorProblems: instructorProblems(offering.courseCode, offering.instructors, sections),
    conflicts,
    warnings,
    taggableCohorts: taggableCohorts(offering.eligibleGroups), // Reqs 28-30: study-group tags on slots
    termEnded, // ended terms are read-only (see assertTermOpen)
    deleteBlockers: usage ? usageReasons(usage, detailReasons) : endedReasons,
    unpublishBlockers: offering.status === E.PUBLICATION_STATUS.PUBLISHED
      ? (usage ? unpublishUsage({ ...usage, templates: usage.publishedTemplates }, detailReasons).problems : endedReasons)
      : [],
  };
}

/* ------------------------------------------------------------------ */
/* Req 22: create                                                      */
/* ------------------------------------------------------------------ */

/**
 * Creates an offering (always an unpublished draft) with any slots given, in one transaction.
 * body: { term, course | courseCode, instructors?, eligibleGroups?, sections? }
 * eligibleGroups default to the course's catalogue placements (major + recommended semester).
 */
export async function createOffering(body, user) {
  const term = await loadTerm(body.term);
  assertTermOpen(term);
  const course = await loadCourse(body);
  const problems = catalogueProblems(course, term);
  if (problems.length) throw httpError(400, problems.join('; '), problems);

  if (await CourseOffering.exists({ term: term._id, course: course._id })) {
    throw httpError(409, `${course.code} already has an offering in ${term.name}`);
  }

  const instructors = await resolveOfferingInstructors(body.instructors ?? []);
  const eligibleGroups = normalizeEligibleGroups(body.eligibleGroups
    ?? (course.placements || []).map((p) => ({ major: p.major, semester: p.semester })));

  if (body.sections !== undefined && !Array.isArray(body.sections)) throw httpError(400, 'Slots must be a list');
  const newSections = [];
  // eslint-disable-next-line no-restricted-syntax
  for (const [i, raw] of (body.sections || []).entries()) newSections.push(await parseNewSection(raw, instructors, i, eligibleGroups)); // eslint-disable-line no-await-in-loop
  assignGroupNumbers(newSections, [], course.code);
  assertMeetingCounts(course, newSections);
  await assertNoResourceConflicts(term._id, newSections.map((s) => toSlot(s, course.code, instructors)));
  await assertTutorialGroups(term._id, newSections);

  let offeringId;
  await mongoose.connection.transaction(async (session) => {
    const [offering] = await CourseOffering.create([{
      term: term._id,
      course: course._id,
      courseCode: course.code,
      instructors,
      eligibleGroups,
      status: E.PUBLICATION_STATUS.DRAFT,
      createdBy: user._id,
      updatedBy: user._id,
    }], { session });
    offeringId = offering._id;
    if (newSections.length) {
      await Section.insertMany(
        newSections.map((s) => ({ ...s, offering: offering._id, term: term._id, course: course._id })),
        { session },
      );
    }
  }).catch((err) => {
    // Two Administrators created the same offering at once: the unique (term, course) index wins.
    if (err.code === 11000 && err.keyPattern?.course) throw httpError(409, `${course.code} already has an offering in ${term.name}`);
    throw err;
  });
  return getOfferingDetails(offeringId);
}

/** Two requests took the same group number at once (unique index): a clear 409 instead of a generic one. */
function rethrowGroupTaken(courseCode, section) {
  return (err) => {
    if (err.code === 11000 && err.keyPattern?.groupNumber) {
      throw httpError(409, `${courseCode} ${sectionLabel({ type: section.type, groupNumber: section.groupNumber })} was just added by another request; refresh and try again`);
    }
    throw err;
  };
}

/** Req 22: adds one lecture / tutorial / lab slot to an existing offering. */
export async function addSection(offeringId, body, user) {
  const offering = await loadEditableOffering(offeringId);
  const section = await parseNewSection(body, offering.instructors, undefined, offering.eligibleGroups);
  const existing = await Section.find({ offering: offering._id }).select('type groupNumber major semester').lean();
  assignGroupNumbers([section], existing, offering.courseCode);
  assertMeetingCounts(offering.course, [section]);
  await assertNoResourceConflicts(offering.term, [toSlot(section, offering.courseCode, offering.instructors)]);
  await assertTutorialGroups(offering.term, [section]);

  // No automatic retry with the next number: a double-click sends the same room and time twice, and the
  // unique (offering, type, groupNumber) index is what stops the second copy from double-booking the room.
  const created = await Section.create({ ...section, offering: offering._id, term: offering.term, course: offering.course._id })
    .catch(rethrowGroupTaken(offering.courseCode, section));
  await CourseOffering.updateOne({ _id: offering._id }, { $set: { updatedBy: user._id } });
  return serializeSection(created);
}

/* ------------------------------------------------------------------ */
/* Req 25: update                                                      */
/* ------------------------------------------------------------------ */

/**
 * Reqs 28-30: an eligible major + semester cannot be removed while slots of this offering are tagged
 * with it or a schedule template of that cohort uses the offering (the template would lose a course).
 */
async function assertCohortsStillCovered(offering, eligibleGroups) {
  const [tagged, templates] = await Promise.all([
    Section.find({ offering: offering._id, major: { $exists: true, $ne: null } }).select('type groupNumber major semester studyGroup label').lean(),
    ScheduleGroup.find({ 'entries.offering': offering._id }).select('major semester groupNumber label').lean(),
  ]);
  const lost = (x) => !isEligibleCohort(eligibleGroups, x.major, x.semester);
  const problems = [];
  const lostSlots = tagged.filter(lost);
  if (lostSlots.length) {
    problems.push(`slots are still tagged for ${[...new Set(lostSlots.map((x) => `${x.major} ${x.semester}`))].join(', ')} `
      + `(${namesList(sortSections(lostSlots).map((x) => sectionLabel(x)))}); untag or delete them first`);
  }
  const lostTemplates = templates.filter(lost);
  if (lostTemplates.length) {
    problems.push(`used by schedule template${lostTemplates.length === 1 ? '' : 's'} `
      + `${namesList(lostTemplates.map((t) => t.label || `${t.major} semester ${t.semester} group ${t.groupNumber}`))}`);
  }
  if (problems.length) throw httpError(409, `These eligible groups cannot be removed: ${problems.join('; ')}`, problems);
}

/**
 * Updates an offering's instructors and/or eligible groups. Term and course identify the offering
 * and cannot change; publication status changes only through publish / unpublish (Req 27).
 */
export async function updateOffering(offeringId, body, user) {
  const offering = await loadEditableOffering(offeringId);
  if (body.term !== undefined && idOf(body.term) !== idOf(offering.term)) throw httpError(400, 'The academic term of an offering cannot be changed');
  if ((body.course !== undefined && idOf(body.course) !== idOf(offering.course._id))
    || (body.courseCode !== undefined && String(body.courseCode).trim().toUpperCase() !== offering.courseCode.toUpperCase())) {
    throw httpError(400, 'The course of an offering cannot be changed; delete it and create a new offering');
  }
  if (body.status !== undefined && body.status !== offering.status) throw httpError(400, 'Use publish / unpublish to change the publication status');

  const set = { updatedBy: user._id };
  if (body.instructors !== undefined) {
    set.instructors = await resolveOfferingInstructors(body.instructors);
  }
  if (body.eligibleGroups !== undefined) set.eligibleGroups = normalizeEligibleGroups(body.eligibleGroups);
  if (Object.keys(set).length === 1) throw httpError(400, 'Nothing to update: send instructors and/or eligibleGroups');
  if (set.eligibleGroups) await assertCohortsStillCovered(offering, set.eligibleGroups);

  // Req 25: a slot's instructor must stay one of the offering's instructors. On a draft, removing someone can take
  // the slots they teach with them (removeTaughtSlots: true, after the Administrator confirmed it); on a published
  // offering, or without the flag, those slots must get another instructor first.
  let removed = [];
  if (set.instructors) {
    const sections = await Section.find({ offering: offering._id }).lean();
    const orphaned = slotsLosingTheirInstructor(sections, offering.instructors, set.instructors);
    if (orphaned.length) {
      const list = sortSections(orphaned).map((s) => `${sectionLabel(s)} (${s.instructor.fullName})`).join(', ');
      if (body.removeTaughtSlots !== true || offering.status !== E.PUBLICATION_STATUS.DRAFT) {
        throw httpError(409, `Still teaching slots of this offering: ${list}. Change those slots' instructor first`);
      }
      // Same rules as deleting each slot (Req 26): none may be used by a schedule or template, or have students.
      const reasons = usageReasons(await findUsage({ sectionIds: orphaned.map((s) => s._id) }));
      if (reasons.length) throw httpError(409, `${list} cannot be deleted: ${reasons.join('; ')}`, reasons);
      removed = sortSections(orphaned);
    }
    const removedIds = new Set(removed.map((s) => idOf(s._id)));
    const kept = sections.filter((s) => !removedIds.has(idOf(s._id)));
    // A new sole instructor becomes the lecturer of lecture groups without their own instructor (Req 25).
    await assertNoResourceConflicts(offering.term, kept.map((s) => toSlot(s, offering.courseCode, set.instructors)));
  }

  if (!removed.length) {
    await CourseOffering.updateOne({ _id: offering._id }, { $set: set }, { runValidators: true });
    return getOfferingDetails(offering._id);
  }

  // The slots and the new instructor list change together or not at all.
  await mongoose.connection.transaction(async (session) => {
    const ids = removed.map((s) => s._id);
    const { deletedCount } = await Section.deleteMany({ $and: [{ _id: { $in: ids } }, { assignedCount: 0 }] }, { session });
    if (deletedCount !== ids.length) throw httpError(409, 'A student was just assigned to one of those slots; nothing was changed');
    const { matchedCount } = await CourseOffering.updateOne(
      { _id: offering._id, status: E.PUBLICATION_STATUS.DRAFT },
      { $set: set },
      { runValidators: true, session },
    );
    if (!matchedCount) throw httpError(409, `${offering.courseCode} was just published; nothing was changed`);
  });
  return { ...(await getOfferingDetails(offering._id)), removedSlots: removed.map((s) => sectionLabel(s)) };
}

/**
 * Req 25: updates one slot (groupNumber, label, meetings, instructor, capacity). The slot type is fixed.
 * Never creates a room / instructor double-booking or a clash for assigned students / templates,
 * and never lowers capacity below the assigned-student count (checked atomically in the update filter).
 */
export async function updateSection(offeringId, sectionId, body, user) {
  const offering = await loadEditableOffering(offeringId);
  const section = await loadSection(offering, sectionId);

  if (body.type !== undefined && String(body.type).toLowerCase() !== section.type) {
    throw httpError(400, 'A slot type cannot be changed; delete the slot and add a new one');
  }

  const set = {};
  const unset = {};
  // Study-group tag (Reqs 28-30): send major, semester and studyGroup together; all empty = untag.
  const tagSent = STUDY_GROUP_FIELDS.some((k) => body[k] !== undefined);
  const oldTag = { major: section.major, semester: section.semester, studyGroup: section.studyGroup };
  const tag = tagSent ? parseStudyGroupTag(body, offering.eligibleGroups) : (section.major ? oldTag : null);
  const tagChanged = tagSent && STUDY_GROUP_FIELDS.some((k) => (tag?.[k] ?? null) !== (oldTag[k] ?? null));
  if (tagChanged) {
    if (tag) STUDY_GROUP_FIELDS.forEach((k) => { set[k] = tag[k]; });
    else STUDY_GROUP_FIELDS.forEach((k) => { unset[k] = 1; });
  }
  let groupNumber = section.groupNumber;
  if (body.groupNumber !== undefined) {
    groupNumber = parseGroupNumber(body.groupNumber);
    if (groupNumber === undefined) throw httpError(400, 'Group number is required');
    if (groupNumber !== section.groupNumber) set.groupNumber = groupNumber;
  }
  if (set.groupNumber !== undefined || tagChanged) {
    const next = { type: section.type, groupNumber, major: tag?.major, semester: tag?.semester };
    const clash = await Section.exists({
      offering: offering._id, type: section.type, groupNumber, major: tag?.major ?? null, semester: tag?.semester ?? null, _id: { $ne: section._id },
    });
    if (clash) throw httpError(409, `${offering.courseCode} already has ${sectionLabel(next)}`);
    // A tagged slot that a template, schedule or pending request uses keeps its number and study
    // group: they decide which tutorial students are in (Reqs 28-30). Untagged slots work as before.
    if (section.major || tag) {
      const reasons = usageReasons(await findUsage({ sectionIds: [section._id] }));
      if (reasons.length) {
        throw httpError(409, `${sectionLabel(section, offering.courseCode)} cannot change its number or study group: ${reasons.join('; ')}`, reasons);
      }
    }
    await assertTutorialGroups(offering.term, [{ _id: section._id, ...next, studyGroup: tag?.studyGroup }]);
  }
  if (body.label !== undefined) {
    const label = String(body.label ?? '').trim();
    if (label) set.label = label; else unset.label = 1;
  }
  if (body.meetings !== undefined) {
    set.meetings = parseMeetings(body.meetings);
    assertMeetingCounts(offering.course, [{ ...section.toObject(), meetings: set.meetings }]);
  }
  if (body.instructor !== undefined) {
    set.instructor = resolveSectionInstructor(body.instructor, offering.instructors, section.type);
  }
  let capacity;
  if (body.capacity !== undefined) {
    capacity = parseCapacity(body.capacity);
    if (capacity < section.assignedCount) {
      throw httpError(409, `Capacity cannot be lower than the ${section.assignedCount} student${section.assignedCount === 1 ? '' : 's'} already assigned`);
    }
    set.capacity = capacity;
  }
  if (!Object.keys(set).length && !Object.keys(unset).length) throw httpError(400, 'Nothing to update');

  const meetings = set.meetings || section.meetings;
  if (set.meetings || body.instructor !== undefined) {
    const next = {
      _id: section._id,
      type: section.type,
      groupNumber: set.groupNumber ?? section.groupNumber,
      label: unset.label ? undefined : (set.label ?? section.label),
      meetings,
      instructor: set.instructor ?? section.instructor,
    };
    await assertNoResourceConflicts(offering.term, [toSlot(next, offering.courseCode, offering.instructors)]);
  }
  if (set.meetings) await assertNoTimetableClashes(section, meetings);

  // Capacity guard is in the filter, so a seat taken since the check above still cannot be overbooked.
  const filter = { _id: section._id, offering: offering._id };
  if (capacity !== undefined) filter.assignedCount = { $lte: capacity };
  const update = {};
  if (Object.keys(set).length) update.$set = set;
  if (Object.keys(unset).length) update.$unset = unset;
  if (set.meetings) {
    const from = describeMeetings(section.meetings);
    const to = describeMeetings(set.meetings);
    filter.updatedAt = section.updatedAt;
    if (JSON.stringify(from.toSorted()) !== JSON.stringify(to.toSorted())) {
      update.$push = { meetingChanges: { $each: [{ at: new Date(), from, to }], $slice: -10 } };
    }
  }
  const updated = await Section.findOneAndUpdate(filter, update, { returnDocument: 'after', runValidators: true })
    .catch(rethrowGroupTaken(offering.courseCode, { type: section.type, groupNumber: set.groupNumber }));
  if (!updated) {
    const now = await Section.findById(section._id).select('assignedCount');
    if (!now) throw httpError(404, 'Slot not found in this course offering');
    if (set.meetings && (capacity === undefined || now.assignedCount <= capacity)) throw httpError(409, 'This slot changed while you were editing it. Reload it and try again.');
    throw httpError(409, `Capacity cannot be lower than the ${now.assignedCount} students already assigned`);
  }
  await CourseOffering.updateOne({ _id: offering._id }, { $set: { updatedBy: user._id } });
  return serializeSection(updated);
}

/* ------------------------------------------------------------------ */
/* Req 26: delete                                                      */
/* ------------------------------------------------------------------ */

/**
 * Deletes one slot. Blocked while students are assigned, while a schedule, template or pending
 * slot-change request uses it, or when it is the last slot of a required component of a
 * published offering (unpublish first, Req 27).
 */
export async function deleteSection(offeringId, sectionId, user) {
  const offering = await loadEditableOffering(offeringId);
  const section = await loadSection(offering, sectionId);
  const label = sectionLabel(section, offering.courseCode);

  const reasons = usageReasons(await findUsage({ sectionIds: [section._id] }));
  if (reasons.length) throw httpError(409, `${label} cannot be deleted: ${reasons.join('; ')}`, reasons);

  if (offering.status === E.PUBLICATION_STATUS.PUBLISHED) {
    const remaining = await Section.find({ offering: offering._id, _id: { $ne: section._id } }).select('type').lean();
    if (missingComponents(offering.course, remaining).includes(section.type)) {
      throw httpError(409, `${label} is the only ${section.type} group of a published offering; unpublish the offering first`);
    }
  }

  // $and keeps the "assignedCount: 0" condition in the filter even though the model's delete guard
  // adds its own assignedCount filter: a seat taken since the checks above stops the delete.
  const { deletedCount } = await Section.deleteOne({ $and: [{ _id: section._id }, { assignedCount: 0 }] });
  if (!deletedCount) throw httpError(409, `${label} cannot be deleted: a student was just assigned to it`);
  await CourseOffering.updateOne({ _id: offering._id }, { $set: { updatedBy: user._id } });
  return { message: `${label} was deleted` };
}

/** Deletes an offering and all of its slots in one transaction, under the same rules as deleteSection. */
export async function deleteOffering(offeringId) {
  const offering = await loadEditableOffering(offeringId);
  const sectionIds = await Section.find({ offering: offering._id }).distinct('_id');

  const reasons = usageReasons(await findUsage({ sectionIds, offeringId: offering._id }));
  if (reasons.length) throw httpError(409, `${offering.courseCode} offering cannot be deleted: ${reasons.join('; ')}`, reasons);

  await mongoose.connection.transaction(async (session) => {
    await Section.deleteMany({ $and: [{ offering: offering._id }, { assignedCount: 0 }] }, { session });
    // A seat taken since the checks above leaves its slot behind: abort and undo the whole delete.
    if (await Section.countDocuments({ offering: offering._id }).session(session)) {
      throw httpError(409, `${offering.courseCode} offering cannot be deleted: a student was just assigned to one of its slots`);
    }
    await CourseOffering.deleteOne({ _id: offering._id }, { session });
  });
  const classes = sectionIds.length ? ` with its ${sectionIds.length} class${sectionIds.length === 1 ? '' : 'es'}` : '';
  return { message: `${offering.courseCode} was deleted${classes}` };
}

/* ------------------------------------------------------------------ */
/* Req 27: publish / unpublish                                         */
/* ------------------------------------------------------------------ */

/**
 * Why an offering cannot be published yet (empty = publishable). Exported so duplication (Req 24)
 * and the UI can show it before the Administrator presses Publish.
 */
export async function publishProblems(offering, { sections: preloaded, termSlotList } = {}) {
  const term = offering.term?.season ? offering.term : await AcademicTerm.findById(offering.term);
  const course = offering.course?.code ? offering.course : await Course.findById(offering.course).select(COURSE_FIELDS);
  const sections = preloaded ?? await Section.find({ offering: offering._id }).lean();

  // No separate "has no slots" rule: a course with contact hours is caught by missingComponents,
  // and one without (e.g. a bachelor project) needs no slots.
  const problems = catalogueProblems(course, term);
  const missing = missingComponents(course, sections);
  if (missing.length) problems.push(`missing ${missing.join(', ')} slot${missing.length === 1 ? '' : 's'} required by ${course.code}`);
  // Re-checked here because the course's contact hours may have changed since the slots were made (Req 20).
  sections.forEach((s) => { const p = meetingCountProblem(course, s); if (p) problems.push(p); });
  problems.push(...instructorProblems(course.code, offering.instructors, sections));

  const own = sections.map((s) => toSlot(s, course.code, offering.instructors));
  const others = termSlotList
    ? termSlotList.filter((s) => idOf(s.offeringId) !== idOf(offering._id))
    : await termSlots(term._id, { excludeOffering: offering._id });
  findResourceConflicts(own, others).forEach((c) => problems.push(c.message));
  return problems;
}

/** preloaded: { sections, termSlotList } so a bulk publish loads the term's slots once (see publishProblems). */
async function publishOne(offering, user, preloaded) {
  if (offering.status === E.PUBLICATION_STATUS.PUBLISHED) return [`${offering.courseCode} is already published`];
  const problems = await publishProblems(offering, preloaded);
  if (problems.length) return problems;
  const set = {
    status: E.PUBLICATION_STATUS.PUBLISHED, publishedAt: new Date(), publishedBy: user._id, updatedBy: user._id,
  };
  // The live conflict check above passed, so conflicts flagged by duplication (Req 24) are resolved.
  if (offering.conflictFlags?.length) set['conflictFlags.$[].resolved'] = true;
  const updated = await CourseOffering.findOneAndUpdate({ _id: offering._id, status: E.PUBLICATION_STATUS.DRAFT }, { $set: set });
  return updated ? [] : [`${offering.courseCode} is already published`];
}

/**
 * Req 27 (TA clarification): unpublishing is blocked only by an *active* or processed schedule, i.e. a
 * published group template, or a completed student schedule (Ready for Student Review or Processed).
 * An Advisor's editable draft (including a reopened one) never blocks; R79 validation flags the
 * unpublished offering there instead.
 * Returns { problems, draftSchedules }: problems empty = unpublished; draftSchedules = drafts still using it.
 */
async function unpublishOne(offering, user) {
  const notPublished = { problems: [`${offering.courseCode} is not published`], draftSchedules: 0 };
  if (offering.status !== E.PUBLICATION_STATUS.PUBLISHED) return notPublished;
  const sectionIds = await Section.find({ offering: offering._id }).distinct('_id');
  const usage = await findUsage({ sectionIds, offeringId: offering._id, publishedTemplatesOnly: true });
  const eligibility = unpublishUsage(usage);
  if (eligibility.problems.length) return eligibility;
  const updated = await CourseOffering.findOneAndUpdate(
    { _id: offering._id, status: E.PUBLICATION_STATUS.PUBLISHED },
    { $set: { status: E.PUBLICATION_STATUS.DRAFT, updatedBy: user._id }, $unset: { publishedAt: 1, publishedBy: 1 } },
  );
  return updated ? eligibility : notPublished;
}

/** Tells the Administrator which Advisor drafts still list an offering they just unpublished. */
export function draftScheduleNote(draftSchedules) {
  if (!draftSchedules) return null;
  return `${draftSchedules} Advisor draft schedule${draftSchedules === 1 ? ' still uses' : 's still use'} it and must replace it before being sent to the student`;
}

/** Returns { offering, note }: note is set when Advisor drafts still use an unpublished offering. */
export async function setPublished(offeringId, publish, user) {
  const offering = await loadEditableOffering(offeringId);
  const { problems, draftSchedules = 0 } = publish
    ? { problems: await publishOne(offering, user) }
    : await unpublishOne(offering, user);
  if (problems.length) {
    throw httpError(409, `${offering.courseCode} cannot be ${publish ? 'published' : 'unpublished'}: ${problems.join('; ')}`, problems);
  }
  return { offering: await getOfferingDetails(offering._id), note: draftScheduleNote(draftSchedules) };
}

/**
 * Req 27 "for a term": publishes / unpublishes the given offerings of a term, or every
 * draft / published one when offeringIds is omitted. Each offering succeeds or fails on its own.
 */
export async function setPublishedForTerm({ term: termId, offeringIds }, publish, user) {
  const term = await loadTerm(termId);
  assertTermOpen(term);
  const filter = { term: term._id };
  if (offeringIds !== undefined) {
    if (!Array.isArray(offeringIds) || !offeringIds.length) throw httpError(400, 'Select at least one course offering');
    if (offeringIds.some((id) => !mongoose.isValidObjectId(id))) throw httpError(400, 'Invalid course offering in the selection');
    filter._id = { $in: offeringIds };
  } else {
    filter.status = publish ? E.PUBLICATION_STATUS.DRAFT : E.PUBLICATION_STATUS.PUBLISHED;
  }
  const offerings = await CourseOffering.find(filter).populate('course', COURSE_FIELDS).populate('term').sort({ courseCode: 1 });
  if (offeringIds && offerings.length !== new Set(offeringIds.map(String)).size) {
    throw httpError(404, 'Some selected course offerings were not found in this term');
  }

  // Clash checks look at every slot of the term whatever its offering's status, so publishing one offering
  // never changes another's result: load the term's slots once and check the offerings in parallel.
  let preloadedFor = () => undefined;
  if (publish && offerings.length) {
    const [termSlotList, sections] = await Promise.all([
      termSlots(term._id),
      Section.find({ offering: { $in: offerings.map((o) => o._id) } }).lean(),
    ]);
    const byOffering = new Map();
    sections.forEach((s) => byOffering.set(idOf(s.offering), [...(byOffering.get(idOf(s.offering)) || []), s]));
    preloadedFor = (o) => ({ termSlotList, sections: byOffering.get(idOf(o._id)) || [] });
  }

  const outcomes = [];
  for (let i = 0; i < offerings.length; i += BULK_BATCH) {
    const batch = offerings.slice(i, i + BULK_BATCH);
    // eslint-disable-next-line no-await-in-loop
    outcomes.push(...await Promise.all(batch.map(async (o) => (publish
      ? { problems: await publishOne(o, user, preloadedFor(o)) }
      : unpublishOne(o, user)))));
  }
  const succeeded = [];
  const failed = [];
  offerings.forEach((offering, i) => {
    const row = { _id: offering._id, courseCode: offering.courseCode };
    const { problems, draftSchedules } = outcomes[i];
    if (problems.length) failed.push({ ...row, reasons: problems });
    else succeeded.push(draftSchedules ? { ...row, note: draftScheduleNote(draftSchedules) } : row);
  });
  const verb = publish ? 'published' : 'unpublished';
  return {
    message: `${succeeded.length} offering${succeeded.length === 1 ? '' : 's'} ${verb}${failed.length ? `, ${failed.length} could not be ${verb}` : ''}`,
    [verb]: succeeded,
    failed,
  };
}
