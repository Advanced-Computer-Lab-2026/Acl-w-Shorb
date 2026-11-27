/**
 * Building an advising student's draft schedule: Req 60 (bachelor project) and Req 63 (mandatory courses).
 *
 * Draft creation (Req 62) is owned by another package. Until it lands, `prepareDraft` opens a draft the
 * first time a course is added (one write together with the course). The Req 62 endpoint should reuse
 * `prepareDraft` + `saveDraft` so both paths keep the same rules (deadline, one open draft per term).
 *
 * Concurrency: every change is a single Schedule save with optimisticConcurrency (Schedule model), so two
 * staff editing the same draft cannot overwrite each other; the loser gets 409 and reloads. The
 * one_open_advising_draft_per_term index stops two drafts being opened at the same moment.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  AcademicTerm, Course, Schedule, ScheduleActivity, Student,
} from '../models/index.js';
import httpError from '../utils/httpError.js';
import personSnapshot from '../utils/personSnapshot.js';
import { assertBeforeDeadline, assertTermNotEnded } from './termService.js';
import { WorkflowService } from './workflowService.js';
import { bachelorProjectCourseIds, curriculumFor, loadAdvisingContext } from './advisingProfileService.js';
import { getEligibleAdvisingCourses } from './advisingCourseEligibilityService.js';
import { bachelorTermFor } from './bachelorProjectService.js';
import {
  DEFAULT_BACHELOR_RULES, bachelorCompanionProblems, bachelorEligibility, creditSummary, eligibleAdditionProblems,
  isBachelorProjectItem, liveItems, mandatoryAdditionProblems, unselectedMandatory,
} from './advisingRules.js';

const MAX_COURSES_PER_REQUEST = 20;
const BACHELOR_SEASONS = [E.SEASONS.WINTER, E.SEASONS.SPRING];

/* ------------------------------------------------------------------ */
/* Guards                                                              */
/* ------------------------------------------------------------------ */

/** Advisors must be in the advising system (Req 11, 12); Coordinators may always build drafts. */
export function assertCanBuildDrafts(user) {
  if (user.role === E.ROLES.COORDINATOR) return;
  if (user.role === E.ROLES.ADVISOR && user.advising?.isMember) return;
  throw httpError(403, 'Only Coordinators and Advisors in the advising system can build advising schedules.');
}

/** Term + student checks shared by every draft change (deadline blocks Req 62-82 server-side). */
export function assertDraftChangeAllowed(ctx, now = new Date()) {
  if (ctx.student.enrollmentStatus === E.ENROLLMENT_STATUS.INACTIVE) {
    throw httpError(409, `${ctx.student.fullName} is not actively enrolled, so no schedule can be built.`);
  }
  assertTermNotEnded(ctx.term, now);
  assertBeforeDeadline(ctx.term, E.TERM_DEADLINES.ADVISING, now);
  if (!ctx.allowance.defined) throw httpError(409, `${ctx.allowance.message} Ask an administrator to add it to the settings.`);
}

function assertEditable(schedule) {
  if (!schedule || schedule.state === E.SCHEDULE_STATES.DRAFT) return;
  if (schedule.state === E.SCHEDULE_STATES.PROCESSED) {
    throw httpError(409, 'This schedule has been processed. Reopen it with a reason before changing it (Req 82).');
  }
  throw httpError(409, 'This schedule is ready for student review and can no longer be edited.');
}

const validIds = (value, label) => {
  if (!Array.isArray(value) || !value.length) throw httpError(400, `Select at least one ${label}.`);
  if (value.length > MAX_COURSES_PER_REQUEST) throw httpError(400, `Select at most ${MAX_COURSES_PER_REQUEST} courses at a time.`);
  const ids = value.map(String);
  if (ids.some((id) => !mongoose.isValidObjectId(id) || !/^[a-f\d]{24}$/i.test(id))) throw httpError(400, `Invalid ${label} ID.`);
  if (new Set(ids).size !== ids.length) throw httpError(400, 'A course cannot be selected twice.');
  return ids;
};

/* ------------------------------------------------------------------ */
/* Draft helpers (Req 62 owner: reuse these)                           */
/* ------------------------------------------------------------------ */

/** The open draft, or a new UNSAVED draft when the student has no schedule in the term yet. */
export function prepareDraft(ctx, user) {
  assertEditable(ctx.schedule);
  if (ctx.schedule) return ctx.schedule;
  return new Schedule({
    student: ctx.student._id,
    studentId: ctx.student.studentId,
    term: ctx.term._id,
    kind: E.SCHEDULE_KINDS.ADVISING,
    state: E.SCHEDULE_STATES.DRAFT,
    items: [],
    credit: { standardAllowance: ctx.allowance.allowance, approvedExtraHours: 0 },
    createdBy: personSnapshot(user),
  });
}

/** Saves the draft (one write), logs creation (Req 123) and refreshes the cached workflow (Req 6). */
export async function saveDraft(ctx, draft, user) {
  const created = draft.isNew;
  // Keep the allowance snapshot current: the student's standing may have changed since the draft opened.
  draft.set('credit.standardAllowance', ctx.allowance.allowance);
  // Req 60: the bachelor project always takes the whole (current) allowance.
  liveItems(draft).filter(isBachelorProjectItem).forEach((item) => {
    if (item.creditHours !== ctx.allowance.allowance) item.creditHours = ctx.allowance.allowance;
  });
  try {
    await draft.save();
  } catch (error) {
    if (error?.name === 'VersionError') {
      throw httpError(409, 'Someone else changed this schedule at the same time. Reload it and try again.');
    }
    if (error?.code === 11000 && created) {
      throw httpError(409, 'A draft for this student was just opened by someone else. Reload it and try again.');
    }
    throw error;
  }
  if (created) {
    await ScheduleActivity.create({
      student: ctx.student._id,
      studentId: ctx.student.studentId,
      studentName: ctx.student.fullName,
      schedule: draft._id,
      term: ctx.term._id,
      scheduleRevision: draft.revision,
      action: E.SCHEDULE_ACTIVITY_ACTIONS.CREATED,
      actor: personSnapshot(user),
    });
  }
  await WorkflowService.recomputeForTerm([ctx.student._id], ctx.term._id);
  return created;
}

/** Response shape for a draft (Req 63, 73: selected / allowed / remaining hours). */
export function draftView(schedule, allowance, created = false) {
  return {
    created,
    schedule: {
      id: schedule._id,
      term: schedule.term,
      state: schedule.state,
      revision: schedule.revision,
      updatedAt: schedule.updatedAt,
      credit: creditSummary(schedule, allowance),
      items: liveItems(schedule).map((item) => ({
        id: item._id,
        courseId: item.course,
        courseCode: item.courseCode,
        creditHours: item.creditHours,
        source: item.source,
        isMandatory: item.isMandatory,
        isRepeated: item.isRepeated,
        state: item.state,
        bachelorProjectSeason: item.bachelorProjectSeason ?? null,
        sections: item.sections,
      })),
    },
  };
}

const courseLabel = (course) => `${course.code} ${course.name}`;

function assertCurrentDraft(ctx, scheduleId) {
  if (!ctx.schedule || String(ctx.schedule._id) !== String(scheduleId)) {
    throw httpError(409, 'This is no longer the current draft schedule. Reload the schedule and try again.');
  }
  assertEditable(ctx.schedule);
  return ctx.schedule;
}

function eligibleCourseItem(course, offeringId, user, attempts, now = new Date()) {
  return {
    course: course._id,
    courseCode: course.code,
    creditHours: course.creditHours,
    offering: offeringId,
    source: E.SCHEDULE_ITEM_SOURCES.ELIGIBLE,
    isMandatory: false,
    isRepeated: attempts.some((attempt) => String(attempt.course) === String(course._id)),
    state: E.SCHEDULE_ITEM_STATES.ACTIVE,
    addedBy: user._id,
    addedAt: now,
  };
}

export function removeEligibleScheduleItem(draft, itemId) {
  const item = draft.items.id(itemId);
  if (!item) throw httpError(404, 'Course not found in this draft schedule.');
  if (item.isMandatory || item.source !== E.SCHEDULE_ITEM_SOURCES.ELIGIBLE) {
    throw httpError(409, 'Only non-mandatory eligible courses can be removed here.');
  }
  draft.items.pull({ _id: itemId });
  return item.courseCode;
}

async function companionCourses(schedule, extraCourses = []) {
  const ids = liveItems(schedule)
    .filter((i) => i.source !== E.SCHEDULE_ITEM_SOURCES.BACHELOR_PROJECT)
    .map((i) => i.course);
  const existing = ids.length
    ? await Course.find({ _id: { $in: ids } }).select('code courseType discipline').lean()
    : [];
  return [...existing, ...extraCourses];
}

const hasBachelorProject = (schedule) => liveItems(schedule).some(isBachelorProjectItem);

/**
 * Req 63 (for R71 and every other non-mandatory addition): refuses while a mandatory course that is
 * offered this term has not been added yet.
 */
export function assertMandatorySelectedFirst(ctx, draft) {
  const missing = unselectedMandatory(ctx.mandatory, draft, ctx.offeredCourseIds);
  if (missing.length) {
    throw httpError(409, `Add the mandatory courses first (Req 63): ${missing.map((c) => c.courseCode).join(', ')}.`);
  }
}

/* ------------------------------------------------------------------ */
/* Req 71–72: eligible non-mandatory courses                           */
/* ------------------------------------------------------------------ */

/** Add one currently eligible course to the student's open draft. */
export async function addEligibleCourse(user, studentId, { scheduleId, courseId } = {}) {
  assertCanBuildDrafts(user);
  if (!mongoose.isValidObjectId(studentId)) throw httpError(400, 'Invalid student ID.');
  if (!mongoose.isValidObjectId(scheduleId)) throw httpError(400, 'Invalid schedule ID.');
  const [id] = validIds([courseId], 'course');
  const schedule = await Schedule.findOne({
    _id: scheduleId,
    student: studentId,
    kind: E.SCHEDULE_KINDS.ADVISING,
  }).select('term');
  if (!schedule) throw httpError(404, 'Schedule not found for this student.');

  const ctx = await loadAdvisingContext(studentId, schedule.term, { user });
  assertDraftChangeAllowed(ctx);
  const draft = assertCurrentDraft(ctx, scheduleId);
  assertMandatorySelectedFirst(ctx, draft);

  const eligible = await getEligibleAdvisingCourses(studentId, scheduleId);
  if (!eligible.courses.some((course) => course.id === id)) {
    throw httpError(409, 'This course is no longer eligible for the selected term. Refresh the eligible-course list.');
  }

  const course = await Course.findOne({ _id: id, isArchived: { $ne: true } })
    .select('code name creditHours courseType discipline').lean();
  const offeringId = ctx.offeringByCourse.get(id);
  if (!course || !offeringId) {
    throw httpError(409, 'This course no longer has a published offering for the selected term.');
  }

  const approvedExtraHours = ctx.isProbation ? 0 : (draft.credit?.approvedExtraHours || 0);
  const allowedHours = ctx.allowance.allowance + approvedExtraHours;
  const hourProblems = eligibleAdditionProblems(draft, course, allowedHours, {
    canReceiveExtraHours: !ctx.isProbation,
  });
  if (hourProblems.length) throw httpError(409, hourProblems.join(' '));

  if (hasBachelorProject(draft)) {
    const companionProblems = bachelorCompanionProblems(
      await companionCourses(draft, [course]),
      ctx.policy.companionLimits,
    );
    if (companionProblems.length) throw httpError(409, companionProblems.join(' '));
  }

  draft.items.push(eligibleCourseItem(course, offeringId, user, ctx.attempts));
  const created = await saveDraft(ctx, draft, user);
  return { ...draftView(draft, ctx.allowance.allowance, created), added: [courseLabel(course)] };
}

/** Remove one non-mandatory course item from the open draft. */
export async function removeEligibleCourse(user, studentId, scheduleId, itemId) {
  assertCanBuildDrafts(user);
  if (!mongoose.isValidObjectId(studentId)) throw httpError(400, 'Invalid student ID.');
  if (!mongoose.isValidObjectId(scheduleId)) throw httpError(400, 'Invalid schedule ID.');
  if (!mongoose.isValidObjectId(itemId)) throw httpError(400, 'Invalid schedule item ID.');

  const schedule = await Schedule.findOne({
    _id: scheduleId,
    student: studentId,
    kind: E.SCHEDULE_KINDS.ADVISING,
  }).select('term');
  if (!schedule) throw httpError(404, 'Schedule not found for this student.');

  const ctx = await loadAdvisingContext(studentId, schedule.term, { user });
  assertDraftChangeAllowed(ctx);
  const draft = assertCurrentDraft(ctx, scheduleId);
  const removed = removeEligibleScheduleItem(draft, itemId);
  await saveDraft(ctx, draft, user);
  return { ...draftView(draft, ctx.allowance.allowance), removed };
}

/* ------------------------------------------------------------------ */
/* Req 63: mandatory courses                                           */
/* ------------------------------------------------------------------ */

/**
 * GET mandatory courses for the draft term, with what can be selected and why not. The order is the
 * priority from mandatoryCandidates(): by the course's semester, lowest first, failed and unattended mixed;
 * `kind` (failed / unattended) and `semester` are for the row label.
 */
export async function listMandatoryCourses(user, studentId, termId) {
  const ctx = await loadAdvisingContext(studentId, termId, { user });
  const inDraft = new Set(liveItems(ctx.schedule).map((i) => String(i.course)));
  const pendingByCourse = new Map(ctx.pendingRemovals.map((r) => [String(r.course), r]));
  const allowance = ctx.allowance.allowance;

  const courses = ctx.mandatory.map((c) => {
    const offered = ctx.offeredCourseIds.has(c.courseId);
    const selected = inDraft.has(c.courseId);
    const pending = pendingByCourse.get(c.courseId);
    let notSelectableReason = null;
    if (selected) notSelectableReason = 'Already in the draft schedule.';
    else if (!offered) notSelectableReason = `No published offering in ${ctx.term.name}.`;
    return {
      courseId: c.courseId,
      code: c.courseCode,
      name: c.courseName,
      creditHours: c.creditHours,
      result: c.result,
      kind: c.kind,
      semester: c.semester,
      priority: c.priority,
      latestAttempt: c.latestAttempt,
      offeredThisTerm: offered,
      inDraft: selected,
      selectable: !notSelectableReason,
      notSelectableReason,
      pendingRemoval: pending ? { id: pending._id, reason: pending.reason, requestedAt: pending.createdAt } : null,
    };
  });
  const toSelect = unselectedMandatory(ctx.mandatory, ctx.schedule, ctx.offeredCourseIds);
  return {
    term: { id: ctx.term._id, name: ctx.term.name, advisingOpen: ctx.term.isBeforeAdvisingDeadline() },
    allowance: { defined: ctx.allowance.defined, allowance, isProbation: ctx.isProbation },
    schedule: ctx.schedule ? draftView(ctx.schedule, allowance).schedule : null,
    credit: creditSummary(ctx.schedule, allowance),
    courses,
    // Req 63: other courses stay blocked until these are in the draft (same priority order as `courses`).
    mustSelectBeforeOtherCourses: toSelect.map((c) => c.courseCode),
  };
}

/** POST: add the selected mandatory courses to the draft (opens the draft if needed). All or nothing. */
export async function addMandatoryCourses(user, studentId, { termId, courseIds } = {}) {
  assertCanBuildDrafts(user);
  const ids = validIds(courseIds, 'course');
  const ctx = await loadAdvisingContext(studentId, termId, { user });
  assertDraftChangeAllowed(ctx);
  // Req 60: a project registered for this term goes into a new draft first, so these courses count against it.
  const { draft, registered } = await prepareDraftWithProject(ctx, user);

  const mandatoryById = new Map(ctx.mandatory.map((c) => [c.courseId, c]));
  const inDraft = new Set(liveItems(draft).map((i) => String(i.course)));
  const courses = await Course.find({ _id: { $in: ids } }).select('code name creditHours courseType discipline').lean();
  const courseById = new Map(courses.map((c) => [String(c._id), c]));

  const problems = [];
  ids.forEach((id) => {
    const course = courseById.get(id);
    const candidate = mandatoryById.get(id);
    if (!course) problems.push(`Course ${id} does not exist.`);
    else if (!candidate) problems.push(`${course.code} is not a mandatory course for this student (only failed or unattended courses without an approved removal are).`);
    else if (inDraft.has(id)) problems.push(`${course.code} is already in the draft schedule.`);
    else if (!ctx.offeredCourseIds.has(id)) problems.push(`${course.code} has no published offering in ${ctx.term.name}.`);
  });
  if (problems.length) throw httpError(problems.some((p) => p.includes('does not exist')) ? 404 : 409, problems.join(' '), problems);

  const selected = ids.map((id) => courseById.get(id));
  const allowedHours = ctx.allowance.allowance + (draft.credit?.approvedExtraHours || 0);
  // Req 59, 83: a probation student cannot receive extra hours, so only a removal can make room.
  const hourProblems = mandatoryAdditionProblems(draft, selected, allowedHours, { canReceiveExtraHours: !ctx.isProbation });
  if (hourProblems.length) throw httpError(409, hourProblems.join(' '), hourProblems);

  // Req 60: the companion limits still apply when the draft already holds the bachelor project.
  if (hasBachelorProject(draft)) {
    const limitProblems = bachelorCompanionProblems(await companionCourses(draft, selected), ctx.policy.companionLimits);
    if (limitProblems.length) throw httpError(409, limitProblems.join(' '), limitProblems);
  }

  selected.forEach((course) => {
    draft.items.push({
      course: course._id,
      courseCode: course.code,
      creditHours: course.creditHours,
      offering: ctx.offeringByCourse.get(String(course._id)),
      source: E.SCHEDULE_ITEM_SOURCES.MANDATORY,
      isMandatory: true,
      isRepeated: true, // failed / unattended before, so priced as a repeat (Req 83)
      state: E.SCHEDULE_ITEM_STATES.ACTIVE,
      addedBy: user._id,
      addedAt: new Date(),
    });
  });
  const created = await saveDraft(ctx, draft, user);
  if (registered) await clearRegistration(ctx.student);
  return { ...draftView(draft, ctx.allowance.allowance, created), added: selected.map(courseLabel) };
}

/* ------------------------------------------------------------------ */
/* Req 60: bachelor project                                            */
/* ------------------------------------------------------------------ */

/** The bachelor-project course for the student's major (or a common one) with a published offering. */
async function bachelorProjectCourse(ctx) {
  const majors = ctx.student.major === E.MAJORS.UNDECLARED ? ['ALL'] : [ctx.student.major, 'ALL'];
  const courses = await Course.find({ isBachelorProject: true, isArchived: { $ne: true } })
    .select('code name creditHours placements').lean();
  const forMajor = courses.filter((c) => (c.placements || []).some((p) => majors.includes(p.major)) || !(c.placements || []).length);
  const offered = forMajor.filter((c) => ctx.offeredCourseIds.has(String(c._id)));
  if (!offered.length) {
    throw httpError(409, `No bachelor project course for ${ctx.student.major} has a published offering in ${ctx.term.name}.`);
  }
  // Prefer the major-specific project over a common one.
  return offered.find((c) => c.placements?.some((p) => p.major === ctx.student.major)) || offered[0];
}

/** Req 59, 60: the student's bachelor-project eligibility for the context's term. */
async function projectEligibility(ctx) {
  const rules = { ...DEFAULT_BACHELOR_RULES, ...(ctx.program?.bachelorEligibility || {}) };
  return bachelorEligibility({
    student: ctx.student, attempts: ctx.attempts, curriculumCourses: await curriculumFor(ctx.student.major), rules,
    isProbation: ctx.isProbation, bachelorProjectCourseIds: await bachelorProjectCourseIds(),
  });
}

/** The project's schedule item: it takes every normal hour of the semester (kept in step by saveDraft). */
function projectItem(ctx, project, season, user) {
  return {
    course: project._id,
    courseCode: project.code,
    creditHours: ctx.allowance.allowance,
    offering: ctx.offeringByCourse.get(String(project._id)),
    source: E.SCHEDULE_ITEM_SOURCES.BACHELOR_PROJECT,
    isMandatory: false,
    isRepeated: ctx.attempts.some((a) => String(a.course) === String(project._id)),
    state: E.SCHEDULE_ITEM_STATES.ACTIVE,
    bachelorProjectSeason: season,
    addedBy: user._id,
    addedAt: new Date(),
  };
}

const seasonName = (season) => `${season[0].toUpperCase()}${season.slice(1)}`;

/**
 * POST: the bachelor project for Winter or Spring. The draft's own season adds it to this draft now; the other
 * season registers it for the next term of that season, where it is added as soon as that term's draft opens
 * (addRegisteredBachelorProject), so every other course there is extra hours.
 */
export async function addBachelorProject(user, studentId, { termId, season } = {}) {
  assertCanBuildDrafts(user);
  if (!BACHELOR_SEASONS.includes(season)) throw httpError(400, 'Season must be winter or spring.');
  const ctx = await loadAdvisingContext(studentId, termId, { user });
  if (season !== ctx.term.season) return registerBachelorProject(ctx, user, season);
  assertDraftChangeAllowed(ctx);

  // Req 59, 60: probation students are not eligible (checked here, so the R60 refusal names it).
  const eligibility = await projectEligibility(ctx);
  if (!eligibility.eligible) {
    throw httpError(409, `${ctx.student.fullName} is not eligible for the bachelor project. ${eligibility.reasons.join('. ')}.`, eligibility.reasons);
  }
  if (ctx.student.bachelorProjectRegistration) {
    throw httpError(409, `${ctx.student.fullName} is registered for the bachelor project in another term. Cancel that registration first.`);
  }

  const project = await bachelorProjectCourse(ctx);
  if (ctx.attempts.some((a) => String(a.course) === String(project._id) && a.result === E.ATTEMPT_RESULTS.PASSED)) {
    throw httpError(409, `${ctx.student.fullName} has already passed ${project.code}.`);
  }

  const draft = prepareDraft(ctx, user);
  if (hasBachelorProject(draft)) throw httpError(409, 'The bachelor project is already in this draft schedule.');
  assertMandatorySelectedFirst(ctx, draft);

  // Req 60: the courses already in the draft become extra hours, within the companion limits. Probation
  // students never get here (not eligible above), so these extra hours can be requested (Req 83).
  const limitProblems = bachelorCompanionProblems(await companionCourses(draft), ctx.policy.companionLimits);
  if (limitProblems.length) throw httpError(409, limitProblems.join(' '), limitProblems);

  draft.items.push(projectItem(ctx, project, season, user));
  const created = await saveDraft(ctx, draft, user);
  return { ...draftView(draft, ctx.allowance.allowance, created), added: [courseLabel(project)], season };
}

/** Req 60: register the project for the next term of the other season (nothing is added to this term). */
async function registerBachelorProject(ctx, user, season) {
  const { student } = ctx;
  if (student.enrollmentStatus === E.ENROLLMENT_STATUS.INACTIVE) {
    throw httpError(409, `${student.fullName} is not actively enrolled, so the bachelor project cannot be registered.`);
  }
  const eligibility = await projectEligibility(ctx);
  if (!eligibility.eligible) {
    throw httpError(409, `${student.fullName} is not eligible for the bachelor project. ${eligibility.reasons.join('. ')}.`, eligibility.reasons);
  }
  if (hasBachelorProject(ctx.schedule)) {
    throw httpError(409, `The bachelor project is already in the ${ctx.term.name} draft.`);
  }
  if (student.bachelorProjectRegistration) {
    throw httpError(409, `${student.fullName} is already registered for the bachelor project. Cancel that registration first.`);
  }
  const target = await bachelorTermFor(ctx.term, season);
  if (!target) throw httpError(409, `No ${seasonName(season)} term after ${ctx.term.name} has been created yet.`);
  assertTermNotEnded(target);
  if (await Schedule.exists({ student: student._id, term: target._id, kind: E.SCHEDULE_KINDS.ADVISING })) {
    throw httpError(409, `${target.name} already has a schedule for ${student.fullName}. Add the project from that term's draft.`);
  }

  await Student.updateOne({ _id: student._id }, {
    $set: {
      bachelorProjectRegistration: {
        term: target._id, season, registeredBy: personSnapshot(user), registeredAt: new Date(),
      },
    },
  });
  return { registered: { termId: target._id, termName: target.name, season } };
}

/** DELETE: cancel a registration for a later term (before that term's draft has picked it up). */
export async function cancelBachelorRegistration(user, studentId) {
  assertCanBuildDrafts(user);
  const ctx = await loadAdvisingContext(studentId, undefined, { user });
  const registration = ctx.student.bachelorProjectRegistration;
  if (!registration) throw httpError(404, 'There is no bachelor project registration to cancel.');
  await Student.updateOne({ _id: ctx.student._id }, { $set: { bachelorProjectRegistration: null } });
  const term = await AcademicTerm.findById(registration.term).select('name').lean();
  return { cancelled: { termName: term?.name ?? null, season: registration.season } };
}

/**
 * Req 60: when the draft of the term the project was registered for opens, the project goes in first and the
 * registration is cleared. Skipped (registration kept, shown on the Bachelor project tab) when the student is
 * no longer eligible or no project course is offered. Returns true when the project was added (not saved).
 */
async function addRegisteredBachelorProject(ctx, draft, user) {
  const registration = ctx.student.bachelorProjectRegistration;
  if (!registration || String(registration.term) !== String(ctx.term._id) || hasBachelorProject(draft)) return false;
  if (!(await projectEligibility(ctx)).eligible) return false;
  let project;
  try {
    project = await bachelorProjectCourse(ctx);
  } catch {
    return false; // no published project offering in this term yet
  }
  draft.items.push(projectItem(ctx, project, registration.season, user));
  return true;
}

const clearRegistration = (student) => Student.updateOne({ _id: student._id }, { $set: { bachelorProjectRegistration: null } });

/** A new draft for the term (or the open one): with a registered project added when the draft is new. */
async function prepareDraftWithProject(ctx, user) {
  const draft = prepareDraft(ctx, user);
  const registered = draft.isNew ? await addRegisteredBachelorProject(ctx, draft, user) : false;
  return { draft, registered };
}

/** Req 62 + 60: called right after an advising draft is created (advisingScheduleDraftService). */
export async function applyBachelorRegistration(user, studentId, termId) {
  const ctx = await loadAdvisingContext(studentId, termId, { user });
  if (!ctx.schedule || ctx.schedule.state !== E.SCHEDULE_STATES.DRAFT) return false;
  if (!(await addRegisteredBachelorProject(ctx, ctx.schedule, user))) return false;
  await saveDraft(ctx, ctx.schedule, user);
  await clearRegistration(ctx.student);
  return true;
}
