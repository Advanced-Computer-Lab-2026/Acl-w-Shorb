/**
 * Automatic advising timetable preview and transactional apply service.
 *
 * Complements (never replaces) the manual advising draft workflow:
 *   - previewAutoSchedule(): resolves target courses (existing draft, selected courses, or auto-fill),
 *     loads published sections and ranked SchedulingPreference, and proposes up to 3 conflict-free,
 *     capacity-safe alternatives (falling back to best-effort partial fill with clear diagnostics).
 *   - applyAutoSchedule(): revalidates draftVersion, course rules, locks, clashes, and seat capacity
 *     inside ONE MongoDB transaction using seatService.adjustSeats().
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  AcademicTerm,
  Course,
  CourseAttempt,
  CourseOffering,
  MandatoryCourseRemovalRequest,
  Program,
  Schedule,
  ScheduleActivity,
  SchedulingPreference,
  Section,
  Student,
} from '../models/index.js';
import { minutesToHHmm } from '../models/_shared.js';
import httpError from '../utils/httpError.js';
import personSnapshot from '../utils/personSnapshot.js';
import { describeMeeting, findClashes } from '../utils/timetable.js';
import { assertBeforeDeadline, assertTermNotEnded, resolveTerm } from './termService.js';
import { assertStudentDirectoryAccess } from './studentAccess.js';
import { WorkflowService } from './workflowService.js';
import { addSeatDeltas, adjustSeats } from './seatService.js';
import { requiredMeetingCount, sectionLabel } from './courseOfferingRules.js';
import { SLOT_FIELDS } from './slotComparison.js';
import {
  DEFAULT_BACHELOR_RULES,
  bachelorCompanionProblems,
  bachelorEligibility,
  creditAllowance,
  eligibleAdditionProblems,
  hasBachelorProjectItem,
  isBachelorProjectItem,
  isOnProbation,
  liveItems,
  mandatoryAdditionProblems,
  mandatoryCandidates,
  sumHours,
  unselectedMandatory,
} from './advisingRules.js';
import {
  bachelorProjectCourseIds,
  curriculumFor,
  latestAdvisingSchedule,
  loadAdvisingContext,
  loadPolicy,
} from './advisingProfileService.js';
import { assertCanBuildDrafts, assertDraftChangeAllowed, prepareDraft } from './advisingDraftService.js';
import { eligibleCoursesForSchedule } from './advisingCourseEligibilityService.js';
import { populateForValidation, validateAdvisingSchedule } from './scheduleValidationService.js';
import { fetchAndFormatSchedule } from './scheduleService.js';
import {
  computeDraftFingerprint,
  describePreference,
  effectiveRemainingSeats,
  selectCoursesForAutoFill,
  solveTimetableAlternatives,
} from './advisingAutoScheduleSolver.js';

const COMPONENTS = E.values(E.COMPONENT_TYPES);
const COURSE_MODES = Object.freeze(['draft', 'selected_courses', 'auto_fill']);
const MAX_SELECTED_COURSES = 20;
const ELIGIBLE_COURSE_FIELDS = 'code name creditHours contactHours courseType discipline placements offeringSeasons prerequisites isArchived isBachelorProject';

const idOf = (value) => (value == null ? '' : String(value?._id ?? value));
const isValidId = (value) => mongoose.isValidObjectId(value) && /^[a-f\d]{24}$/i.test(String(value));

function assertEditableSchedule(schedule) {
  if (!schedule || schedule.state === E.SCHEDULE_STATES.DRAFT) return;
  if (schedule.state === E.SCHEDULE_STATES.PROCESSED) {
    throw httpError(409, 'This schedule has been processed. Reopen it with a reason before changing it.');
  }
  throw httpError(409, 'This schedule is ready for student review and can no longer be edited.');
}

async function resolveStudentTermId(studentId, explicitTermId, session = null) {
  if (explicitTermId) {
    if (!isValidId(explicitTermId)) throw httpError(400, 'Invalid term ID.');
    return String(explicitTermId);
  }
  const query = Student.findById(studentId).select('workflow.term').lean();
  const student = await (session ? query.session(session) : query);
  if (!student) throw httpError(404, 'Student not found.');
  return student.workflow?.term ? String(student.workflow.term) : undefined;
}

function collectHeldSectionIds(schedule) {
  const held = new Set();
  liveItems(schedule).forEach((item) => {
    COMPONENTS.forEach((type) => {
      const sec = item.sections?.[type];
      if (sec) held.add(idOf(sec));
    });
  });
  return held;
}

function normalizeLockedSlots(rawLocks = [], schedule = null, lockAssigned = false) {
  if (rawLocks != null && !Array.isArray(rawLocks)) {
    throw httpError(400, 'Locked slots must be provided as a list.');
  }
  const byKey = new Map();

  if (lockAssigned && schedule) {
    liveItems(schedule).forEach((item) => {
      const courseId = idOf(item.course);
      COMPONENTS.forEach((type) => {
        const secId = idOf(item.sections?.[type]);
        if (secId) {
          byKey.set(`${courseId}:${type}`, { courseId, type, sectionId: secId });
        }
      });
    });
  }

  (rawLocks || []).forEach((entry, index) => {
    if (!entry || typeof entry !== 'object') {
      throw httpError(400, `Locked slot ${index + 1} is invalid.`);
    }
    const courseId = String(entry.courseId || '');
    const sectionId = String(entry.sectionId || '');
    const type = String(entry.type || '');
    if (!isValidId(courseId) || !isValidId(sectionId) || !COMPONENTS.includes(type)) {
      throw httpError(400, `Locked slot ${index + 1} must include a valid courseId, type, and sectionId.`);
    }
    byKey.set(`${courseId}:${type}`, { courseId, type, sectionId });
  });

  return [...byKey.values()];
}

async function loadEligibleOfferingsForTerm(termId, student, session = null) {
  const applicableMajors = student.major === E.MAJORS.UNDECLARED
    ? ['ALL']
    : ['ALL', student.major];
  const options = session ? { session } : undefined;
  const query = CourseOffering.find({
    term: termId,
    status: E.PUBLICATION_STATUS.PUBLISHED,
    eligibleGroups: {
      $elemMatch: {
        major: { $in: applicableMajors },
        semester: student.currentSemester,
      },
    },
  }, null, options)
    .populate({
      path: 'course',
      match: { isArchived: false },
      select: ELIGIBLE_COURSE_FIELDS,
      populate: { path: 'prerequisites', select: 'code name', options },
      options,
    })
    .lean();
  return query;
}

async function loadCompanionCourses(schedule, extraCourses = [], session = null) {
  const ids = liveItems(schedule)
    .filter((i) => !isBachelorProjectItem(i))
    .map((i) => i.course);
  const existing = ids.length
    ? await Course.find({ _id: { $in: ids } }).select('code courseType discipline').session(session).lean()
    : [];
  return [...existing, ...extraCourses];
}

function buildGridEventsForAlternative(alternative, offeringMap) {
  const events = [];
  (alternative.assignments || []).forEach((assignment) => {
    const offering = offeringMap.get(assignment.courseId);
    COMPONENTS.forEach((type) => {
      const section = assignment.sectionObjects?.[type];
      if (!section?.meetings?.length) return;
      section.meetings.forEach((meeting) => {
        events.push({
          courseCode: assignment.courseCode,
          courseName: assignment.courseName,
          type,
          slotLabel: section.label || `Group ${section.groupNumber}`,
          startTime: meeting.startTime || minutesToHHmm(meeting.startMinute),
          endTime: meeting.endTime || minutesToHHmm(meeting.endMinute),
          day: meeting.day,
          room: meeting.room,
          creditHours: assignment.creditHours,
          instructors: offering?.instructors || [],
          sectionInstructor: section.instructor ? {
            fullName: section.instructor.fullName,
            user: section.instructor.user,
          } : null,
        });
      });
    });
  });
  return events;
}

function formatSectionDetail(section, heldSet, isLocked) {
  if (!section) return null;
  const capacity = Number(section.capacity || 0);
  const assignedCount = Number(section.assignedCount || 0);
  return {
    id: idOf(section),
    type: section.type,
    label: section.label || null,
    groupNumber: section.groupNumber,
    displayLabel: sectionLabel(section),
    cohort: section.major ? { major: section.major, semester: section.semester, studyGroup: section.studyGroup } : null,
    instructor: section.instructor?.fullName || null,
    meetings: (section.meetings || []).map((m) => ({
      day: m.day,
      startMinute: m.startMinute,
      endMinute: m.endMinute,
      startTime: m.startTime || minutesToHHmm(m.startMinute),
      endTime: m.endTime || minutesToHHmm(m.endMinute),
      room: m.room,
    })),
    capacity,
    assignedCount,
    remainingSeats: effectiveRemainingSeats(section, heldSet),
    locked: Boolean(isLocked),
  };
}

/* ------------------------------------------------------------------ */
/* Preview                                                             */
/* ------------------------------------------------------------------ */

export async function previewAutoSchedule(studentId, rawOptions = {}, staff) {
  assertCanBuildDrafts(staff);
  if (!isValidId(studentId)) throw httpError(400, 'Invalid student ID.');

  const effectiveTermId = await resolveStudentTermId(studentId, rawOptions?.termId);
  const ctx = await loadAdvisingContext(studentId, effectiveTermId, { user: staff });
  assertDraftChangeAllowed(ctx);
  assertEditableSchedule(ctx.schedule);

  if (rawOptions?.scheduleId) {
    if (!isValidId(rawOptions.scheduleId)) throw httpError(400, 'Invalid schedule ID.');
    if (!ctx.schedule || String(ctx.schedule._id) !== String(rawOptions.scheduleId)) {
      throw httpError(409, 'This is no longer the current draft schedule. Reload the schedule and try again.');
    }
  }

  const existingItems = liveItems(ctx.schedule);
  const requestedMode = rawOptions?.courseMode
    ? String(rawOptions.courseMode)
    : (existingItems.length > 0 ? 'draft' : 'auto_fill');
  if (!COURSE_MODES.includes(requestedMode)) {
    throw httpError(400, `Course mode must be one of: ${COURSE_MODES.join(', ')}.`);
  }

  const lockedSlots = normalizeLockedSlots(rawOptions?.lockedSlots, ctx.schedule, Boolean(rawOptions?.lockAssigned));
  const maxAlternatives = rawOptions?.maxAlternatives != null ? Number(rawOptions.maxAlternatives) : 3;
  if (!Number.isInteger(maxAlternatives) || maxAlternatives < 1 || maxAlternatives > 5) {
    throw httpError(400, 'maxAlternatives must be a whole number from 1 to 5.');
  }

  // Load term-scoped student preferences and eligible course options.
  const [preferenceDoc, eligibleOfferings] = await Promise.all([
    SchedulingPreference.findOne({ student: ctx.student._id, term: ctx.term._id })
      .populate('items.course', 'code name')
      .lean(),
    loadEligibleOfferingsForTerm(ctx.term._id, ctx.student),
  ]);

  const sortedPreferences = [...(preferenceDoc?.items || [])]
    .sort((a, b) => (a.priority || 999) - (b.priority || 999));

  const eligibleList = eligibleCoursesForSchedule({
    student: ctx.student,
    term: ctx.term,
    offerings: eligibleOfferings,
    attempts: ctx.attempts,
    approvedRemovalCourseIds: ctx.approvedRemovalCourseIds,
    scheduleItems: existingItems,
  });

  const existingCourseIds = new Set(existingItems.map((i) => idOf(i.course)));
  const approvedExtraHours = ctx.isProbation ? 0 : (ctx.schedule?.credit?.approvedExtraHours || 0);
  const allowedHours = ctx.allowance.allowance + approvedExtraHours;
  const draftHasProject = hasBachelorProjectItem(ctx.schedule);
  const existingCompanions = draftHasProject ? await loadCompanionCourses(ctx.schedule) : [];

  let coursesToAdd = [];
  let skippedCourses = [];

  if (requestedMode === 'draft') {
    if (!existingItems.length) {
      throw httpError(400, 'This draft has no courses yet. Add courses first or use auto-fill mode.');
    }
  } else if (requestedMode === 'auto_fill') {
    const filled = selectCoursesForAutoFill({
      mandatory: ctx.mandatory,
      eligible: eligibleList,
      existingItems,
      offeredCourseIds: ctx.offeredCourseIds,
      allowance: ctx.allowance.allowance,
      approvedExtraHours,
      isProbation: ctx.isProbation,
      hasBachelorProject: draftHasProject,
      existingCompanionCourses: existingCompanions,
      companionLimits: ctx.policy.companionLimits,
      preferences: sortedPreferences,
      targetCredits: rawOptions?.targetCredits ?? null,
      maxCourses: rawOptions?.maxCourses ?? null,
    });
    coursesToAdd = filled.coursesToAdd;
    skippedCourses = filled.skippedCourses;
  } else if (requestedMode === 'selected_courses') {
    const rawIds = rawOptions?.courseIds;
    if (!Array.isArray(rawIds) || !rawIds.length) {
      throw httpError(400, 'Select at least one course to generate a timetable.');
    }
    if (rawIds.length > MAX_SELECTED_COURSES) {
      throw httpError(400, `Select at most ${MAX_SELECTED_COURSES} courses at a time.`);
    }
    const requestedIds = rawIds.map(String);
    if (requestedIds.some((id) => !isValidId(id))) throw httpError(400, 'Invalid course ID.');
    if (new Set(requestedIds).size !== requestedIds.length) {
      throw httpError(400, 'A course cannot be selected twice.');
    }

    const mandatoryById = new Map(ctx.mandatory.map((c) => [c.courseId, c]));
    const eligibleById = new Map(eligibleList.map((c) => [c.id, c]));

    const newIds = requestedIds.filter((id) => !existingCourseIds.has(id));
    const newMandatory = [];
    const newEligible = [];
    const problems = [];

    newIds.forEach((id) => {
      if (mandatoryById.has(id)) {
        if (!ctx.offeredCourseIds.has(id)) {
          problems.push(`${mandatoryById.get(id).courseCode} has no published offering in ${ctx.term.name}.`);
        } else {
          newMandatory.push(mandatoryById.get(id));
        }
      } else if (eligibleById.has(id)) {
        newEligible.push(eligibleById.get(id));
      } else {
        problems.push(`Course ${id} is neither an offered mandatory course nor currently eligible for this student.`);
      }
    });
    if (problems.length) throw httpError(409, problems.join(' '), problems);

    // Req 63: cannot add eligible courses while any offered mandatory course remains unselected.
    const selectedMandatoryIds = new Set([
      ...existingCourseIds,
      ...newMandatory.map((c) => c.courseId),
    ]);
    const stillMissingMandatory = ctx.mandatory.filter(
      (c) => ctx.offeredCourseIds.has(c.courseId) && !selectedMandatoryIds.has(c.courseId),
    );
    if (newEligible.length > 0 && stillMissingMandatory.length > 0) {
      throw httpError(
        409,
        `Include the mandatory courses first (Req 63): ${stillMissingMandatory.map((c) => c.courseCode).join(', ')}.`,
      );
    }

    const totalAddedHours = sumHours(newMandatory) + sumHours(newEligible);
    const projectedHours = sumHours(existingItems) + totalAddedHours;
    if (!draftHasProject && projectedHours > allowedHours) {
      throw httpError(
        409,
        `Selected courses total ${projectedHours} credit hours, exceeding the ${allowedHours}-hour allowance.`,
      );
    }
    if (draftHasProject && ctx.isProbation && (newMandatory.length + newEligible.length) > 0) {
      throw httpError(409, 'Probation students cannot take companion courses with the bachelor project.');
    }

    if (draftHasProject && (newMandatory.length + newEligible.length) > 0) {
      const addedDocs = await Course.find({
        _id: { $in: [...newMandatory.map((c) => c.courseId), ...newEligible.map((c) => c.id)] },
      }).select('code courseType discipline').lean();
      const compProblems = bachelorCompanionProblems(
        [...existingCompanions, ...addedDocs],
        ctx.policy.companionLimits,
      );
      if (compProblems.length) throw httpError(409, compProblems.join(' '), compProblems);
    }

    coursesToAdd = [
      ...newMandatory.map((c) => ({
        courseId: c.courseId,
        courseCode: c.courseCode,
        courseName: c.courseName,
        creditHours: Number(c.creditHours || 0),
        source: E.SCHEDULE_ITEM_SOURCES.MANDATORY,
        isMandatory: true,
      })),
      ...newEligible.map((c) => ({
        courseId: c.id,
        courseCode: c.code,
        courseName: c.name,
        creditHours: Number(c.creditHours || 0),
        source: E.SCHEDULE_ITEM_SOURCES.ELIGIBLE,
        isMandatory: false,
      })),
    ];
  }

  // Build unified target course list (existing draft items + coursesToAdd).
  const targetCourseIds = [
    ...existingItems.map((i) => idOf(i.course)),
    ...coursesToAdd.map((c) => c.courseId),
  ];

  const availableMandatory = ctx.mandatory
    .filter((c) => ctx.offeredCourseIds.has(c.courseId) && !existingCourseIds.has(c.courseId))
    .map((c) => ({
      courseId: c.courseId,
      code: c.courseCode,
      name: c.courseName,
      creditHours: Number(c.creditHours || 0),
      source: E.SCHEDULE_ITEM_SOURCES.MANDATORY,
      isMandatory: true,
    }));

  const availableEligible = eligibleList
    .filter((c) => !existingCourseIds.has(c.id))
    .map((c) => ({
      courseId: c.id,
      code: c.code,
      name: c.name,
      creditHours: Number(c.creditHours || 0),
      courseType: c.courseType,
      recommendedSemester: c.recommendedSemester,
      source: E.SCHEDULE_ITEM_SOURCES.ELIGIBLE,
      isMandatory: false,
    }));

  if (!targetCourseIds.length) {
    return {
      student: { id: idOf(ctx.student), fullName: ctx.student.fullName, studentId: ctx.student.studentId },
      term: { id: idOf(ctx.term), name: ctx.term.name },
      scheduleId: ctx.schedule ? idOf(ctx.schedule) : null,
      draftVersion: computeDraftFingerprint(ctx.schedule),
      courseMode: requestedMode,
      credit: {
        standardAllowance: ctx.allowance.allowance,
        approvedExtraHours,
        allowedHours,
        currentSelectedHours: sumHours(existingItems),
        projectedSelectedHours: sumHours(existingItems),
        remainingHours: allowedHours - sumHours(existingItems),
      },
      coursesToAdd: [],
      skippedCourses,
      currentAssignedSlots: [],
      availableCourses: { mandatory: availableMandatory, eligible: availableEligible },
      preferencesUsed: sortedPreferences.map((p, idx) => ({
        id: idOf(p._id) || `pref-${idx + 1}`,
        kind: p.kind,
        priority: p.priority,
        label: describePreference(p),
      })),
      completeFound: false,
      searchIncomplete: false,
      diagnostics: [{
        code: 'no_courses_available',
        message: 'No eligible or mandatory courses are available to schedule within the student\'s allowance this term.',
      }],
      alternatives: [],
    };
  }

  // Load full course contactHours, published offerings, and sections for all target courses.
  const [courseDocs, offeringDocs] = await Promise.all([
    Course.find({ _id: { $in: targetCourseIds } })
      .select('code name creditHours contactHours courseType discipline')
      .lean(),
    CourseOffering.find({
      term: ctx.term._id,
      course: { $in: targetCourseIds },
      status: E.PUBLICATION_STATUS.PUBLISHED,
    }).select('_id course instructors status term').lean(),
  ]);

  const courseById = new Map(courseDocs.map((c) => [idOf(c), c]));
  const offeringByCourseId = new Map(offeringDocs.map((o) => [idOf(o.course), o]));
  const offeringIds = offeringDocs.map((o) => o._id);
  const allSections = offeringIds.length
    ? await Section.find({ offering: { $in: offeringIds } }).select(SLOT_FIELDS).lean()
    : [];

  const sectionsByOffering = new Map();
  allSections.forEach((sec) => {
    const key = idOf(sec.offering);
    if (!sectionsByOffering.has(key)) sectionsByOffering.set(key, []);
    sectionsByOffering.get(key).push(sec);
  });

  const solverCourses = [
    ...existingItems.map((item) => {
      const courseId = idOf(item.course);
      const doc = courseById.get(courseId);
      const offering = offeringByCourseId.get(courseId);
      return {
        itemId: idOf(item._id),
        courseId,
        courseCode: item.courseCode,
        courseName: doc?.name || '',
        creditHours: Number(item.creditHours ?? doc?.creditHours ?? 0),
        offeringId: offering ? idOf(offering) : idOf(item.offering),
        source: item.source,
        isMandatory: Boolean(item.isMandatory),
        contactHours: doc?.contactHours || { lecture: 0, tutorial: 0, lab: 0 },
      };
    }),
    ...coursesToAdd.map((added) => {
      const doc = courseById.get(added.courseId);
      const offering = offeringByCourseId.get(added.courseId);
      return {
        itemId: null,
        courseId: added.courseId,
        courseCode: added.courseCode,
        courseName: doc?.name || added.courseName || '',
        creditHours: Number(added.creditHours ?? doc?.creditHours ?? 0),
        offeringId: offering ? idOf(offering) : idOf(ctx.offeringByCourse.get(added.courseId)),
        source: added.source,
        isMandatory: Boolean(added.isMandatory),
        contactHours: doc?.contactHours || { lecture: 0, tutorial: 0, lab: 0 },
      };
    }),
  ];

  const heldSet = collectHeldSectionIds(ctx.schedule);
  const sectionByIdAll = new Map(allSections.map((sec) => [idOf(sec), sec]));
  const currentAssignedSlots = [];
  existingItems.forEach((item) => {
    const courseId = idOf(item.course);
    COMPONENTS.forEach((type) => {
      const secId = idOf(item.sections?.[type]);
      if (!secId) return;
      const sec = sectionByIdAll.get(secId);
      currentAssignedSlots.push({
        itemId: idOf(item._id),
        courseId,
        courseCode: item.courseCode,
        type,
        sectionId: secId,
        displayLabel: sec ? sectionLabel(sec) : `${type} slot`,
        meetings: (sec?.meetings || []).map((m) => ({
          day: m.day,
          startTime: m.startTime || minutesToHHmm(m.startMinute),
          endTime: m.endTime || minutesToHHmm(m.endMinute),
          room: m.room,
        })),
      });
    });
  });
  const lockKeySet = new Set(lockedSlots.map((l) => `${l.courseId}:${l.type}:${l.sectionId}`));

  const solved = solveTimetableAlternatives({
    courses: solverCourses,
    sectionsByOffering,
    preferences: sortedPreferences,
    lockedSlots,
    heldSectionIds: heldSet,
    maxAlternatives,
  });

  const projectedSelectedHours = solverCourses.reduce((sum, c) => sum + Number(c.creditHours || 0), 0);

  const formattedAlternatives = solved.alternatives.map((alt) => ({
    rank: alt.rank,
    isPartial: alt.isPartial,
    assignedCount: alt.assignedCount,
    requiredCount: alt.requiredCount,
    metrics: alt.metrics,
    unassignedComponents: alt.unassignedComponents,
    events: buildGridEventsForAlternative(alt, offeringByCourseId),
    assignments: alt.assignments.map((a) => ({
      itemId: a.itemId,
      courseId: a.courseId,
      courseCode: a.courseCode,
      courseName: a.courseName,
      creditHours: a.creditHours,
      source: a.source,
      isMandatory: a.isMandatory,
      sections: a.sections,
      sectionDetails: {
        lecture: formatSectionDetail(
          a.sectionObjects.lecture,
          heldSet,
          lockKeySet.has(`${a.courseId}:lecture:${a.sections.lecture}`),
        ),
        tutorial: formatSectionDetail(
          a.sectionObjects.tutorial,
          heldSet,
          lockKeySet.has(`${a.courseId}:tutorial:${a.sections.tutorial}`),
        ),
        lab: formatSectionDetail(
          a.sectionObjects.lab,
          heldSet,
          lockKeySet.has(`${a.courseId}:lab:${a.sections.lab}`),
        ),
      },
    })),
  }));

  return {
    student: { id: idOf(ctx.student), fullName: ctx.student.fullName, studentId: ctx.student.studentId },
    term: { id: idOf(ctx.term), name: ctx.term.name },
    scheduleId: ctx.schedule ? idOf(ctx.schedule) : null,
    draftVersion: computeDraftFingerprint(ctx.schedule),
    courseMode: requestedMode,
    credit: {
      standardAllowance: ctx.allowance.allowance,
      approvedExtraHours,
      allowedHours,
      currentSelectedHours: sumHours(existingItems),
      projectedSelectedHours,
      remainingHours: allowedHours - projectedSelectedHours,
    },
    coursesToAdd,
    skippedCourses,
    currentAssignedSlots,
    availableCourses: { mandatory: availableMandatory, eligible: availableEligible },
    preferencesUsed: sortedPreferences.map((p, idx) => ({
      id: idOf(p._id) || `pref-${idx + 1}`,
      kind: p.kind,
      priority: p.priority,
      label: describePreference(p),
    })),
    completeFound: solved.completeFound,
    searchIncomplete: solved.searchIncomplete,
    diagnostics: solved.diagnostics,
    alternatives: formattedAlternatives,
  };
}

/* ------------------------------------------------------------------ */
/* Transactional Apply                                                 */
/* ------------------------------------------------------------------ */

async function loadAdvisingContextSequential(studentId, termId, user, session) {
  const student = await Student.findById(studentId).session(session).lean();
  if (!student) throw httpError(404, 'Student not found.');
  assertStudentDirectoryAccess(user, student);
  if (student.studentType !== E.STUDENT_TYPES.ADVISING) {
    throw httpError(409, `${student.fullName} is a normal student; advising details apply to advising students only.`);
  }

  const term = termId
    ? await AcademicTerm.findById(termId).session(session)
    : await AcademicTerm.findOne({ isCurrent: true }).session(session);
  if (!term) throw httpError(404, termId ? 'Academic term not found.' : 'No current academic term has been set.');

  const policy = await loadPolicy(session);
  const attempts = await CourseAttempt.find({ student: student._id }).session(session).lean();
  const approvedRemovalCourseIds = (
    await MandatoryCourseRemovalRequest.distinct('course', {
      student: student._id,
      term: term._id,
      'decision.status': E.DECISION_STATUS.APPROVED,
    }).session(session)
  ).map(String);
  const schedule = await latestAdvisingSchedule(student._id, term._id, session);
  const offerings = await CourseOffering.find({
    term: term._id,
    status: E.PUBLICATION_STATUS.PUBLISHED,
  }).select('_id course').session(session).lean();
  const program = await Program.findOne({ major: student.major }).session(session).lean();

  const isProbation = isOnProbation(student, policy.probationThreshold);
  const allowance = creditAllowance({ currentSemester: student.currentSemester, isProbation }, policy);

  return {
    student,
    term,
    policy,
    program,
    attempts,
    isProbation,
    allowance,
    schedule,
    approvedRemovalCourseIds,
    mandatory: mandatoryCandidates(attempts, approvedRemovalCourseIds),
    offeredCourseIds: new Set(offerings.map((o) => String(o.course))),
    offeringByCourse: new Map(offerings.map((o) => [String(o.course), o._id])),
  };
}

async function applyRegisteredProjectInTx(ctx, draft, user, session) {
  const registration = ctx.student.bachelorProjectRegistration;
  if (!registration || String(registration.term) !== String(ctx.term._id) || hasBachelorProjectItem(draft)) {
    return false;
  }
  const rules = { ...DEFAULT_BACHELOR_RULES, ...(ctx.program?.bachelorEligibility || {}) };
  const curriculum = await curriculumFor(ctx.student.major, session);
  const projectIds = await bachelorProjectCourseIds(session);
  const eligibility = bachelorEligibility({
    student: ctx.student,
    attempts: ctx.attempts,
    curriculumCourses: curriculum,
    rules,
    isProbation: ctx.isProbation,
    bachelorProjectCourseIds: projectIds,
  });
  if (!eligibility.eligible) return false;

  const majors = ctx.student.major === E.MAJORS.UNDECLARED ? ['ALL'] : [ctx.student.major, 'ALL'];
  const projects = await Course.find({ isBachelorProject: true, isArchived: { $ne: true } })
    .select('code name creditHours placements').session(session).lean();
  const offered = projects.filter(
    (c) => ((c.placements || []).some((p) => majors.includes(p.major)) || !(c.placements || []).length)
      && ctx.offeredCourseIds.has(String(c._id)),
  );
  if (!offered.length) return false;
  const project = offered.find((c) => c.placements?.some((p) => p.major === ctx.student.major)) || offered[0];

  draft.items.push({
    course: project._id,
    courseCode: project.code,
    creditHours: ctx.allowance.allowance,
    offering: ctx.offeringByCourse.get(String(project._id)),
    source: E.SCHEDULE_ITEM_SOURCES.BACHELOR_PROJECT,
    isMandatory: false,
    isRepeated: ctx.attempts.some((a) => String(a.course) === String(project._id)),
    state: E.SCHEDULE_ITEM_STATES.ACTIVE,
    bachelorProjectSeason: registration.season,
    addedBy: user._id,
    addedAt: new Date(),
  });
  return true;
}

export async function applyAutoSchedule(studentId, rawPayload = {}, staff) {
  assertCanBuildDrafts(staff);
  if (!isValidId(studentId)) throw httpError(400, 'Invalid student ID.');

  const rawAssignments = rawPayload?.assignments;
  if (!Array.isArray(rawAssignments)) {
    throw httpError(400, 'Provide the timetable assignments to apply.');
  }
  const rawCoursesToAdd = Array.isArray(rawPayload?.coursesToAdd) ? rawPayload.coursesToAdd : [];
  const expectedDraftVersion = rawPayload?.expectedDraftVersion != null
    ? String(rawPayload.expectedDraftVersion)
    : null;
  const rawLocks = Array.isArray(rawPayload?.lockedSlots) ? rawPayload.lockedSlots : [];

  const session = await mongoose.startSession();
  let outcome;

  try {
    await session.withTransaction(async () => {
      const effectiveTermId = await resolveStudentTermId(studentId, rawPayload?.termId, session);
      const ctx = await loadAdvisingContextSequential(studentId, effectiveTermId, staff, session);

      if (ctx.student.enrollmentStatus === E.ENROLLMENT_STATUS.INACTIVE) {
        throw httpError(409, `${ctx.student.fullName} is not actively enrolled, so no schedule can be built.`);
      }
      assertTermNotEnded(ctx.term);
      assertBeforeDeadline(ctx.term, E.TERM_DEADLINES.ADVISING);
      if (!ctx.allowance.defined) {
        throw httpError(409, `${ctx.allowance.message} Ask an administrator to add it to the settings.`);
      }
      assertEditableSchedule(ctx.schedule);

      if (rawPayload?.scheduleId) {
        if (!isValidId(rawPayload.scheduleId)) throw httpError(400, 'Invalid schedule ID.');
        if (!ctx.schedule || String(ctx.schedule._id) !== String(rawPayload.scheduleId)) {
          throw httpError(409, 'The draft schedule changed since this preview was generated. Refresh options and try again.');
        }
      }

      const currentFingerprint = computeDraftFingerprint(ctx.schedule);
      if (expectedDraftVersion !== null && expectedDraftVersion !== currentFingerprint) {
        throw httpError(409, 'The draft schedule changed since this preview was generated. Refresh options and try again.');
      }

      // Capture seats currently held by this student's draft BEFORE mutating items.
      const oldSectionIds = [...collectHeldSectionIds(ctx.schedule)];

      // Open a new draft if needed (respecting Req 60 registered bachelor project).
      const draft = prepareDraft(ctx, staff);
      const created = draft.isNew;
      const registeredProjectAdded = created
        ? await applyRegisteredProjectInTx(ctx, draft, staff, session)
        : false;

      // Validate and add any new courses requested by the preview.
      const addedCourseCodes = [];
      if (rawCoursesToAdd.length > 0) {
        const existingIds = new Set(liveItems(draft).map((item) => idOf(item.course)));
        const toProcess = rawCoursesToAdd
          .map((entry) => ({
            courseId: String(entry?.courseId || entry || ''),
            source: entry?.source || null,
          }))
          .filter((entry) => !existingIds.has(entry.courseId));

        if (toProcess.some((entry) => !isValidId(entry.courseId))) {
          throw httpError(400, 'Invalid course ID in coursesToAdd.');
        }

        const mandatoryById = new Map(ctx.mandatory.map((c) => [c.courseId, c]));
        const eligibleOfferings = await loadEligibleOfferingsForTerm(ctx.term._id, ctx.student, session);
        const eligibleList = eligibleCoursesForSchedule({
          student: ctx.student,
          term: ctx.term,
          offerings: eligibleOfferings,
          attempts: ctx.attempts,
          approvedRemovalCourseIds: ctx.approvedRemovalCourseIds,
          scheduleItems: liveItems(draft),
        });
        const eligibleById = new Map(eligibleList.map((c) => [c.id, c]));

        const newMandatoryIds = [];
        const newEligibleIds = [];
        toProcess.forEach((entry) => {
          if (mandatoryById.has(entry.courseId)) {
            if (!ctx.offeredCourseIds.has(entry.courseId)) {
              throw httpError(409, `${mandatoryById.get(entry.courseId).courseCode} no longer has a published offering in ${ctx.term.name}.`);
            }
            newMandatoryIds.push(entry.courseId);
          } else if (eligibleById.has(entry.courseId)) {
            if (!ctx.offeredCourseIds.has(entry.courseId)) {
              throw httpError(409, `${eligibleById.get(entry.courseId).code} no longer has a published offering in ${ctx.term.name}.`);
            }
            newEligibleIds.push(entry.courseId);
          } else {
            throw httpError(409, 'One of the proposed courses is no longer eligible for this student. Refresh options and try again.');
          }
        });

        const addedCourseDocs = await Course.find({
          _id: { $in: [...newMandatoryIds, ...newEligibleIds] },
          isArchived: { $ne: true },
        }).select('code name creditHours contactHours courseType discipline').session(session).lean();
        const addedById = new Map(addedCourseDocs.map((c) => [idOf(c), c]));

        const approvedExtraHours = ctx.isProbation ? 0 : (draft.credit?.approvedExtraHours || 0);
        const allowedHours = ctx.allowance.allowance + approvedExtraHours;

        if (newMandatoryIds.length > 0) {
          const mandDocs = newMandatoryIds.map((id) => addedById.get(id)).filter(Boolean);
          const mandProblems = mandatoryAdditionProblems(draft, mandDocs, allowedHours, {
            canReceiveExtraHours: !ctx.isProbation,
          });
          if (mandProblems.length) throw httpError(409, mandProblems.join(' '), mandProblems);

          if (hasBachelorProjectItem(draft)) {
            const compProblems = bachelorCompanionProblems(
              await loadCompanionCourses(draft, mandDocs, session),
              ctx.policy.companionLimits,
            );
            if (compProblems.length) throw httpError(409, compProblems.join(' '), compProblems);
          }

          mandDocs.forEach((course) => {
            draft.items.push({
              course: course._id,
              courseCode: course.code,
              creditHours: course.creditHours,
              offering: ctx.offeringByCourse.get(idOf(course)),
              source: E.SCHEDULE_ITEM_SOURCES.MANDATORY,
              isMandatory: true,
              isRepeated: true,
              state: E.SCHEDULE_ITEM_STATES.ACTIVE,
              addedBy: staff._id,
              addedAt: new Date(),
            });
            addedCourseCodes.push(course.code);
          });
        }

        if (newEligibleIds.length > 0) {
          const missingMandatory = unselectedMandatory(ctx.mandatory, draft, ctx.offeredCourseIds);
          if (missingMandatory.length) {
            throw httpError(409, `Add the mandatory courses first (Req 63): ${missingMandatory.map((c) => c.courseCode).join(', ')}.`);
          }
          // eslint-disable-next-line no-restricted-syntax
          for (const courseId of newEligibleIds) {
            const course = addedById.get(courseId);
            if (!course) throw httpError(409, 'One of the proposed courses is no longer available.');
            const eligProblems = eligibleAdditionProblems(draft, course, allowedHours, {
              canReceiveExtraHours: !ctx.isProbation,
            });
            if (eligProblems.length) throw httpError(409, eligProblems.join(' '), eligProblems);
            if (hasBachelorProjectItem(draft)) {
              // eslint-disable-next-line no-await-in-loop
              const compProblems = bachelorCompanionProblems(
                // eslint-disable-next-line no-await-in-loop
                await loadCompanionCourses(draft, [course], session),
                ctx.policy.companionLimits,
              );
              if (compProblems.length) throw httpError(409, compProblems.join(' '), compProblems);
            }
            draft.items.push({
              course: course._id,
              courseCode: course.code,
              creditHours: course.creditHours,
              offering: ctx.offeringByCourse.get(idOf(course)),
              source: E.SCHEDULE_ITEM_SOURCES.ELIGIBLE,
              isMandatory: false,
              isRepeated: ctx.attempts.some((a) => String(a.course) === String(course._id)),
              state: E.SCHEDULE_ITEM_STATES.ACTIVE,
              addedBy: staff._id,
              addedAt: new Date(),
            });
            addedCourseCodes.push(course.code);
          }
        }
      }

      const items = liveItems(draft);
      if (!items.length) throw httpError(400, 'There are no courses in the draft to assign slots to.');

      // Index live items by courseId and load their courses + requested sections.
      const itemByCourseId = new Map(items.map((item) => [idOf(item.course), item]));
      const assignmentByCourseId = new Map();
      rawAssignments.forEach((entry, index) => {
        const courseId = String(entry?.courseId || '');
        if (!isValidId(courseId)) throw httpError(400, `Assignment ${index + 1} has an invalid courseId.`);
        assignmentByCourseId.set(courseId, entry?.sections || {});
      });

      // Verify locked slots are preserved in the submitted assignments.
      // Concurrent edits to previously assigned slots are already guarded by `expectedDraftVersion`.
      const validatedLocks = normalizeLockedSlots(rawLocks);
      validatedLocks.forEach((lock) => {
        const item = itemByCourseId.get(lock.courseId);
        if (!item) throw httpError(409, 'A locked slot belongs to a course that is no longer in the draft.');
        const proposed = assignmentByCourseId.get(lock.courseId);
        if (!proposed || String(proposed[lock.type] || '') !== lock.sectionId) {
          throw httpError(409, 'The selected timetable does not preserve every locked slot.');
        }
      });

      // Collect all requested section IDs and verify them inside the transaction.
      const requestedSectionIds = new Set();
      assignmentByCourseId.forEach((sections) => {
        COMPONENTS.forEach((type) => {
          const secId = sections?.[type];
          if (secId == null || secId === '') return;
          if (!isValidId(secId)) throw httpError(400, `Invalid ${type} section ID.`);
          requestedSectionIds.add(String(secId));
        });
      });

      const courseDocs = await Course.find({ _id: { $in: [...itemByCourseId.keys()] } })
        .select('code name contactHours').session(session).lean();
      const courseById = new Map(courseDocs.map((c) => [idOf(c), c]));

      const sectionDocs = requestedSectionIds.size
        ? await Section.find({ _id: { $in: [...requestedSectionIds] } }).select(SLOT_FIELDS).session(session).lean()
        : [];
      const sectionById = new Map(sectionDocs.map((s) => [idOf(s), s]));

      // Apply requested section IDs onto draft items (validating offering & type ownership).
      let assignedCount = 0;
      let requiredCount = 0;
      const clashBlocks = [];

      items.forEach((item) => {
        const courseId = idOf(item.course);
        const course = courseById.get(courseId);
        const proposed = assignmentByCourseId.get(courseId);

        COMPONENTS.forEach((type) => {
          const needed = requiredMeetingCount(course, type) > 0;
          if (needed) requiredCount += 1;

          if (proposed && Object.prototype.hasOwnProperty.call(proposed, type)) {
            const rawSecId = proposed[type];
            if (rawSecId == null || rawSecId === '') {
              item.sections[type] = null;
            } else {
              if (!needed) {
                throw httpError(400, `${item.courseCode} does not require a ${type} slot.`);
              }
              const sec = sectionById.get(String(rawSecId));
              if (!sec || idOf(sec.offering) !== idOf(item.offering) || sec.type !== type) {
                throw httpError(409, `One of the proposed ${item.courseCode} ${type} slots is no longer available in this offering. Refresh options and try again.`);
              }
              item.sections[type] = sec._id;
            }
          }

          const finalSecId = idOf(item.sections?.[type]);
          if (finalSecId) {
            if (needed) assignedCount += 1;
            const sec = sectionById.get(finalSecId);
            if (sec) {
              clashBlocks.push({
                label: sectionLabel(sec, item.courseCode),
                meetings: sec.meetings || [],
              });
            }
          }
        });
      });

      // Also include any pre-existing sections on items untouched by `rawAssignments` in the clash check.
      const missingForClash = [];
      items.forEach((item) => {
        COMPONENTS.forEach((type) => {
          const secId = idOf(item.sections?.[type]);
          if (secId && !sectionById.has(secId)) missingForClash.push({ item, secId });
        });
      });
      if (missingForClash.length) {
        const extraSecs = await Section.find({ _id: { $in: missingForClash.map((m) => m.secId) } })
          .select(SLOT_FIELDS).session(session).lean();
        const extraMap = new Map(extraSecs.map((s) => [idOf(s), s]));
        missingForClash.forEach(({ item, secId }) => {
          const sec = extraMap.get(secId);
          if (sec) {
            clashBlocks.push({ label: sectionLabel(sec, item.courseCode), meetings: sec.meetings || [] });
          }
        });
      }

      const clashes = findClashes(clashBlocks);
      if (clashes.length) {
        const first = clashes[0];
        throw httpError(
          409,
          `${first.first.label} clashes with ${first.second.label} on ${describeMeeting(first.meeting)}. Refresh options and try again.`,
        );
      }

      // Compute net seat changes and apply atomically (409 + full rollback if any seat is full).
      const newSectionIds = [...collectHeldSectionIds(draft)];
      const deltas = addSeatDeltas(new Map(), oldSectionIds, newSectionIds);
      await adjustSeats(deltas, session);

      // Keep allowance & bachelor-project credit snapshot consistent with advisingDraftService.saveDraft().
      draft.set('credit.standardAllowance', ctx.allowance.allowance);
      liveItems(draft).filter(isBachelorProjectItem).forEach((item) => {
        if (item.creditHours !== ctx.allowance.allowance) item.creditHours = ctx.allowance.allowance;
      });
      try {
        await draft.save({ session });
      } catch (error) {
        if (error?.name === 'VersionError') {
          throw httpError(409, 'Someone else changed this schedule at the same time. Refresh options and try again.');
        }
        if (error?.code === 11000 && created) {
          throw httpError(409, 'A draft for this student was just opened by someone else. Reload it and try again.');
        }
        throw error;
      }

      // Refresh live validation snapshot inside the transaction.
      const populated = await populateForValidation(Schedule.findById(draft._id).session(session), session);
      const validation = await validateAdvisingSchedule(populated, { session });
      await Schedule.updateOne({ _id: draft._id }, { $set: { validation } }, { session });

      if (created) {
        await ScheduleActivity.create([{
          student: ctx.student._id,
          studentId: ctx.student.studentId,
          studentName: ctx.student.fullName,
          schedule: draft._id,
          term: ctx.term._id,
          scheduleRevision: draft.revision,
          action: E.SCHEDULE_ACTIVITY_ACTIONS.CREATED,
          actor: personSnapshot(staff),
        }], { session });
      }
      if (registeredProjectAdded) {
        await Student.updateOne(
          { _id: ctx.student._id },
          { $set: { bachelorProjectRegistration: null } },
          { session },
        );
      }
      await WorkflowService.recomputeForTerm([ctx.student._id], ctx.term._id, session);

      const unassignedCount = Math.max(0, requiredCount - assignedCount);
      const parts = [];
      if (addedCourseCodes.length) {
        parts.push(`added ${addedCourseCodes.length} course${addedCourseCodes.length === 1 ? '' : 's'}`);
      }
      if (requiredCount > 0) {
        parts.push(`assigned ${assignedCount} of ${requiredCount} slot${requiredCount === 1 ? '' : 's'}`);
      }
      const baseSummary = parts.length
        ? `Auto-generated timetable applied (${parts.join(', ')}).`
        : 'Auto-generated timetable applied.';
      const partialNote = unassignedCount > 0
        ? ` ${unassignedCount} slot${unassignedCount === 1 ? '' : 's'} remain unassigned for manual review.`
        : '';

      outcome = {
        created,
        message: `${baseSummary}${partialNote}`,
        scheduleId: draft._id,
        studentId: ctx.student._id,
        addedCourses: addedCourseCodes,
        assignedCount,
        requiredCount,
        unassignedCount,
      };
    });
  } finally {
    await session.endSession();
  }

  const schedule = await fetchAndFormatSchedule(
    String(outcome.studentId),
    staff.role,
    String(outcome.scheduleId),
  );

  return {
    created: outcome.created,
    message: outcome.message,
    scheduleId: outcome.scheduleId,
    addedCourses: outcome.addedCourses,
    assignedCount: outcome.assignedCount,
    requiredCount: outcome.requiredCount,
    unassignedCount: outcome.unassignedCount,
    schedule,
  };
}
