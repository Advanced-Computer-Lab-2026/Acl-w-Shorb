/**
 * Standard schedule templates for normal students (Req 28-30). One ScheduleGroup = one
 * study (tutorial) group: a complete weekly schedule for a major + semester in one term.
 *
 * Rules (agreed for Req 28, reuse them in Req 29 updates):
 *   - The course list is automatic: every published offering in the term that is eligible
 *     for the major + semester, except electives and deleted (archived) courses.
 *   - Each course gets one lecture, tutorial and lab section, only for the components it has.
 *   - Lecture sections can be shared by several templates (a lecture group); tutorial and
 *     lab sections belong to exactly one template per term.
 *   - A draft may be incomplete but never has blocking issues (clash, wrong or taken section).
 *   - Publishing needs a complete template with no issues at all.
 *
 * Typical use (create or update):
 *   const templateCourses = await getTemplateCourses(term._id, major, semester);
 *   const entries = buildEntries(templateCourses, req.body.entries);
 *   const check = await validateEntries({ termId: term._id, templateCourses, entries, excludeGroupId });
 *   assertNoBlockingIssues(check);   // or assertPublishable(check) before publishing
 */
import * as E from '../constants/index.js';
import { CourseOffering, ScheduleGroup, Section } from '../models/index.js';
import httpError from '../utils/httpError.js';
import { describeMeeting, findClashes } from '../utils/timetable.js';
import { minutesToHHmm } from '../models/_shared.js';
import { effectiveInstructor, sectionLabel } from './courseOfferingRules.js';

const COMPONENTS = E.values(E.COMPONENT_TYPES); // lecture, tutorial, lab
const EXCLUSIVE_COMPONENTS = [E.COMPONENT_TYPES.TUTORIAL, E.COMPONENT_TYPES.LAB];
const ISSUE = E.VALIDATION_ISSUE_CODES;
const TEMPLATE_MAJORS = [E.MAJORS.CS, E.MAJORS.DMET];

/* ------------------------------------------------------------------ */
/* Reading input                                                       */
/* ------------------------------------------------------------------ */

/** Validates { major, semester } from a request body or query. */
export function readCohort({ major, semester }) {
  const m = String(major ?? '').trim().toUpperCase();
  if (!TEMPLATE_MAJORS.includes(m)) throw httpError(400, `Major must be one of: ${TEMPLATE_MAJORS.join(', ')}`);
  const s = Number(semester);
  if (!Number.isInteger(s) || s < 1 || s > 12) throw httpError(400, 'Semester must be a whole number from 1 to 12');
  return { major: m, semester: s };
}

/** A number or a digits-only string, so true, [5] or "1e1" are not quietly turned into numbers. */
export function readGroupNumber(value) {
  const ok = typeof value === 'number' || (typeof value === 'string' && /^\s*\d+\s*$/.test(value));
  const n = ok ? Number(value) : NaN;
  if (!Number.isInteger(n) || n < 1) throw httpError(400, 'Group number must be a whole number of 1 or more');
  return n;
}

const MAX_LABEL_LENGTH = 100;

/** An optional label: text (or a number), trimmed, at most 100 characters. Empty -> `fallback`. */
export function readLabel(value, fallback) {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'string' && typeof value !== 'number') throw httpError(400, 'Label must be text');
  const label = String(value).trim();
  if (label.length > MAX_LABEL_LENGTH) throw httpError(400, `Label must be at most ${MAX_LABEL_LENGTH} characters`);
  return label || fallback;
}

export const cohortName = (major, semester, groupNumber) => (
  groupNumber ? `${major} ${semester} group ${groupNumber}` : `${major} ${semester}`
);

/** The automatic template label, e.g. "CS 5 - Group 3". */
export const templateLabel = (major, semester, groupNumber) => `${major} ${semester} - Group ${groupNumber}`;

/**
 * Req 29: a template's term, major and semester are fixed, because they decide its course list
 * and which groups it can swap with. Sending the same values again is fine.
 */
export function assertSameCohort(group, { term, major, semester }) {
  const changed = [];
  // The term may come back as an id or as the { id, name } object templateView() sends.
  const termId = term?.id ?? term?._id ?? term;
  if (term !== undefined && String(termId) !== String(group.term._id || group.term)) changed.push('term');
  if (major !== undefined && String(major).trim().toUpperCase() !== group.major) changed.push('major');
  if (semester !== undefined && Number(semester) !== group.semester) changed.push('semester');
  if (changed.length) {
    throw httpError(400, `The ${changed.join(' and ')} of a template cannot change. Create a new template instead`);
  }
}

/* ------------------------------------------------------------------ */
/* Course list and group numbers                                       */
/* ------------------------------------------------------------------ */

/**
 * The courses every template of this major + semester must contain, from the term's published
 * offerings. Returns [{ course, offering }] (Mongoose documents), sorted by course code.
 */
export async function getTemplateCourses(termId, major, semester) {
  const offerings = await CourseOffering.find({
    term: termId,
    status: E.PUBLICATION_STATUS.PUBLISHED,
    eligibleGroups: { $elemMatch: { semester, major: { $in: [major, 'ALL'] } } },
  }).populate('course');

  return offerings
    .filter(({ course }) => course && !course.isArchived && course.courseType !== E.COURSE_TYPES.ELECTIVE)
    .map((offering) => ({ course: offering.course, offering }))
    .sort((a, b) => a.course.code.localeCompare(b.course.code));
}

/** Highest existing group number + 1 for this major + semester in the term. */
export async function nextGroupNumber(termId, major, semester) {
  const last = await ScheduleGroup.findOne({ term: termId, major, semester }).sort({ groupNumber: -1 }).select('groupNumber');
  return (last?.groupNumber || 0) + 1;
}

export async function assertGroupNumberFree(termId, major, semester, groupNumber, exceptId = null) {
  const taken = await ScheduleGroup.exists({ term: termId, major, semester, groupNumber, _id: { $ne: exceptId } });
  if (taken) throw httpError(409, `${cohortName(major, semester, groupNumber)} already exists in this term`);
}

/* ------------------------------------------------------------------ */
/* Entries                                                             */
/* ------------------------------------------------------------------ */

const idOrNull = (value, what) => {
  if (value === undefined || value === null || value === '') return null;
  if (!/^[a-f\d]{24}$/i.test(String(value))) throw httpError(400, `Invalid ${what}`);
  return String(value);
};

/**
 * Turns the coordinator's choices into ScheduleGroup entries: exactly one entry per template
 * course, in template order. Courses the coordinator skipped get empty sections (a draft).
 *   chosen: [{ course: <courseId>, sections: { lecture, tutorial, lab } }]   (section ids)
 */
export function buildEntries(templateCourses, chosen = []) {
  if (!Array.isArray(chosen)) throw httpError(400, 'entries must be a list');
  const known = new Map(templateCourses.map((tc) => [String(tc.course._id), tc.course]));
  const picks = new Map();
  chosen.forEach((entry) => {
    const courseId = idOrNull(entry?.course, 'course id');
    if (!courseId || !known.has(courseId)) {
      throw httpError(400, 'One of the chosen courses is not offered to this major and semester in this term');
    }
    if (picks.has(courseId)) throw httpError(400, `${known.get(courseId).code} is listed more than once`);
    picks.set(courseId, entry.sections || {});
  });

  return templateCourses.map(({ course, offering }) => {
    const pick = picks.get(String(course._id)) || {};
    const sections = {};
    COMPONENTS.forEach((type) => { sections[type] = idOrNull(pick[type], `${type} section for ${course.code}`); });
    return { course: course._id, courseCode: course.code, offering: offering._id, sections };
  });
}

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

const issue = (code, message, blocking, extra = {}) => ({ code, message, blocking, ...extra });

/**
 * Checks a template's entries. Returns { complete, issues } where each issue is
 * { code, message, blocking, course?, section? }.
 *   blocking = true  → must be fixed before saving (wrong/taken section, clash, unpublished offering)
 *   blocking = false → allowed in a draft, but blocks publishing (missing sections or courses)
 *   excludeGroupId   → the template being updated, so it does not "take" its own sections
 */
export async function validateEntries({
  termId, templateCourses, entries, excludeGroupId = null,
}) {
  const issues = [];
  const courseById = new Map(templateCourses.map((tc) => [String(tc.course._id), tc.course]));

  // Courses offered now that the template does not cover (e.g. a new offering after a draft was saved).
  const covered = new Set(entries.map((e) => String(e.course)));
  templateCourses.forEach(({ course }) => {
    if (!covered.has(String(course._id))) {
      issues.push(issue(ISSUE.MISSING_REQUIRED_SLOT, `${course.code} is offered to this group but is not in the template`, false, { course: course._id }));
    }
  });

  const chosenIds = entries.flatMap((e) => COMPONENTS.map((t) => e.sections?.[t]).filter(Boolean)).map(String);
  const sections = await Section.find({ _id: { $in: chosenIds } }).lean();
  const sectionById = new Map(sections.map((s) => [String(s._id), s]));
  const blocks = [];

  entries.forEach((entry) => {
    const course = courseById.get(String(entry.course));
    if (!course) {
      issues.push(issue(ISSUE.UNPUBLISHED_OFFERING, `${entry.courseCode} is no longer offered to this group in this term`, true, { course: entry.course }));
      return;
    }
    const required = course.requiredComponents;
    COMPONENTS.forEach((type) => {
      const id = entry.sections?.[type] ? String(entry.sections[type]) : null;
      if (!id) {
        if (required.includes(type)) {
          issues.push(issue(ISSUE.MISSING_REQUIRED_SLOT, `${course.code}: choose a ${type}`, false, { course: course._id }));
        }
        return;
      }
      const section = sectionById.get(id);
      if (!required.includes(type)) {
        issues.push(issue(ISSUE.INVALID_SECTION, `${course.code} has no ${type}s`, true, { course: course._id, section: id }));
      } else if (!section || String(section.offering) !== String(entry.offering) || section.type !== type) {
        issues.push(issue(ISSUE.INVALID_SECTION, `${course.code}: the chosen ${type} is not one of this course's ${type} groups`, true, { course: course._id, section: id }));
      } else {
        blocks.push({ label: `${course.code} ${section.label || `${type} ${section.groupNumber}`}`, meetings: section.meetings, course: course._id, section: id, type });
      }
    });
  });

  // Tutorials and labs belong to one template only.
  const exclusiveIds = blocks.filter((b) => EXCLUSIVE_COMPONENTS.includes(b.type)).map((b) => b.section);
  if (exclusiveIds.length) {
    const others = await ScheduleGroup.find({
      term: termId,
      _id: { $ne: excludeGroupId },
      $or: EXCLUSIVE_COMPONENTS.map((t) => ({ [`entries.sections.${t}`]: { $in: exclusiveIds } })),
    }).select('major semester groupNumber entries.sections').lean();
    const owner = new Map();
    others.forEach((g) => g.entries.forEach((e) => EXCLUSIVE_COMPONENTS.forEach((t) => {
      if (e.sections?.[t]) owner.set(String(e.sections[t]), cohortName(g.major, g.semester, g.groupNumber));
    })));
    blocks.filter((b) => owner.has(b.section)).forEach((b) => {
      issues.push(issue(ISSUE.SECTION_TAKEN, `${b.label} already belongs to ${owner.get(b.section)}`, true, { course: b.course, section: b.section }));
    });
  }

  findClashes(blocks).forEach(({ first, second, meeting }) => {
    issues.push(issue(ISSUE.TIMETABLE_CLASH, `${first.label} clashes with ${second.label} (${describeMeeting(meeting)})`, true, { course: first.course, section: first.section }));
  });

  return { complete: issues.length === 0, issues };
}

const summarize = (issues) => {
  const shown = issues.slice(0, 3).map((i) => i.message).join('; ');
  return issues.length > 3 ? `${shown}; and ${issues.length - 3} more` : shown;
};

/** Throws 400 with every issue in `details` if anything must be fixed before saving. */
export function assertNoBlockingIssues({ issues }) {
  const blocking = issues.filter((i) => i.blocking);
  if (blocking.length) throw httpError(400, `This template cannot be saved: ${summarize(blocking)}`, blocking);
}

/** Throws 400 with every issue in `details` unless the template is complete and valid. */
export function assertPublishable({ issues }) {
  if (issues.length) throw httpError(400, `This template cannot be published yet: ${summarize(issues)}`, issues);
}

/* ------------------------------------------------------------------ */
/* Loading and responses                                               */
/* ------------------------------------------------------------------ */

const SECTION_PATHS = COMPONENTS.map((t) => `entries.sections.${t}`);

/** A template with its term, courses and sections loaded. Throws 400/404. */
export async function loadTemplate(id) {
  if (!/^[a-f\d]{24}$/i.test(String(id))) throw httpError(400, 'Invalid schedule group id');
  const group = await ScheduleGroup.findById(id)
    .populate('term', 'name academicYear season termStart termEnd isCurrent')
    .populate('entries.course', 'code name creditHours contactHours courseType')
    .populate(SECTION_PATHS);
  if (!group) throw httpError(404, 'Schedule group not found');
  // Each offering's instructors, so a lecture without its own instructor shows the offering's lecturer
  // (same rule as the offerings pages). Kept in $locals so entries.offering stays an id.
  const offerings = await CourseOffering.find({ _id: { $in: group.entries.map((e) => e.offering) } }).select('instructors').lean();
  group.$locals.offeringInstructors = new Map(offerings.map((o) => [String(o._id), o.instructors]));
  return group;
}

/**
 * Re-checks a template loaded with loadTemplate() against today's offerings and sections,
 * e.g. before publishing (Req 28), after editing (Req 29) or before assigning students (Req 30).
 */
export async function checkStoredTemplate(group) {
  const termId = group.term._id || group.term;
  const templateCourses = await getTemplateCourses(termId, group.major, group.semester);
  const entries = group.entries.map((e) => ({
    course: e.course?._id || e.course, // null when the course was deleted: reported as an issue
    courseCode: e.courseCode,
    offering: e.offering,
    sections: Object.fromEntries(COMPONENTS.map((t) => [t, e.sections?.[t]?._id || e.sections?.[t] || null])),
  }));
  return validateEntries({ termId, templateCourses, entries, excludeGroupId: group._id });
}

/**
 * Plain JSON for one section, with readable times and seats left. The label and instructor follow the
 * offerings' rules (courseOfferingRules): "Lecture 1" when unlabelled, and a lecture without its own
 * instructor shows the offering's lecturer (offeringInstructors = that offering's instructors).
 */
export function sectionView(section, offeringInstructors = []) {
  if (!section) return null;
  return {
    id: String(section._id),
    type: section.type,
    groupNumber: section.groupNumber,
    label: sectionLabel(section),
    meetings: (section.meetings || []).map((m) => ({
      day: m.day,
      startMinute: m.startMinute,
      endMinute: m.endMinute,
      startTime: minutesToHHmm(m.startMinute),
      endTime: minutesToHHmm(m.endMinute),
      room: m.room,
    })),
    capacity: section.capacity,
    assignedCount: section.assignedCount,
    remainingCapacity: Math.max(0, (section.capacity || 0) - (section.assignedCount || 0)),
    instructor: effectiveInstructor(section, offeringInstructors)?.fullName || null,
  };
}

/** Plain JSON for a template loaded with loadTemplate(); `validation` is optional. */
export function templateView(group, validation) {
  return {
    id: String(group._id),
    term: group.term?.name ? { id: String(group.term._id), name: group.term.name } : group.term,
    major: group.major,
    semester: group.semester,
    groupNumber: group.groupNumber,
    label: group.label,
    status: group.status,
    publishedAt: group.publishedAt || null,
    courseSignature: group.courseSignature,
    entries: group.entries.map((e) => ({
      course: e.course?.code
        ? { id: String(e.course._id), code: e.course.code, name: e.course.name, creditHours: e.course.creditHours }
        : { id: String(e.course), code: e.courseCode },
      offering: String(e.offering),
      sections: Object.fromEntries(COMPONENTS.map((t) => [
        t, sectionView(e.sections?.[t], group.$locals?.offeringInstructors?.get(String(e.offering))),
      ])),
    })),
    validation: validation || undefined,
    createdAt: group.createdAt,
    updatedAt: group.updatedAt,
  };
}

/**
 * Everything the "create template" page needs: the automatic course list, which components
 * each course needs, and every section with seats left and which template already owns it.
 * excludeGroupId: when editing (Req 29), the template's own sections are not shown as taken.
 */
export async function getBuilderData(term, major, semester, { excludeGroupId = null } = {}) {
  const templateCourses = await getTemplateCourses(term._id, major, semester);
  const offeringIds = templateCourses.map((tc) => tc.offering._id);
  const [sections, groups, suggestedGroupNumber] = await Promise.all([
    Section.find({ offering: { $in: offeringIds } }).sort({ type: 1, groupNumber: 1 }).lean(),
    ScheduleGroup.find({ term: term._id, _id: { $ne: excludeGroupId } }).select('major semester groupNumber entries.sections').lean(),
    nextGroupNumber(term._id, major, semester),
  ]);

  const owner = new Map();
  groups.forEach((g) => g.entries.forEach((e) => EXCLUSIVE_COMPONENTS.forEach((t) => {
    if (e.sections?.[t]) owner.set(String(e.sections[t]), { id: String(g._id), name: cohortName(g.major, g.semester, g.groupNumber) });
  })));

  return {
    term: { id: String(term._id), name: term.name },
    major,
    semester,
    suggestedGroupNumber,
    courses: templateCourses.map(({ course, offering }) => {
      const own = sections.filter((s) => String(s.offering) === String(offering._id));
      return {
        course: { id: String(course._id), code: course.code, name: course.name, creditHours: course.creditHours },
        offering: String(offering._id),
        requiredComponents: course.requiredComponents,
        sections: Object.fromEntries(course.requiredComponents.map((t) => [t, own
          .filter((s) => s.type === t)
          .map((s) => ({ ...sectionView(s, offering.instructors), takenBy: owner.get(String(s._id)) || null }))])),
      };
    }),
  };
}

/**
 * Req 30 helper: a published template's entries as Schedule items for a student's schedule.
 * The template must be loaded with loadTemplate() (courses populated, for credit hours).
 */
export function toScheduleItems(group, addedBy) {
  return group.entries.map((e) => ({
    course: e.course._id,
    courseCode: e.courseCode,
    creditHours: e.course.creditHours,
    offering: e.offering,
    sections: Object.fromEntries(COMPONENTS.map((t) => [t, e.sections?.[t]?._id || e.sections?.[t] || null])),
    source: E.SCHEDULE_ITEM_SOURCES.TEMPLATE,
    addedBy,
  }));
}
