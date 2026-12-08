/**
 * Automatic advising timetable preview and transactional apply service.
 * Complements (never replaces) manual advising draft building and slot editing.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  AcademicTerm, Course, CourseAttempt, CourseOffering, MandatoryCourseRemovalRequest,
  Program, Schedule, ScheduleActivity, SchedulingPreference, Section, Student,
} from '../models/index.js';
import { minutesToHHmm } from '../models/_shared.js';
import httpError from '../utils/httpError.js';
import personSnapshot from '../utils/personSnapshot.js';
import { describeMeeting, findClashes } from '../utils/timetable.js';
import { assertBeforeDeadline, assertTermNotEnded } from './termService.js';
import { assertStudentDirectoryAccess } from './studentAccess.js';
import { WorkflowService } from './workflowService.js';
import { addSeatDeltas, adjustSeats } from './seatService.js';
import { requiredMeetingCount, sectionLabel } from './courseOfferingRules.js';
import { SLOT_FIELDS } from './slotComparison.js';
import {
  DEFAULT_BACHELOR_RULES, bachelorCompanionProblems, bachelorEligibility, creditAllowance,
  eligibleAdditionProblems, hasBachelorProjectItem, isBachelorProjectItem, isOnProbation,
  liveItems, mandatoryAdditionProblems, mandatoryCandidates, sumHours, unselectedMandatory,
} from './advisingRules.js';
import { bachelorProjectCourseIds, curriculumFor, latestAdvisingSchedule, loadPolicy } from './advisingProfileService.js';
import { assertCanBuildDrafts, prepareDraft } from './advisingDraftService.js';
import { eligibleCoursesForSchedule } from './advisingCourseEligibilityService.js';
import { populateForValidation, validateAdvisingSchedule } from './scheduleValidationService.js';
import { fetchAndFormatSchedule, mapToGridEvents } from './scheduleService.js';
import {
  computeDraftFingerprint, describePreference, effectiveRemainingSeats,
  selectCoursesForAutoFill, solveTimetableAlternatives,
} from './advisingAutoScheduleSolver.js';

const COMPONENTS = E.values(E.COMPONENT_TYPES);
const COURSE_MODES = Object.freeze(['draft', 'selected_courses', 'auto_fill']);
const ELIGIBLE_FIELDS = 'code name creditHours contactHours courseType discipline placements offeringSeasons prerequisites isArchived isBachelorProject';

const idOf = (value) => (value == null ? '' : String(value?._id ?? value));
const isValidId = (value) => mongoose.isValidObjectId(value) && /^[a-f\d]{24}$/i.test(String(value));

function assertEditable(ctx, scheduleId = null) {
  if (ctx.student.enrollmentStatus === E.ENROLLMENT_STATUS.INACTIVE) {
    throw httpError(409, `${ctx.student.fullName} is not actively enrolled, so no schedule can be built.`);
  }
  assertTermNotEnded(ctx.term);
  assertBeforeDeadline(ctx.term, E.TERM_DEADLINES.ADVISING);
  if (!ctx.allowance.defined) throw httpError(409, `${ctx.allowance.message} Ask an administrator to add it to the settings.`);
  if (ctx.schedule && ctx.schedule.state !== E.SCHEDULE_STATES.DRAFT) {
    throw httpError(409, ctx.schedule.state === E.SCHEDULE_STATES.PROCESSED
      ? 'This schedule has been processed. Reopen it with a reason before changing it.'
      : 'This schedule is ready for student review and can no longer be edited.');
  }
  if (scheduleId) {
    if (!isValidId(scheduleId)) throw httpError(400, 'Invalid schedule ID.');
    if (!ctx.schedule || idOf(ctx.schedule) !== String(scheduleId)) {
      throw httpError(409, 'The draft schedule changed since this preview was generated. Refresh options and try again.');
    }
  }
}

async function loadContext(studentId, explicitTermId, user, session = null) {
  if (!isValidId(studentId)) throw httpError(400, 'Invalid student ID.');
  if (explicitTermId && !isValidId(explicitTermId)) throw httpError(400, 'Invalid term ID.');
  const student = await Student.findById(studentId).session(session).lean();
  if (!student) throw httpError(404, 'Student not found.');
  assertStudentDirectoryAccess(user, student);
  if (student.studentType !== E.STUDENT_TYPES.ADVISING) {
    throw httpError(409, `${student.fullName} is a normal student; advising details apply to advising students only.`);
  }

  const termId = explicitTermId || student.workflow?.term;
  const term = termId
    ? await AcademicTerm.findById(termId).session(session)
    : await AcademicTerm.findOne({ isCurrent: true }).session(session);
  if (!term) throw httpError(404, termId ? 'Academic term not found.' : 'No current academic term has been set.');

  // Sequential queries so this works safely inside MongoDB transactions too.
  const policy = await loadPolicy(session);
  const attempts = await CourseAttempt.find({ student: student._id }).session(session).lean();
  const approvedRemovalCourseIds = (await MandatoryCourseRemovalRequest.distinct('course', {
    student: student._id, term: term._id, 'decision.status': E.DECISION_STATUS.APPROVED,
  }).session(session)).map(String);
  const schedule = await latestAdvisingSchedule(student._id, term._id, session);
  const offerings = await CourseOffering.find({ term: term._id, status: E.PUBLICATION_STATUS.PUBLISHED })
    .select('_id course').session(session).lean();
  const program = await Program.findOne({ major: student.major }).session(session).lean();
  const isProbation = isOnProbation(student, policy.probationThreshold);

  return {
    student,
    term,
    policy,
    program,
    attempts,
    isProbation,
    allowance: creditAllowance({ currentSemester: student.currentSemester, isProbation }, policy),
    schedule,
    approvedRemovalCourseIds,
    mandatory: mandatoryCandidates(attempts, approvedRemovalCourseIds),
    offeredCourseIds: new Set(offerings.map((o) => String(o.course))),
    offeringByCourse: new Map(offerings.map((o) => [String(o.course), o._id])),
  };
}

const heldSectionIdsOf = (schedule) => new Set(
  liveItems(schedule).flatMap((item) => COMPONENTS.map((t) => idOf(item.sections?.[t])).filter(Boolean)),
);

function normalizeLocks(rawLocks = [], schedule = null, lockAssigned = false) {
  if (rawLocks != null && !Array.isArray(rawLocks)) throw httpError(400, 'Locked slots must be provided as a list.');
  const byKey = new Map();
  if (lockAssigned && schedule) {
    liveItems(schedule).forEach((item) => COMPONENTS.forEach((type) => {
      const sectionId = idOf(item.sections?.[type]);
      if (sectionId) byKey.set(`${idOf(item.course)}:${type}`, { courseId: idOf(item.course), type, sectionId });
    }));
  }
  (rawLocks || []).forEach((e, i) => {
    const courseId = String(e?.courseId || '');
    const sectionId = String(e?.sectionId || '');
    const type = String(e?.type || '');
    if (!isValidId(courseId) || !isValidId(sectionId) || !COMPONENTS.includes(type)) {
      throw httpError(400, `Locked slot ${i + 1} must include a valid courseId, type, and sectionId.`);
    }
    byKey.set(`${courseId}:${type}`, { courseId, type, sectionId });
  });
  return [...byKey.values()];
}

async function loadEligible(ctx, scheduleItems, session = null) {
  const majors = ctx.student.major === E.MAJORS.UNDECLARED ? ['ALL'] : ['ALL', ctx.student.major];
  const opts = session ? { session } : undefined;
  const offerings = await CourseOffering.find({
    term: ctx.term._id,
    status: E.PUBLICATION_STATUS.PUBLISHED,
    eligibleGroups: { $elemMatch: { major: { $in: majors }, semester: ctx.student.currentSemester } },
  }, null, opts)
    .populate({ path: 'course', match: { isArchived: false }, select: ELIGIBLE_FIELDS, populate: { path: 'prerequisites', select: 'code name', options: opts }, options: opts })
    .lean();
  return eligibleCoursesForSchedule({
    student: ctx.student,
    term: ctx.term,
    offerings,
    attempts: ctx.attempts,
    approvedRemovalCourseIds: ctx.approvedRemovalCourseIds,
    scheduleItems,
  });
}

async function companionCourses(schedule, extra = [], session = null) {
  const ids = liveItems(schedule).filter((i) => !isBachelorProjectItem(i)).map((i) => i.course);
  const existing = ids.length ? await Course.find({ _id: { $in: ids } }).select('code courseType discipline').session(session).lean() : [];
  return [...existing, ...extra];
}

const withMeetingTimes = (sec) => (sec ? {
  ...sec,
  meetings: (sec.meetings || []).map((m) => ({
    ...m, startTime: m.startTime || minutesToHHmm(m.startMinute), endTime: m.endTime || minutesToHHmm(m.endMinute),
  })),
} : null);

/* ------------------------------------------------------------------ */
/* Preview                                                             */
/* ------------------------------------------------------------------ */

async function resolveSelectedCourses(ctx, rawIds, existingItems, eligibleList, allowedHours) {
  if (!Array.isArray(rawIds) || !rawIds.length) throw httpError(400, 'Select at least one course to generate a timetable.');
  if (rawIds.length > 20) throw httpError(400, 'Select at most 20 courses at a time.');
  const ids = rawIds.map(String);
  if (ids.some((id) => !isValidId(id))) throw httpError(400, 'Invalid course ID.');
  if (new Set(ids).size !== ids.length) throw httpError(400, 'A course cannot be selected twice.');

  const inDraft = new Set(existingItems.map((i) => idOf(i.course)));
  const mandById = new Map(ctx.mandatory.map((c) => [c.courseId, c]));
  const eligById = new Map(eligibleList.map((c) => [c.id, c]));
  const newMand = [];
  const newElig = [];
  const problems = [];

  ids.filter((id) => !inDraft.has(id)).forEach((id) => {
    if (mandById.has(id)) {
      if (!ctx.offeredCourseIds.has(id)) problems.push(`${mandById.get(id).courseCode} has no published offering in ${ctx.term.name}.`);
      else newMand.push(mandById.get(id));
    } else if (eligById.has(id)) {
      newElig.push(eligById.get(id));
    } else {
      problems.push(`Course ${id} is neither an offered mandatory course nor currently eligible for this student.`);
    }
  });
  if (problems.length) throw httpError(409, problems.join(' '), problems);

  const selectedIds = new Set([...inDraft, ...newMand.map((c) => c.courseId)]);
  const missingMand = ctx.mandatory.filter((c) => ctx.offeredCourseIds.has(c.courseId) && !selectedIds.has(c.courseId));
  if (newElig.length && missingMand.length) {
    throw httpError(409, `Include the mandatory courses first (Req 63): ${missingMand.map((c) => c.courseCode).join(', ')}.`);
  }

  const hasProject = hasBachelorProjectItem(ctx.schedule);
  const projected = sumHours(existingItems) + sumHours(newMand) + sumHours(newElig);
  if (!hasProject && projected > allowedHours) {
    throw httpError(409, `Selected courses total ${projected} credit hours, exceeding the ${allowedHours}-hour allowance.`);
  }
  if (hasProject && (newMand.length + newElig.length) > 0) {
    if (ctx.isProbation) throw httpError(409, 'Probation students cannot take companion courses with the bachelor project.');
    const addedDocs = await Course.find({ _id: { $in: [...newMand.map((c) => c.courseId), ...newElig.map((c) => c.id)] } })
      .select('code courseType discipline').lean();
    const compProblems = bachelorCompanionProblems(await companionCourses(ctx.schedule, addedDocs), ctx.policy.companionLimits);
    if (compProblems.length) throw httpError(409, compProblems.join(' '), compProblems);
  }

  return [
    ...newMand.map((c) => ({ courseId: c.courseId, courseCode: c.courseCode, courseName: c.courseName, creditHours: Number(c.creditHours || 0), source: E.SCHEDULE_ITEM_SOURCES.MANDATORY, isMandatory: true })),
    ...newElig.map((c) => ({ courseId: c.id, courseCode: c.code, courseName: c.name, creditHours: Number(c.creditHours || 0), source: E.SCHEDULE_ITEM_SOURCES.ELIGIBLE, isMandatory: false })),
  ];
}

export async function previewAutoSchedule(studentId, rawOptions = {}, staff) {
  assertCanBuildDrafts(staff);
  const ctx = await loadContext(studentId, rawOptions?.termId, staff);
  assertEditable(ctx, rawOptions?.scheduleId);

  const existingItems = liveItems(ctx.schedule);
  const shouldSolve = rawOptions?.solve !== false;
  const mode = rawOptions?.courseMode ? String(rawOptions.courseMode) : (existingItems.length ? 'draft' : 'auto_fill');
  if (!COURSE_MODES.includes(mode)) throw httpError(400, `Course mode must be one of: ${COURSE_MODES.join(', ')}.`);
  const maxAlternatives = rawOptions?.maxAlternatives != null ? Number(rawOptions.maxAlternatives) : 3;
  if (!Number.isInteger(maxAlternatives) || maxAlternatives < 1 || maxAlternatives > 5) {
    throw httpError(400, 'maxAlternatives must be a whole number from 1 to 5.');
  }

  // Optional non-mandatory eligible draft courses unchecked for removal on Apply.
  const rawRemoveIds = Array.isArray(rawOptions?.removeCourseIds) ? rawOptions.removeCourseIds.map(String) : [];
  if (rawRemoveIds.some((id) => !isValidId(id))) throw httpError(400, 'Invalid course ID in removeCourseIds.');
  const removeSet = new Set(rawRemoveIds);
  const coursesToRemove = [];
  if (removeSet.size) {
    const existingByCourse = new Map(existingItems.map((i) => [idOf(i.course), i]));
    removeSet.forEach((cid) => {
      const item = existingByCourse.get(cid);
      if (!item) return;
      if (item.isMandatory || item.source !== E.SCHEDULE_ITEM_SOURCES.ELIGIBLE) {
        throw httpError(409, `${item.courseCode} cannot be removed here; only non-mandatory regular courses can be removed.`);
      }
      coursesToRemove.push({
        itemId: idOf(item._id),
        courseId: cid,
        courseCode: item.courseCode,
        creditHours: Number(item.creditHours || 0),
      });
    });
  }
  const keptExistingItems = existingItems.filter((i) => !removeSet.has(idOf(i.course)));

  const lockedSlots = normalizeLocks(rawOptions?.lockedSlots, ctx.schedule, Boolean(rawOptions?.lockAssigned))
    .filter((l) => !removeSet.has(l.courseId));
  const prefDoc = await SchedulingPreference.findOne({ student: ctx.student._id, term: ctx.term._id })
    .populate('items.course', 'code name').lean();
  const prefs = [...(prefDoc?.items || [])].sort((a, b) => (a.priority || 999) - (b.priority || 999));
  const eligibleList = await loadEligible(ctx, existingItems);

  const approvedExtra = ctx.isProbation ? 0 : (ctx.schedule?.credit?.approvedExtraHours || 0);
  const allowedHours = ctx.allowance.allowance + approvedExtra;
  const inDraft = new Set(existingItems.map((i) => idOf(i.course)));

  let coursesToAdd = [];
  let skippedCourses = [];
  if (shouldSolve) {
    if (mode === 'draft') {
      if (!keptExistingItems.length) throw httpError(400, 'Select at least one course to generate a timetable.');
    } else if (mode === 'auto_fill') {
      const hasProject = hasBachelorProjectItem(ctx.schedule);
      ({ coursesToAdd, skippedCourses } = selectCoursesForAutoFill({
        mandatory: ctx.mandatory,
        eligible: eligibleList,
        existingItems: keptExistingItems,
        offeredCourseIds: ctx.offeredCourseIds,
        allowance: ctx.allowance.allowance,
        approvedExtraHours: approvedExtra,
        isProbation: ctx.isProbation,
        hasBachelorProject: hasProject,
        existingCompanionCourses: hasProject ? await companionCourses(ctx.schedule) : [],
        companionLimits: ctx.policy.companionLimits,
        preferences: prefs,
        targetCredits: rawOptions?.targetCredits ?? null,
        maxCourses: rawOptions?.maxCourses ?? null,
      }));
    } else {
      coursesToAdd = await resolveSelectedCourses(ctx, rawOptions?.courseIds, keptExistingItems, eligibleList, allowedHours);
    }
  }

  const targetIds = [...keptExistingItems.map((i) => idOf(i.course)), ...coursesToAdd.map((c) => c.courseId)];
  const baseEnvelope = {
    student: { id: idOf(ctx.student), fullName: ctx.student.fullName, studentId: ctx.student.studentId },
    term: { id: idOf(ctx.term), name: ctx.term.name },
    scheduleId: ctx.schedule ? idOf(ctx.schedule) : null,
    draftVersion: computeDraftFingerprint(ctx.schedule),
    courseMode: mode,
    coursesToAdd,
    coursesToRemove,
    skippedCourses,
    availableCourses: {
      mandatory: ctx.mandatory.filter((c) => ctx.offeredCourseIds.has(c.courseId) && !inDraft.has(c.courseId))
        .map((c) => ({ courseId: c.courseId, code: c.courseCode, name: c.courseName, creditHours: Number(c.creditHours || 0), source: E.SCHEDULE_ITEM_SOURCES.MANDATORY, isMandatory: true })),
      eligible: eligibleList.filter((c) => !inDraft.has(c.id))
        .map((c) => ({ courseId: c.id, code: c.code, name: c.name, creditHours: Number(c.creditHours || 0), courseType: c.courseType, recommendedSemester: c.recommendedSemester, source: E.SCHEDULE_ITEM_SOURCES.ELIGIBLE, isMandatory: false })),
    },
    preferencesUsed: prefs.map((p, idx) => ({ id: idOf(p._id) || `pref-${idx + 1}`, kind: p.kind, priority: p.priority, label: describePreference(p) })),
  };

  if (!shouldSolve) {
    const existingIds = existingItems.map((i) => idOf(i.course));
    const heldIds = [...heldSectionIdsOf(ctx.schedule)];
    const [existingCourseDocs, heldSectionDocs] = await Promise.all([
      existingIds.length ? Course.find({ _id: { $in: existingIds } }).select('code name creditHours').lean() : [],
      heldIds.length ? Section.find({ _id: { $in: heldIds } }).select(SLOT_FIELDS).lean() : [],
    ]);
    const docById = new Map(existingCourseDocs.map((c) => [idOf(c), c]));
    const secById = new Map(heldSectionDocs.map(withMeetingTimes).map((s) => [idOf(s), s]));
    const used = sumHours(existingItems);
    return {
      ...baseEnvelope,
      generated: false,
      draftCourses: existingItems.map((i) => {
        const cid = idOf(i.course);
        const doc = docById.get(cid);
        return {
          itemId: idOf(i._id),
          courseId: cid,
          code: i.courseCode,
          name: doc?.name || '',
          creditHours: Number(i.creditHours ?? doc?.creditHours ?? 0),
          source: i.source,
          isMandatory: Boolean(i.isMandatory),
          removable: !i.isMandatory && i.source === E.SCHEDULE_ITEM_SOURCES.ELIGIBLE,
        };
      }),
      credit: {
        standardAllowance: ctx.allowance.allowance, approvedExtraHours: approvedExtra, allowedHours,
        currentSelectedHours: used, projectedSelectedHours: used, remainingHours: allowedHours - used,
      },
      currentAssignedSlots: existingItems.flatMap((item) => COMPONENTS.flatMap((type) => {
        const secId = idOf(item.sections?.[type]);
        if (!secId) return [];
        const sec = secById.get(secId);
        return [{
          itemId: idOf(item._id), courseId: idOf(item.course), courseCode: item.courseCode, type, sectionId: secId,
          displayLabel: sec ? sectionLabel(sec) : `${type} slot`,
          meetings: (sec?.meetings || []).map(({ day, startTime, endTime, room }) => ({ day, startTime, endTime, room })),
        }];
      })),
      completeFound: false,
      searchIncomplete: false,
      diagnostics: [],
      alternatives: [],
    };
  }

  if (!targetIds.length) {
    const used = sumHours(existingItems);
    return {
      ...baseEnvelope,
      credit: { standardAllowance: ctx.allowance.allowance, approvedExtraHours: approvedExtra, allowedHours, currentSelectedHours: used, projectedSelectedHours: used, remainingHours: allowedHours - used },
      currentAssignedSlots: [],
      completeFound: false,
      searchIncomplete: false,
      diagnostics: [{ code: 'no_courses_available', message: 'No eligible or mandatory courses are available to schedule within the student\'s allowance this term.' }],
      alternatives: [],
    };
  }

  const allCourseIds = [...new Set([...existingItems.map((i) => idOf(i.course)), ...targetIds])];
  const [courseDocs, offeringDocs] = await Promise.all([
    Course.find({ _id: { $in: allCourseIds } }).select('code name creditHours contactHours courseType discipline').lean(),
    CourseOffering.find({ term: ctx.term._id, course: { $in: targetIds }, status: E.PUBLICATION_STATUS.PUBLISHED })
      .select('_id course instructors status term').lean(),
  ]);
  const courseById = new Map(courseDocs.map((c) => [idOf(c), c]));
  const offeringByCourse = new Map(offeringDocs.map((o) => [idOf(o.course), o]));
  const allSections = offeringDocs.length
    ? (await Section.find({ offering: { $in: offeringDocs.map((o) => o._id) } }).select(SLOT_FIELDS).lean()).map(withMeetingTimes)
    : [];

  const sectionsByOffering = new Map();
  allSections.forEach((s) => {
    const key = idOf(s.offering);
    if (!sectionsByOffering.has(key)) sectionsByOffering.set(key, []);
    sectionsByOffering.get(key).push(s);
  });

  const solverCourses = [
    ...keptExistingItems.map((i) => {
      const cid = idOf(i.course);
      const doc = courseById.get(cid);
      return {
        itemId: idOf(i._id), courseId: cid, courseCode: i.courseCode, courseName: doc?.name || '',
        creditHours: Number(i.creditHours ?? doc?.creditHours ?? 0),
        offeringId: idOf(offeringByCourse.get(cid) || i.offering),
        source: i.source, isMandatory: Boolean(i.isMandatory),
        contactHours: doc?.contactHours || { lecture: 0, tutorial: 0, lab: 0 },
      };
    }),
    ...coursesToAdd.map((a) => {
      const doc = courseById.get(a.courseId);
      return {
        itemId: null, courseId: a.courseId, courseCode: a.courseCode, courseName: doc?.name || a.courseName || '',
        creditHours: Number(a.creditHours ?? doc?.creditHours ?? 0),
        offeringId: idOf(offeringByCourse.get(a.courseId) || ctx.offeringByCourse.get(a.courseId)),
        source: a.source, isMandatory: Boolean(a.isMandatory),
        contactHours: doc?.contactHours || { lecture: 0, tutorial: 0, lab: 0 },
      };
    }),
  ];

  const heldSet = heldSectionIdsOf(ctx.schedule);
  const secById = new Map(allSections.map((s) => [idOf(s), s]));
  const currentAssignedSlots = existingItems.flatMap((item) => COMPONENTS.flatMap((type) => {
    const secId = idOf(item.sections?.[type]);
    if (!secId) return [];
    const sec = secById.get(secId);
    return [{
      itemId: idOf(item._id), courseId: idOf(item.course), courseCode: item.courseCode, type, sectionId: secId,
      displayLabel: sec ? sectionLabel(sec) : `${type} slot`,
      meetings: (sec?.meetings || []).map(({ day, startTime, endTime, room }) => ({ day, startTime, endTime, room })),
    }];
  }));

  const solved = solveTimetableAlternatives({
    courses: solverCourses, sectionsByOffering, preferences: prefs, lockedSlots, heldSectionIds: heldSet, maxAlternatives,
  });
  const lockSet = new Set(lockedSlots.map((l) => `${l.courseId}:${l.type}:${l.sectionId}`));
  const projected = sumHours(solverCourses);

  return {
    ...baseEnvelope,
    generated: true,
    draftCourses: existingItems.map((i) => {
      const cid = idOf(i.course);
      const doc = courseById.get(cid);
      return {
        itemId: idOf(i._id),
        courseId: cid,
        code: i.courseCode,
        name: doc?.name || '',
        creditHours: Number(i.creditHours ?? doc?.creditHours ?? 0),
        source: i.source,
        isMandatory: Boolean(i.isMandatory),
        removable: !i.isMandatory && i.source === E.SCHEDULE_ITEM_SOURCES.ELIGIBLE,
      };
    }),
    credit: {
      standardAllowance: ctx.allowance.allowance, approvedExtraHours: approvedExtra, allowedHours,
      currentSelectedHours: sumHours(existingItems), projectedSelectedHours: projected, remainingHours: allowedHours - projected,
    },
    currentAssignedSlots,
    completeFound: solved.completeFound,
    searchIncomplete: solved.searchIncomplete,
    diagnostics: solved.diagnostics,
    alternatives: solved.alternatives.map((alt) => ({
      rank: alt.rank,
      isPartial: alt.isPartial,
      assignedCount: alt.assignedCount,
      requiredCount: alt.requiredCount,
      metrics: alt.metrics,
      unassignedComponents: alt.unassignedComponents,
      events: mapToGridEvents(alt.assignments.map((a) => ({
        course: { code: a.courseCode, name: a.courseName },
        offering: offeringByCourse.get(a.courseId),
        creditHours: a.creditHours,
        sections: a.sectionObjects,
      }))),
      assignments: alt.assignments.map((a) => ({
        itemId: a.itemId, courseId: a.courseId, courseCode: a.courseCode, courseName: a.courseName,
        creditHours: a.creditHours, source: a.source, isMandatory: a.isMandatory, sections: a.sections,
        sectionDetails: Object.fromEntries(COMPONENTS.map((type) => {
          const sec = a.sectionObjects[type];
          return [type, sec ? {
            id: idOf(sec), type: sec.type, label: sec.label || null, groupNumber: sec.groupNumber,
            displayLabel: sectionLabel(sec),
            cohort: sec.major ? { major: sec.major, semester: sec.semester, studyGroup: sec.studyGroup } : null,
            instructor: sec.instructor?.fullName || null,
            meetings: (sec.meetings || []).map(({ day, startMinute, endMinute, startTime, endTime, room }) => ({ day, startMinute, endMinute, startTime, endTime, room })),
            capacity: Number(sec.capacity || 0), assignedCount: Number(sec.assignedCount || 0),
            remainingSeats: effectiveRemainingSeats(sec, heldSet),
            locked: lockSet.has(`${a.courseId}:${type}:${a.sections[type]}`),
          } : null];
        })),
      })),
    })),
  };
}

/* ------------------------------------------------------------------ */
/* Transactional Apply                                                 */
/* ------------------------------------------------------------------ */

async function applyRegisteredProject(ctx, draft, staff, session) {
  const reg = ctx.student.bachelorProjectRegistration;
  if (!reg || idOf(reg.term) !== idOf(ctx.term) || hasBachelorProjectItem(draft)) return false;
  const rules = { ...DEFAULT_BACHELOR_RULES, ...(ctx.program?.bachelorEligibility || {}) };
  const elig = bachelorEligibility({
    student: ctx.student, attempts: ctx.attempts, curriculumCourses: await curriculumFor(ctx.student.major, session),
    rules, isProbation: ctx.isProbation, bachelorProjectCourseIds: await bachelorProjectCourseIds(session),
  });
  if (!elig.eligible) return false;
  const majors = ctx.student.major === E.MAJORS.UNDECLARED ? ['ALL'] : [ctx.student.major, 'ALL'];
  const projects = await Course.find({ isBachelorProject: true, isArchived: { $ne: true } }).select('code name creditHours placements').session(session).lean();
  const offered = projects.filter((c) => ((c.placements || []).some((p) => majors.includes(p.major)) || !(c.placements || []).length) && ctx.offeredCourseIds.has(idOf(c)));
  if (!offered.length) return false;
  const project = offered.find((c) => c.placements?.some((p) => p.major === ctx.student.major)) || offered[0];
  draft.items.push({
    course: project._id, courseCode: project.code, creditHours: ctx.allowance.allowance,
    offering: ctx.offeringByCourse.get(idOf(project)), source: E.SCHEDULE_ITEM_SOURCES.BACHELOR_PROJECT,
    isMandatory: false, isRepeated: ctx.attempts.some((a) => idOf(a.course) === idOf(project)),
    state: E.SCHEDULE_ITEM_STATES.ACTIVE, bachelorProjectSeason: reg.season, addedBy: staff._id, addedAt: new Date(),
  });
  return true;
}

async function addCoursesInTx(ctx, draft, rawCoursesToAdd, staff, session) {
  const existingIds = new Set(liveItems(draft).map((i) => idOf(i.course)));
  const ids = rawCoursesToAdd.map((e) => String(e?.courseId || e || '')).filter((id) => !existingIds.has(id));
  if (!ids.length) return [];
  if (ids.some((id) => !isValidId(id))) throw httpError(400, 'Invalid course ID in coursesToAdd.');

  const mandById = new Map(ctx.mandatory.map((c) => [c.courseId, c]));
  const eligById = new Map((await loadEligible(ctx, liveItems(draft), session)).map((c) => [c.id, c]));
  const newMandIds = [];
  const newEligIds = [];
  ids.forEach((id) => {
    if (mandById.has(id)) {
      if (!ctx.offeredCourseIds.has(id)) throw httpError(409, `${mandById.get(id).courseCode} no longer has a published offering in ${ctx.term.name}.`);
      newMandIds.push(id);
    } else if (eligById.has(id) && ctx.offeredCourseIds.has(id)) {
      newEligIds.push(id);
    } else {
      throw httpError(409, 'One of the proposed courses is no longer eligible for this student. Refresh options and try again.');
    }
  });

  const docs = await Course.find({ _id: { $in: ids }, isArchived: { $ne: true } })
    .select('code name creditHours contactHours courseType discipline').session(session).lean();
  const docById = new Map(docs.map((c) => [idOf(c), c]));
  const allowedHours = ctx.allowance.allowance + (ctx.isProbation ? 0 : (draft.credit?.approvedExtraHours || 0));
  const addedCodes = [];

  if (newMandIds.length) {
    const mandDocs = newMandIds.map((id) => docById.get(id)).filter(Boolean);
    const problems = mandatoryAdditionProblems(draft, mandDocs, allowedHours, { canReceiveExtraHours: !ctx.isProbation });
    if (problems.length) throw httpError(409, problems.join(' '), problems);
    if (hasBachelorProjectItem(draft)) {
      const comp = bachelorCompanionProblems(await companionCourses(draft, mandDocs, session), ctx.policy.companionLimits);
      if (comp.length) throw httpError(409, comp.join(' '), comp);
    }
    mandDocs.forEach((c) => {
      draft.items.push({
        course: c._id, courseCode: c.code, creditHours: c.creditHours, offering: ctx.offeringByCourse.get(idOf(c)),
        source: E.SCHEDULE_ITEM_SOURCES.MANDATORY, isMandatory: true, isRepeated: true,
        state: E.SCHEDULE_ITEM_STATES.ACTIVE, addedBy: staff._id, addedAt: new Date(),
      });
      addedCodes.push(c.code);
    });
  }

  if (newEligIds.length) {
    const missing = unselectedMandatory(ctx.mandatory, draft, ctx.offeredCourseIds);
    if (missing.length) throw httpError(409, `Add the mandatory courses first (Req 63): ${missing.map((c) => c.courseCode).join(', ')}.`);
    // eslint-disable-next-line no-restricted-syntax
    for (const id of newEligIds) {
      const c = docById.get(id);
      if (!c) throw httpError(409, 'One of the proposed courses is no longer available.');
      const problems = eligibleAdditionProblems(draft, c, allowedHours, { canReceiveExtraHours: !ctx.isProbation });
      if (problems.length) throw httpError(409, problems.join(' '), problems);
      if (hasBachelorProjectItem(draft)) {
        // eslint-disable-next-line no-await-in-loop
        const comp = bachelorCompanionProblems(await companionCourses(draft, [c], session), ctx.policy.companionLimits);
        if (comp.length) throw httpError(409, comp.join(' '), comp);
      }
      draft.items.push({
        course: c._id, courseCode: c.code, creditHours: c.creditHours, offering: ctx.offeringByCourse.get(idOf(c)),
        source: E.SCHEDULE_ITEM_SOURCES.ELIGIBLE, isMandatory: false,
        isRepeated: ctx.attempts.some((a) => idOf(a.course) === idOf(c)),
        state: E.SCHEDULE_ITEM_STATES.ACTIVE, addedBy: staff._id, addedAt: new Date(),
      });
      addedCodes.push(c.code);
    }
  }
  return addedCodes;
}

async function applySlotsInTx(draft, rawAssignments, rawLocks, session) {
  const items = liveItems(draft);
  if (!items.length) throw httpError(400, 'There are no courses in the draft to assign slots to.');

  const itemByCourse = new Map(items.map((i) => [idOf(i.course), i]));
  const assignByCourse = new Map();
  rawAssignments.forEach((entry, idx) => {
    const cid = String(entry?.courseId || '');
    if (!isValidId(cid)) throw httpError(400, `Assignment ${idx + 1} has an invalid courseId.`);
    assignByCourse.set(cid, entry?.sections || {});
  });

  // Verify locks are preserved (concurrent draft edits are already guarded by expectedDraftVersion).
  normalizeLocks(rawLocks).forEach((lock) => {
    if (!itemByCourse.has(lock.courseId)) throw httpError(409, 'A locked slot belongs to a course that is no longer in the draft.');
    const proposed = assignByCourse.get(lock.courseId);
    if (!proposed || String(proposed[lock.type] || '') !== lock.sectionId) {
      throw httpError(409, 'The selected timetable does not preserve every locked slot.');
    }
  });

  const allSecIds = new Set();
  assignByCourse.forEach((secs) => COMPONENTS.forEach((t) => {
    if (secs?.[t] == null || secs[t] === '') return;
    if (!isValidId(secs[t])) throw httpError(400, `Invalid ${t} section ID.`);
    allSecIds.add(String(secs[t]));
  }));
  items.forEach((i) => COMPONENTS.forEach((t) => { if (i.sections?.[t]) allSecIds.add(idOf(i.sections[t])); }));

  const courseDocs = await Course.find({ _id: { $in: [...itemByCourse.keys()] } }).select('code name contactHours').session(session).lean();
  const courseById = new Map(courseDocs.map((c) => [idOf(c), c]));
  const sectionDocs = allSecIds.size ? await Section.find({ _id: { $in: [...allSecIds] } }).select(SLOT_FIELDS).session(session).lean() : [];
  const secById = new Map(sectionDocs.map((s) => [idOf(s), s]));

  let assignedCount = 0;
  let requiredCount = 0;
  const clashBlocks = [];

  items.forEach((item) => {
    const cid = idOf(item.course);
    const course = courseById.get(cid);
    const proposed = assignByCourse.get(cid);
    COMPONENTS.forEach((type) => {
      const needed = requiredMeetingCount(course, type) > 0;
      if (needed) requiredCount += 1;
      if (proposed && Object.prototype.hasOwnProperty.call(proposed, type)) {
        const rawId = proposed[type];
        if (rawId == null || rawId === '') {
          item.sections[type] = null;
        } else {
          if (!needed) throw httpError(400, `${item.courseCode} does not require a ${type} slot.`);
          const sec = secById.get(String(rawId));
          if (!sec || idOf(sec.offering) !== idOf(item.offering) || sec.type !== type) {
            throw httpError(409, `One of the proposed ${item.courseCode} ${type} slots is no longer available in this offering. Refresh options and try again.`);
          }
          item.sections[type] = sec._id;
        }
      }
      const finalId = idOf(item.sections?.[type]);
      if (finalId) {
        if (needed) assignedCount += 1;
        const sec = secById.get(finalId);
        if (sec) clashBlocks.push({ label: sectionLabel(sec, item.courseCode), meetings: sec.meetings || [] });
      }
    });
  });

  const [clash] = findClashes(clashBlocks);
  if (clash) {
    throw httpError(409, `${clash.first.label} clashes with ${clash.second.label} on ${describeMeeting(clash.meeting)}. Refresh options and try again.`);
  }
  return { assignedCount, requiredCount };
}

export async function applyAutoSchedule(studentId, rawPayload = {}, staff) {
  assertCanBuildDrafts(staff);
  if (!Array.isArray(rawPayload?.assignments)) throw httpError(400, 'Provide the timetable assignments to apply.');
  const expectedVersion = rawPayload?.expectedDraftVersion != null ? String(rawPayload.expectedDraftVersion) : null;

  const session = await mongoose.startSession();
  let outcome;
  try {
    await session.withTransaction(async () => {
      const ctx = await loadContext(studentId, rawPayload?.termId, staff, session);
      assertEditable(ctx, rawPayload?.scheduleId);
      if (expectedVersion !== null && expectedVersion !== computeDraftFingerprint(ctx.schedule)) {
        throw httpError(409, 'The draft schedule changed since this preview was generated. Refresh options and try again.');
      }

      const oldSectionIds = [...heldSectionIdsOf(ctx.schedule)];
      const draft = prepareDraft(ctx, staff);
      const created = draft.isNew;
      const registeredAdded = created ? await applyRegisteredProject(ctx, draft, staff, session) : false;

      // Remove any unchecked non-mandatory eligible draft courses first (frees hours & seats atomically).
      const removedCourses = [];
      if (Array.isArray(rawPayload?.coursesToRemove) && rawPayload.coursesToRemove.length) {
        const removeIds = rawPayload.coursesToRemove.map((e) => String(e?.courseId || e || ''));
        if (removeIds.some((id) => !isValidId(id))) throw httpError(400, 'Invalid course ID in coursesToRemove.');
        removeIds.forEach((cid) => {
          const item = liveItems(draft).find((i) => idOf(i.course) === cid);
          if (!item) return;
          if (item.isMandatory || item.source !== E.SCHEDULE_ITEM_SOURCES.ELIGIBLE) {
            throw httpError(409, `${item.courseCode} cannot be removed here; only non-mandatory regular courses can be removed.`);
          }
          removedCourses.push(item.courseCode);
          draft.items.pull({ _id: item._id });
        });
      }

      const addedCourses = Array.isArray(rawPayload?.coursesToAdd) && rawPayload.coursesToAdd.length
        ? await addCoursesInTx(ctx, draft, rawPayload.coursesToAdd, staff, session)
        : [];
      const { assignedCount, requiredCount } = await applySlotsInTx(draft, rawPayload.assignments, rawPayload?.lockedSlots || [], session);

      await adjustSeats(addSeatDeltas(new Map(), oldSectionIds, [...heldSectionIdsOf(draft)]), session);
      draft.set('credit.standardAllowance', ctx.allowance.allowance);
      liveItems(draft).filter(isBachelorProjectItem).forEach((i) => { i.creditHours = ctx.allowance.allowance; });
      try {
        await draft.save({ session });
      } catch (err) {
        if (err?.name === 'VersionError') throw httpError(409, 'Someone else changed this schedule at the same time. Refresh options and try again.');
        if (err?.code === 11000 && created) throw httpError(409, 'A draft for this student was just opened by someone else. Reload it and try again.');
        throw err;
      }

      const populated = await populateForValidation(Schedule.findById(draft._id).session(session), session);
      const validation = await validateAdvisingSchedule(populated, { session });
      await Schedule.updateOne({ _id: draft._id }, { $set: { validation } }, { session });

      if (created) {
        await ScheduleActivity.create([{
          student: ctx.student._id, studentId: ctx.student.studentId, studentName: ctx.student.fullName,
          schedule: draft._id, term: ctx.term._id, scheduleRevision: draft.revision,
          action: E.SCHEDULE_ACTIVITY_ACTIONS.CREATED, actor: personSnapshot(staff),
        }], { session });
      }
      if (registeredAdded) await Student.updateOne({ _id: ctx.student._id }, { $set: { bachelorProjectRegistration: null } }, { session });
      await WorkflowService.recomputeForTerm([ctx.student._id], ctx.term._id, session);

      const unassignedCount = Math.max(0, requiredCount - assignedCount);
      const parts = [
        addedCourses.length && `added ${addedCourses.length} course${addedCourses.length === 1 ? '' : 's'}`,
        removedCourses.length && `removed ${removedCourses.length} course${removedCourses.length === 1 ? '' : 's'}`,
        requiredCount > 0 && `assigned ${assignedCount} of ${requiredCount} slot${requiredCount === 1 ? '' : 's'}`,
      ].filter(Boolean);
      const note = unassignedCount > 0 ? ` ${unassignedCount} slot${unassignedCount === 1 ? '' : 's'} remain unassigned for manual review.` : '';
      outcome = {
        created,
        message: `${parts.length ? `Auto-generated timetable applied (${parts.join(', ')}).` : 'Auto-generated timetable applied.'}${note}`,
        scheduleId: draft._id,
        studentId: ctx.student._id,
        addedCourses,
        removedCourses,
        assignedCount,
        requiredCount,
        unassignedCount,
      };
    });
  } finally {
    await session.endSession();
  }

  return {
    created: outcome.created,
    message: outcome.message,
    scheduleId: outcome.scheduleId,
    addedCourses: outcome.addedCourses,
    removedCourses: outcome.removedCourses,
    assignedCount: outcome.assignedCount,
    requiredCount: outcome.requiredCount,
    unassignedCount: outcome.unassignedCount,
    schedule: await fetchAndFormatSchedule(String(outcome.studentId), staff.role, String(outcome.scheduleId)),
  };
}
