/**
 * Standard schedule templates for normal students (Req 28-30). One ScheduleGroup = one study group
 * of a major + semester in one term, e.g. "CS 5 - Group 1".
 *
 * How GUC groups work (agreed for Req 28-30):
 *   - A study group has its own lecture for every course, and several tutorials.
 *   - Tutorial numbers run on across the cohort's groups (Group 1 = Tut 1-4, Group 2 = Tut 5-8).
 *   - A normal student is in one group and one tutorial, and has the SAME tutorial number in every
 *     course: Tut 3 of CSEN 501, Tut 3 of MATH 501, ... Lab N goes with Tut N.
 *   - The Administrator tags each slot with its major, semester and study group on the course
 *     offerings page (Section.major / semester / studyGroup). Templates are built from those tags.
 *
 * So a template holds one timetable per tutorial: one entry per course per tutorial
 * (entry.tutorialNumber), every entry of a course pointing at the group's lecture.
 *
 * Rules:
 *   - The course list is automatic: every published offering in the term that is eligible
 *     for the major + semester, except electives and deleted (archived) courses.
 *   - It must cover the curriculum: every catalogue course of the major + semester offered in the
 *     term's season (catalogueGaps). A course missing because it has no offering, only a draft one,
 *     or one not open to the cohort is allowed in a draft but blocks publishing and assigning.
 *   - The tutorials are automatic: every tutorial / lab number tagged with the group.
 *   - The lecture of a course is the one tagged with the group; when several are tagged the
 *     coordinator picks one (lectures: { courseId: sectionId }).
 *   - A draft may be incomplete but never has blocking issues (clash, wrong or taken section).
 *   - Publishing (and assigning students) needs a complete template with no issues at all.
 *
 * Typical use (create, update or preview):
 *   const parts = await loadGroupParts(term._id, major, semester, groupNumber);
 *   const entries = buildEntries(parts, req.body.lectures);
 *   const check = await validateEntries({ parts, entries, excludeGroupId });
 *   assertNoBlockingIssues(check);   // or assertPublishable(check) before publishing
 */
import * as E from '../constants/index.js';
import {
  AcademicTerm, Course, CourseOffering, ScheduleGroup, Section,
} from '../models/index.js';
import httpError from '../utils/httpError.js';
import { describeMeeting, findClashes } from '../utils/timetable.js';
import { minutesToHHmm } from '../models/_shared.js';
import { effectiveInstructor, sectionLabel } from './courseOfferingRules.js';

const COMPONENTS = E.values(E.COMPONENT_TYPES); // lecture, tutorial, lab
const { LECTURE, TUTORIAL, LAB } = E.COMPONENT_TYPES;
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
export function readGroupNumber(value, what = 'Group number') {
  const ok = typeof value === 'number' || (typeof value === 'string' && /^\s*\d+\s*$/.test(value));
  const n = ok ? Number(value) : NaN;
  if (!Number.isInteger(n) || n < 1) throw httpError(400, `${what} must be a whole number of 1 or more`);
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

const idOrNull = (value, what) => {
  if (value === undefined || value === null || value === '') return null;
  if (!/^[a-f\d]{24}$/i.test(String(value))) throw httpError(400, `Invalid ${what}`);
  return String(value);
};

/** Optional lecture choices { courseId: sectionId } (only needed when a group has several lectures). */
export function readLecturePicks(value) {
  if (value === undefined || value === null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) throw httpError(400, 'lectures must be an object { courseId: lectureId }');
  return Object.fromEntries(Object.entries(value)
    .map(([courseId, sectionId]) => [idOrNull(courseId, 'course id'), idOrNull(sectionId, 'lecture')])
    .filter(([courseId, sectionId]) => courseId && sectionId));
}

export const cohortName = (major, semester, groupNumber) => (
  groupNumber ? `${major} ${semester} group ${groupNumber}` : `${major} ${semester}`
);

/** "CS 5 group 1 tutorial 3": where a student is (Req 30, 34-37). */
export const placementName = (major, semester, groupNumber, tutorialNumber) => (
  `${cohortName(major, semester, groupNumber)}${tutorialNumber ? ` tutorial ${tutorialNumber}` : ''}`
);

/** The automatic template label, e.g. "CS 5 - Group 3". */
export const templateLabel = (major, semester, groupNumber) => `${major} ${semester} - Group ${groupNumber}`;

/**
 * Req 29: a template's term, major, semester and group are fixed, because they decide its course
 * list, its slots and which groups it can swap with. Sending the same values again is fine.
 */
export function assertSameCohort(group, {
  term, major, semester, groupNumber,
}) {
  const changed = [];
  // The term may come back as an id or as the { id, name } object templateView() sends.
  const termId = term?.id ?? term?._id ?? term;
  if (term !== undefined && String(termId) !== String(group.term._id || group.term)) changed.push('term');
  if (major !== undefined && String(major).trim().toUpperCase() !== group.major) changed.push('major');
  if (semester !== undefined && Number(semester) !== group.semester) changed.push('semester');
  if (groupNumber !== undefined && groupNumber !== '' && Number(groupNumber) !== group.groupNumber) changed.push('study group');
  if (changed.length) {
    throw httpError(400, `The ${changed.join(' and ')} of a template cannot change. Create a new template instead`);
  }
}

/* ------------------------------------------------------------------ */
/* Course list, tagged slots and group numbers                         */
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

/**
 * Catalogue courses of this major + semester (placement for the major or ALL) that the term's season
 * offers, but that are not in the template's course list, each with the reason:
 * no offering in the term, an unpublished (draft) offering, or an offering not open to this cohort.
 * Electives and archived courses are never required. Returns [{ course, reason }].
 */
export async function catalogueGaps(termId, major, semester, templateCourses) {
  const term = await AcademicTerm.findById(termId).select('name season').lean();
  if (!term) return [];
  const required = await Course.find({
    isArchived: { $ne: true },
    courseType: { $ne: E.COURSE_TYPES.ELECTIVE },
    offeringSeasons: term.season,
    placements: { $elemMatch: { semester, major: { $in: [major, 'ALL'] } } },
  }).select('code name').lean();
  const covered = new Set(templateCourses.map((tc) => String(tc.course._id)));
  const missing = required.filter((c) => !covered.has(String(c._id)));
  if (!missing.length) return [];
  const offerings = await CourseOffering.find({ term: termId, course: { $in: missing.map((c) => c._id) } })
    .select('course status').lean();
  const offeringOf = new Map(offerings.map((o) => [String(o.course), o]));
  const cohort = cohortName(major, semester);
  return missing.sort((a, b) => a.code.localeCompare(b.code)).map((course) => {
    const offering = offeringOf.get(String(course._id));
    let reason;
    if (!offering) reason = `it has no course offering in ${term.name}`;
    else if (offering.status !== E.PUBLICATION_STATUS.PUBLISHED) reason = `its ${term.name} offering is still an unpublished draft`;
    else reason = `its ${term.name} offering is not open to ${cohort}; the Administrator must add ${cohort} to its eligible groups`;
    return { course, reason };
  });
}

/** The slots of these offerings tagged with the cohort (any study group), sorted by type and number. */
async function cohortSections(offeringIds, major, semester) {
  return Section.find({ offering: { $in: offeringIds }, major, semester }).sort({ type: 1, groupNumber: 1 }).lean();
}

/** { groupNumber: { lectures: Map(courseId -> [section]), tutorials: Set(n) } } from tagged slots. */
function studyGroupsOf(templateCourses, sections) {
  const courseOfOffering = new Map(templateCourses.map((tc) => [String(tc.offering._id), String(tc.course._id)]));
  const groups = new Map();
  sections.forEach((s) => {
    const courseId = courseOfOffering.get(String(s.offering));
    if (!courseId || !s.studyGroup) return;
    if (!groups.has(s.studyGroup)) groups.set(s.studyGroup, { lectures: new Map(), tutorials: new Set() });
    const g = groups.get(s.studyGroup);
    if (s.type === LECTURE) g.lectures.set(courseId, [...(g.lectures.get(courseId) || []), s]);
    else g.tutorials.add(s.groupNumber);
  });
  return groups;
}

/**
 * Everything one study group's template is built from: the course list, the cohort's tagged slots,
 * and the group's tutorial numbers and lectures. Used by create, update, preview and the checks.
 */
export async function loadGroupParts(termId, major, semester, groupNumber) {
  const templateCourses = await getTemplateCourses(termId, major, semester);
  const [sections, gaps] = await Promise.all([
    cohortSections(templateCourses.map((tc) => tc.offering._id), major, semester),
    catalogueGaps(termId, major, semester, templateCourses),
  ]);
  const group = studyGroupsOf(templateCourses, sections).get(groupNumber);
  return {
    termId,
    major,
    semester,
    groupNumber,
    templateCourses,
    catalogueGaps: gaps,
    sections,
    sectionById: new Map(sections.map((s) => [String(s._id), s])),
    tutorialNumbers: [...(group?.tutorials || [])].sort((a, b) => a - b),
    lectures: group?.lectures || new Map(),
  };
}

/** Highest existing group number + 1 for this major + semester in the term. */
export async function nextGroupNumber(termId, major, semester) {
  const last = await ScheduleGroup.findOne({ term: termId, major, semester }).sort({ groupNumber: -1 }).select('groupNumber');
  return (last?.groupNumber || 0) + 1;
}

export async function assertGroupNumberFree(termId, major, semester, groupNumber, exceptId = null) {
  const taken = await ScheduleGroup.exists({ term: termId, major, semester, groupNumber, _id: { $ne: exceptId } });
  if (taken) throw httpError(409, `${cohortName(major, semester, groupNumber)} already has a template in this term`);
}

/** Creating a template for a group the Administrator has not tagged any slots for is pointless. */
export function assertGroupHasSlots(parts) {
  if (!parts.tutorialNumbers.length && !parts.lectures.size) {
    throw httpError(400, `No slots are tagged for ${cohortName(parts.major, parts.semester, parts.groupNumber)} yet. `
      + 'The Administrator tags lectures and tutorials with their study group on the Course Offerings page');
  }
}

/* ------------------------------------------------------------------ */
/* Entries                                                             */
/* ------------------------------------------------------------------ */

/**
 * The group's lecture for a course: the coordinator's pick if given (it must be one of the group's
 * lectures), else the only lecture tagged with the group. Several and no pick -> null (a draft).
 */
function lectureFor(parts, course, picks) {
  const options = parts.lectures.get(String(course._id)) || [];
  const picked = picks[String(course._id)];
  if (picked) {
    if (!options.some((s) => String(s._id) === picked)) {
      throw httpError(400, `${course.code}: the chosen lecture is not one of ${cohortName(parts.major, parts.semester, parts.groupNumber)}'s lectures`);
    }
    return picked;
  }
  return options.length === 1 ? String(options[0]._id) : null;
}

/** Tutorial / lab N of a course for this cohort, or null. */
function numberedSection(parts, offeringId, type, n) {
  return parts.sections.find((s) => String(s.offering) === String(offeringId) && s.type === type && s.groupNumber === n) || null;
}

/**
 * Builds the template's entries from the tagged slots: for every tutorial of the group, one entry per
 * course with the group's lecture, that course's Tut N and Lab N (only the components the course has).
 * A group with lectures but no tutorials yet gets one timetable without a tutorial number.
 *   lecturePicks: { courseId: lectureSectionId } (see readLecturePicks)
 */
export function buildEntries(parts, lecturePicks = {}) {
  const courseIds = new Set(parts.templateCourses.map((tc) => String(tc.course._id)));
  Object.keys(lecturePicks).forEach((courseId) => {
    if (!courseIds.has(courseId)) throw httpError(400, 'One of the chosen lectures is for a course this group does not take');
  });
  const tutorials = parts.tutorialNumbers.length ? parts.tutorialNumbers : [null];
  return tutorials.flatMap((n) => parts.templateCourses.map(({ course, offering }) => {
    const required = course.requiredComponents;
    const pick = (type) => {
      if (!required.includes(type) || n == null) return null;
      return numberedSection(parts, offering._id, type, n)?._id || null;
    };
    return {
      course: course._id,
      courseCode: course.code,
      offering: offering._id,
      tutorialNumber: n,
      sections: {
        lecture: required.includes(LECTURE) ? lectureFor(parts, course, lecturePicks) : null,
        tutorial: pick(TUTORIAL),
        lab: pick(LAB),
      },
    };
  }));
}

/**
 * The lecture picks stored in a template that are still lectures of its group, so an update keeps
 * them (courseId -> lectureId). A lecture re-tagged since is dropped and chosen again automatically.
 */
export const lecturePicksOf = (group, parts) => Object.fromEntries(group.entries
  .filter((e) => e.sections?.lecture)
  .map((e) => [String(e.course?._id || e.course), String(e.sections.lecture?._id || e.sections.lecture)])
  .filter(([courseId, id]) => (parts.lectures.get(courseId) || []).some((s) => String(s._id) === id)));

/**
 * Req 29: the lectures an edit of a template works with: the template's own picks (lecturePicksOf), with the
 * Coordinator's new choices on top. The preview and the update both use it, so the editor shows the lecture
 * the template already has instead of asking for it again when a group has several lectures.
 */
export const editLecturePicks = (group, parts, picks = {}) => ({ ...lecturePicksOf(group, parts), ...picks });

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

const issue = (code, message, blocking, extra = {}) => ({ code, message, blocking, ...extra });
const TYPE_NAMES = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
const tutName = (n) => (n ? `Tutorial ${n}` : 'The timetable');

/**
 * Checks a template's entries. Returns { complete, issues } where each issue is
 * { code, message, blocking, course?, section?, tutorialNumber? }.
 *   blocking = true  -> must be fixed before saving (wrong or taken section, clash, course no longer offered)
 *   blocking = false -> allowed in a draft, but blocks publishing (missing courses, slots or tutorials)
 *   excludeGroupId   -> the template being updated, so it does not "take" its own sections
 */
export async function validateEntries({ parts, entries, excludeGroupId = null }) {
  const issues = [];
  const {
    major, semester, groupNumber, termId,
  } = parts;
  const groupName = cohortName(major, semester, groupNumber);
  const courseById = new Map(parts.templateCourses.map((tc) => [String(tc.course._id), tc.course]));
  const tutorials = [...new Set(entries.map((e) => e.tutorialNumber ?? null))];

  if (!parts.tutorialNumbers.length) {
    issues.push(issue(ISSUE.MISSING_REQUIRED_SLOT, `No tutorials are tagged for ${groupName} yet; tag them on the Course Offerings page`, false));
  }
  // The curriculum: a catalogue course of this major + semester that cannot be in the template yet.
  (parts.catalogueGaps || []).forEach(({ course, reason }) => {
    issues.push(issue(ISSUE.UNPUBLISHED_OFFERING, `${course.code} (${course.name}) is a ${cohortName(major, semester)} course in the catalogue, but ${reason}`, false, { course: course._id }));
  });
  // Tutorials tagged since the template was saved: saving it again adds them.
  parts.tutorialNumbers.filter((n) => !tutorials.includes(n)).forEach((n) => {
    issues.push(issue(ISSUE.MISSING_REQUIRED_SLOT, `Tutorial ${n} is now tagged for ${groupName}; save the template to add it`, false, { tutorialNumber: n }));
  });
  // Courses offered now that the template does not cover (e.g. a new offering after a draft was saved).
  const covered = new Set(entries.map((e) => String(e.course)));
  parts.templateCourses.forEach(({ course }) => {
    if (!covered.has(String(course._id))) {
      issues.push(issue(ISSUE.MISSING_REQUIRED_SLOT, `${course.code} is offered to this group but is not in the template; save the template to add it`, false, { course: course._id }));
    }
  });

  // Chosen sections may be untagged or tagged differently now, so load them all (not only the cohort's).
  const chosenIds = entries.flatMap((e) => COMPONENTS.map((t) => e.sections?.[t]).filter(Boolean)).map(String);
  const missingIds = chosenIds.filter((id) => !parts.sectionById.has(id));
  const extra = missingIds.length ? await Section.find({ _id: { $in: missingIds } }).lean() : [];
  const sectionById = new Map([...parts.sectionById, ...extra.map((s) => [String(s._id), s])]);

  const blocksByTutorial = new Map(tutorials.map((n) => [n, []]));
  const usedIds = new Set();
  const reported = new Set(); // a shared lecture's problem is reported once, not once per tutorial
  const once = (key, make) => { if (!reported.has(key)) { reported.add(key); issues.push(make()); } };

  entries.forEach((entry) => {
    const course = courseById.get(String(entry.course));
    const n = entry.tutorialNumber ?? null;
    if (!course) {
      once(`gone:${entry.courseCode}`, () => issue(ISSUE.UNPUBLISHED_OFFERING, `${entry.courseCode} is no longer offered to this group in this term`, true, { course: entry.course }));
      return;
    }
    const required = course.requiredComponents;
    COMPONENTS.forEach((type) => {
      const id = entry.sections?.[type] ? String(entry.sections[type]) : null;
      const where = type === LECTURE ? groupName : `${groupName} ${tutName(n).toLowerCase()}`;
      if (!id) {
        if (!required.includes(type)) return;
        if (type === LECTURE) {
          const several = (parts.lectures.get(String(course._id)) || []).length > 1;
          once(`nolec:${course._id}`, () => issue(ISSUE.MISSING_REQUIRED_SLOT, several
            ? `${course.code}: choose which of ${groupName}'s lectures to use`
            : `${course.code} has no lecture tagged for ${groupName}`, false, { course: course._id }));
        } else if (n != null) {
          issues.push(issue(ISSUE.MISSING_REQUIRED_SLOT, `${course.code} has no ${TYPE_NAMES[type]} ${n} tagged for ${groupName}`, false, { course: course._id, tutorialNumber: n }));
        }
        return;
      }
      const section = sectionById.get(id);
      const rightTag = section && section.major === major && section.semester === semester && section.studyGroup === groupNumber;
      const rightNumber = type === LECTURE || section?.groupNumber === n;
      if (!required.includes(type)) {
        once(`none:${course._id}:${type}`, () => issue(ISSUE.INVALID_SECTION, `${course.code} has no ${type}s`, true, { course: course._id, section: id }));
      } else if (!section || String(section.offering) !== String(entry.offering) || section.type !== type) {
        once(`bad:${id}`, () => issue(ISSUE.INVALID_SECTION, `${course.code}: the chosen ${type} is not one of this course's ${type} groups`, true, { course: course._id, section: id }));
      } else if (!rightTag || !rightNumber) {
        once(`tag:${id}:${n}`, () => issue(ISSUE.INVALID_SECTION, `${sectionLabel(section, course.code)} is no longer tagged for ${where}; save the template to update it`, true, { course: course._id, section: id, tutorialNumber: n }));
      } else {
        usedIds.add(id);
        blocksByTutorial.get(n).push({
          label: `${course.code} ${section.label || `${TYPE_NAMES[type]} ${section.groupNumber}`}`, meetings: section.meetings, course: course._id, section: id,
        });
      }
    });
  });

  // Every slot is tagged with one group, so another template using it is a mistake (e.g. made before tagging).
  if (usedIds.size) {
    const others = await ScheduleGroup.find({
      term: termId,
      _id: { $ne: excludeGroupId },
      $or: COMPONENTS.map((t) => ({ [`entries.sections.${t}`]: { $in: [...usedIds] } })),
    }).select('major semester groupNumber entries.sections').lean();
    const owner = new Map();
    others.forEach((g) => g.entries.forEach((e) => COMPONENTS.forEach((t) => {
      if (e.sections?.[t]) owner.set(String(e.sections[t]), cohortName(g.major, g.semester, g.groupNumber));
    })));
    [...usedIds].filter((id) => owner.has(id)).forEach((id) => {
      const s = sectionById.get(id);
      issues.push(issue(ISSUE.SECTION_TAKEN, `${sectionLabel(s, courseById.get(String(s.course))?.code)} already belongs to ${owner.get(id)}`, true, { section: id }));
    });
  }

  // Each tutorial is one student's week: its lectures, tutorials and labs must not overlap.
  blocksByTutorial.forEach((blocks, n) => {
    findClashes(blocks).forEach(({ first, second, meeting }) => {
      issues.push(issue(ISSUE.TIMETABLE_CLASH, `${tutName(n)}: ${first.label} clashes with ${second.label} (${describeMeeting(meeting)})`, true, {
        course: first.course, section: first.section, tutorialNumber: n,
      }));
    });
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

/** A stored template's entries as plain ids (what validateEntries expects). */
const plainEntries = (group) => group.entries.map((e) => ({
  course: e.course?._id || e.course, // null when the course was deleted: reported as an issue
  courseCode: e.courseCode,
  offering: e.offering,
  tutorialNumber: e.tutorialNumber ?? null,
  sections: Object.fromEntries(COMPONENTS.map((t) => [t, e.sections?.[t]?._id || e.sections?.[t] || null])),
}));

/**
 * Re-checks a template loaded with loadTemplate() against today's offerings and slot tags,
 * e.g. before publishing (Req 28), after editing (Req 29) or before assigning students (Req 30).
 */
export async function checkStoredTemplate(group) {
  const termId = group.term._id || group.term;
  const parts = await loadGroupParts(termId, group.major, group.semester, group.groupNumber);
  return validateEntries({ parts, entries: plainEntries(group), excludeGroupId: group._id });
}

/**
 * Plain JSON for one section, with readable times and seats left. The label and instructor follow the
 * offerings' rules (courseOfferingRules): "Lecture 1" when unlabelled, and a lecture without its own
 * instructor shows the offering's lecturer (offeringInstructors = that offering's instructors).
 */
export function sectionView(section, offeringInstructors = []) {
  if (!section?.type) return null;
  return {
    id: String(section._id),
    type: section.type,
    groupNumber: section.groupNumber,
    label: section.label || `${TYPE_NAMES[section.type]} ${section.groupNumber}`,
    studyGroup: section.studyGroup ?? null,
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

/**
 * The template's timetables, one per tutorial:
 *   [{ number, seatsLeft, courses: [{ course, sections: { lecture, tutorial, lab } }] }]
 * seatsLeft = the fewest seats left in any of its slots (a student needs a seat in all of them).
 *   entries:  plain or populated entries; sectionOf(id) / courseOf(entry) resolve them for views.
 */
function tutorialViews(entries, sectionOf, courseOf, instructorsOf) {
  const numbers = [...new Set(entries.map((e) => e.tutorialNumber ?? null))].sort((a, b) => (a ?? 0) - (b ?? 0));
  return numbers.map((number) => {
    const courses = entries.filter((e) => (e.tutorialNumber ?? null) === number).map((e) => ({
      course: courseOf(e),
      sections: Object.fromEntries(COMPONENTS.map((t) => [t, sectionView(sectionOf(e.sections?.[t]), instructorsOf(e))])),
    }));
    const seats = courses.flatMap((c) => COMPONENTS.map((t) => c.sections[t]?.remainingCapacity)).filter((x) => x != null);
    return { number, seatsLeft: seats.length ? Math.min(...seats) : null, courses };
  });
}

/** catalogueGaps() as JSON: [{ course: { id, code, name }, reason }]. */
const gapsView = (gaps = []) => gaps.map(({ course, reason }) => ({
  course: { id: String(course._id), code: course.code, name: course.name }, reason,
}));

const courseView = (course, code) => (course?.code
  ? { id: String(course._id), code: course.code, name: course.name, creditHours: course.creditHours }
  : { id: String(course?._id || course), code });

/** Plain JSON for a template loaded with loadTemplate(); `validation` is optional. */
export function templateView(group, validation) {
  const instructorsOf = (e) => group.$locals?.offeringInstructors?.get(String(e.offering));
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
    tutorialNumbers: group.tutorialNumbers || [],
    tutorials: tutorialViews(group.entries, (s) => (s?.type ? s : null), (e) => courseView(e.course, e.courseCode), instructorsOf),
    entries: group.entries.map((e) => ({
      course: courseView(e.course, e.courseCode),
      offering: String(e.offering),
      tutorialNumber: e.tutorialNumber ?? null,
      sections: Object.fromEntries(COMPONENTS.map((t) => [t, sectionView(e.sections?.[t], instructorsOf(e))])),
    })),
    validation: validation || undefined,
    createdAt: group.createdAt,
    updatedAt: group.updatedAt,
  };
}

/**
 * Req 28/29 preview: what a group's template would look like (and its issues) before saving.
 * Same shape as templateView's tutorials + validation, plus the lecture choices per course.
 */
export async function previewTemplate(parts, lecturePicks, { excludeGroupId = null } = {}) {
  const entries = buildEntries(parts, lecturePicks);
  const validation = await validateEntries({ parts, entries, excludeGroupId });
  const courseById = new Map(parts.templateCourses.map((tc) => [String(tc.course._id), tc]));
  const instructorsOf = (e) => courseById.get(String(e.course))?.offering.instructors;
  return {
    major: parts.major,
    semester: parts.semester,
    groupNumber: parts.groupNumber,
    tutorialNumbers: parts.tutorialNumbers,
    courses: parts.templateCourses.map(({ course, offering }) => ({
      course: courseView(course),
      requiredComponents: course.requiredComponents,
      lectureOptions: (parts.lectures.get(String(course._id)) || []).map((s) => sectionView(s, offering.instructors)),
      lecture: entries.find((e) => String(e.course) === String(course._id))?.sections.lecture || null,
    })),
    tutorials: tutorialViews(entries, (id) => parts.sectionById.get(String(id)), (e) => courseView(courseById.get(String(e.course))?.course), instructorsOf),
    catalogueGaps: gapsView(parts.catalogueGaps), // curriculum courses with no timetable: draft only
    validation,
  };
}

/**
 * Everything the "create template" page needs for a major + semester: the automatic course list and
 * the study groups the Administrator has tagged slots for, each with its tutorials and whether a
 * template already exists for it. excludeGroupId: when editing (Req 29), that template is not "taken".
 */
export async function getBuilderData(term, major, semester, { excludeGroupId = null } = {}) {
  const templateCourses = await getTemplateCourses(term._id, major, semester);
  const offeringIds = templateCourses.map((tc) => tc.offering._id);
  const [sections, templates, untagged, gaps] = await Promise.all([
    cohortSections(offeringIds, major, semester),
    ScheduleGroup.find({ term: term._id, major, semester, _id: { $ne: excludeGroupId } }).select('groupNumber label').lean(),
    Section.countDocuments({ offering: { $in: offeringIds }, $or: [{ major: { $exists: false } }, { major: null }] }),
    catalogueGaps(term._id, major, semester, templateCourses),
  ]);
  const templateOf = new Map(templates.map((t) => [t.groupNumber, { id: String(t._id), name: t.label || templateLabel(major, semester, t.groupNumber) }]));
  const groups = studyGroupsOf(templateCourses, sections);

  return {
    term: { id: String(term._id), name: term.name },
    major,
    semester,
    courses: templateCourses.map(({ course, offering }) => ({
      course: courseView(course), offering: String(offering._id), requiredComponents: course.requiredComponents,
    })),
    studyGroups: [...groups.entries()].sort(([a], [b]) => a - b).map(([groupNumber, g]) => ({
      groupNumber,
      tutorialNumbers: [...g.tutorials].sort((a, b) => a - b),
      template: templateOf.get(groupNumber) || null,
    })),
    untaggedSlots: untagged, // slots of these courses with no study group: not usable in templates
    catalogueGaps: gapsView(gaps), // curriculum courses with no timetable: templates can only be drafts
  };
}

/**
 * Req 30 helper: one tutorial's timetable of a published template as Schedule items.
 * The template must be loaded with loadTemplate() (courses populated, for credit hours).
 * tutorialNumber null = a template made before tutorials existed (its entries have no number).
 */
export function toScheduleItems(group, tutorialNumber, addedBy) {
  return group.entries
    .filter((e) => (e.tutorialNumber ?? null) === (tutorialNumber ?? null))
    .map((e) => ({
      course: e.course._id,
      courseCode: e.courseCode,
      creditHours: e.course.creditHours,
      offering: e.offering,
      sections: Object.fromEntries(COMPONENTS.map((t) => [t, e.sections?.[t]?._id || e.sections?.[t] || null])),
      source: E.SCHEDULE_ITEM_SOURCES.TEMPLATE,
      addedBy,
    }));
}

/** Reads the tutorial a student joins (Req 30): required when the template has tutorials. */
export function readTutorialNumber(group, value) {
  const tutorials = group.tutorialNumbers || [];
  if (!tutorials.length) return null; // a template made before tutorials existed
  if (value === undefined || value === null || value === '') throw httpError(400, 'Choose the tutorial the students join (tutorialNumber)');
  const n = readGroupNumber(value, 'Tutorial number');
  if (!tutorials.includes(n)) {
    throw httpError(400, `${cohortName(group.major, group.semester, group.groupNumber)} has no tutorial ${n} (it has ${tutorials.join(', ')})`);
  }
  return n;
}
