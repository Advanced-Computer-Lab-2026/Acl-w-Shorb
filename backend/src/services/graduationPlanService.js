// Reqs 103–107 — an advisor creates, updates, deletes (while a draft) and submits a graduation plan for an advising
// student, and sees their own plans. Drafts may be saved unfinished and are private to their creator.
// validatePlan() is pure (no database) so Reqs 104–107 can reuse it.
//
// Rules (change them here):
//   - Remaining courses: non-elective curriculum courses (placements for ALL or the student's major) never
//     attempted, plus failed / unattended courses never passed. Approved mandatory removals are NOT excluded:
//     a removal applies only to its own term and the course is mandatory again when it is taught again (Reqs 64,
//     69; TA 2026-11-20), so it still has to be planned. In-progress courses count as passed. Elective slots are not modelled as courses, so not required.
//   - Plan terms: the next HORIZON terms after the current term (winter -> spring -> summer -> winter).
//   - Credit limit per term: the standard allowance for that semester (creditHours.standardAllowance),
//     25% less (rounded up) on probation; semesters without a band use creditHours.maxTotal. Increases
//     require an unrevoked extra-hours approval for the same term, within the eligibility caps.
//     Planning does not activate hours or courses; settlement is required by the scheduling flow.
//   - Summer terms do not advance the semester number.
//   - Prerequisites: passed, in progress now, or planned in a strictly earlier term.
//   - Exit exam: an approved request for a remaining failed course leaves that course out of the terms.
//   - A new plan is a draft (submitted in Req 107).
import * as E from '../constants/index.js';
import mongoose from 'mongoose';
import { notify } from './notificationService.js';
import {
  AcademicTerm, Course, CourseAttempt, ExitExamRequest, ExtraHoursRequest, GraduationPlan,
  Student,
} from '../models/index.js';
import httpError from '../utils/httpError.js';
import { getSetting } from './settingsService.js';

const SEASON_ORDER = [E.SEASONS.WINTER, E.SEASONS.SPRING, E.SEASONS.SUMMER];
const HORIZON = 3; // the next Winter, Spring and Summer, within one year
const termKey = (t) => `${t.academicYear}|${t.season}`;
const termName = (t) => `${t.season[0].toUpperCase()}${t.season.slice(1)} ${t.academicYear}`;

/** The terms after `current`: winter -> spring -> summer -> winter of the next academic year. */
export function nextTerms(current, count = HORIZON) {
  let year = Number(current.academicYear.slice(0, 4));
  let i = SEASON_ORDER.indexOf(current.season);
  const out = [];
  for (let k = 0; k < count; k += 1) {
    i += 1;
    if (i === SEASON_ORDER.length) { i = 0; year += 1; }
    out.push({ academicYear: `${year}/${year + 1}`, season: SEASON_ORDER[i] });
  }
  return out;
}

/** Standard credit-hour allowance for a semester, reduced (rounded up) on probation. */
export function standardLimit(semester, standing, { bands, probationPercent, maxTotal }) {
  const band = bands.find((b) => semester >= b.fromSemester && semester <= b.toSemester);
  const base = band?.hours ?? maxTotal;
  return standing === E.ACADEMIC_STANDING.PROBATION
    ? Math.ceil((base * (100 - probationPercent)) / 100)
    : base;
}

function effectiveLimit(student, semester, term, policy) {
  const standard = standardLimit(semester, student.academicStanding, policy);
  const approved = policy.approvedHoursByTerm?.[termKey(term)] || 0;
  const extra = student.academicStanding === E.ACADEMIC_STANDING.PROBATION ? 0 : approved;
  return Math.min(policy.maxTotal, standard + extra,
    student.graduatingWithinOneYear ? policy.maxTotal : standard + 3);
}

/**
 * Pure validation. Returns { issues, terms } where terms are the plan terms (in order) with their
 * effective credit-hour limit and resolved courses.
 *   remaining: Map(courseId -> { id, code, creditHours, offeringSeasons, prerequisites: [ids] })
 *   doneIds:   Set of course ids already passed or in progress
 */
export function validatePlan({
  student, terms, remaining, doneIds, exitCourseId = null, allowedTerms, policy,
}) {
  const issues = [];
  const issue = (code, message, extra = {}) => issues.push({ code, message, ...extra });

  const order = new Map(allowedTerms.map((t, i) => [termKey(t), i]));
  const seenTerms = new Set();
  const planned = new Map(); // courseId -> index of the term it is planned in
  let semester = student.currentSemester;
  let lastIdx = -1;
  const resolved = [];

  const sorted = [...terms].sort((a, b) => (order.get(termKey(a)) ?? Infinity) - (order.get(termKey(b)) ?? Infinity));

  sorted.forEach((t) => {
    const idx = order.get(termKey(t));
    if (idx === undefined) {
      issue('invalid_term', `${termName(t)} is not one of the next ${allowedTerms.length} terms.`, { term: termKey(t) });
      return;
    }
    if (seenTerms.has(termKey(t))) {
      issue('duplicate_term', `${termName(t)} appears twice.`, { term: termKey(t) });
      return;
    }
    seenTerms.add(termKey(t));
    // Skipped (unplanned) terms still pass: count the regular terms between this one and the last.
    for (let k = lastIdx + 1; k <= idx; k += 1) {
      if (allowedTerms[k].season !== E.SEASONS.SUMMER) semester += 1; // summer does not advance the semester
    }
    lastIdx = idx;

    // A client-supplied limit is not evidence of a separate extra-hours approval.
    const limit = effectiveLimit(student, semester, t, policy);

    let hours = 0;
    const courses = [];
    (t.courseIds || []).forEach((id) => {
      const course = remaining.get(String(id));
      if (!course) {
        issue('not_remaining', 'A selected course is not a remaining course for this student.', { course: String(id), term: termKey(t) });
        return;
      }
      if (course.id === exitCourseId) {
        issue('exit_exam_conflict', `${course.code} is covered by the exit exam and cannot also be assigned to a term.`, { course: course.code });
        return;
      }
      if (planned.has(course.id)) {
        issue('duplicate_course', `${course.code} is assigned more than once.`, { course: course.code });
        return;
      }
      if (!(course.offeringSeasons || []).includes(t.season)) {
        issue('season_not_offered', `${course.code} is not offered in ${t.season}.`, { course: course.code, term: termKey(t) });
      }
      planned.set(course.id, idx);
      hours += course.creditHours;
      courses.push(course);
    });

    if (hours > limit) {
      issue('credit_limit', `${termName(t)} has ${hours} credit hours; the limit is ${limit}.`, { term: termKey(t), hours, limit });
    }
    resolved.push({ ...t, creditHourLimit: limit, courses, hours });
  });

  // Prerequisites must be done already, or planned in a strictly earlier term.
  resolved.forEach((t) => t.courses.forEach((course) => {
    (course.prerequisites || []).forEach((pre) => {
      if (doneIds.has(pre)) return;
      const preIdx = planned.get(pre);
      if (preIdx === undefined || preIdx >= planned.get(course.id)) {
        const preCode = remaining.get(pre)?.code ?? 'a prerequisite';
        issue('prerequisite_order', `${course.code} needs ${preCode} to be completed in an earlier term.`, { course: course.code, prerequisite: preCode });
      }
    });
  }));

  // Every remaining course must be assigned (the exit-exam course is the only exception).
  remaining.forEach((course) => {
    if (!planned.has(course.id) && course.id !== exitCourseId) {
      issue('unassigned', `${course.code} is not assigned to any term.`, { course: course.code });
    }
  });

  return { issues, terms: resolved };
}

/* ---------------- data loading ---------------- */

export async function loadContext(student) {
  const majors = student.major === E.MAJORS.UNDECLARED ? ['ALL'] : ['ALL', student.major];
  const [attempts, curriculum, currentTerm, bands, probationPercent, maxTotal, approvals] = await Promise.all([
    CourseAttempt.find({ student: student._id }).select('course result').lean(),
    Course.find({ isArchived: false, courseType: { $ne: E.COURSE_TYPES.ELECTIVE }, 'placements.major': { $in: majors } })
      .select('_id').lean(),
    AcademicTerm.findOne({ isCurrent: true }).lean(),
    getSetting('creditHours.standardAllowance'),
    getSetting('creditHours.probationReductionPercent'),
    getSetting('creditHours.maxTotal'),
    ExtraHoursRequest.find({ student: student._id, 'decision.status': E.DECISION_STATUS.APPROVED,
      'settlement.status': { $nin: [E.SETTLEMENT_STATUS.CANCELLED, E.SETTLEMENT_STATUS.REFUNDED] },
      revokedAt: null, 'cancellation.cancelledAt': null,
    }).populate({ path: 'term', select: 'academicYear season' }).lean(),
  ]);
  if (!currentTerm) throw httpError(409, 'There is no current academic term.');

  const done = new Set();
  const failed = new Set();
  const seen = new Set();
  attempts.forEach((a) => {
    const id = String(a.course);
    seen.add(id);
    if (a.result === E.ATTEMPT_RESULTS.PASSED || a.result === E.ATTEMPT_RESULTS.IN_PROGRESS) done.add(id);
    else failed.add(id); // failed or unattended
  });
  done.forEach((id) => failed.delete(id));

  const remainingIds = new Set([
    ...failed,
    ...curriculum.map((c) => String(c._id)).filter((id) => !seen.has(id)),
  ]);
  const docs = await Course.find({ _id: { $in: [...remainingIds] } })
    .select('code name creditHours offeringSeasons prerequisites').lean();

  const remaining = new Map(docs.map((c) => [String(c._id), {
    id: String(c._id),
    code: c.code,
    name: c.name,
    creditHours: c.creditHours,
    offeringSeasons: c.offeringSeasons || [],
    prerequisites: (c.prerequisites || []).map(String),
    isFailed: failed.has(String(c._id)),
  }]));

  return {
    currentTerm,
    remaining,
    doneIds: done,
    failedIds: failed,
    allowedTerms: nextTerms(currentTerm),
    policy: { bands, probationPercent, maxTotal, approvedHoursByTerm: approvals.reduce((limits, request) => {
      if (request.term?.academicYear && request.term?.season) {
        const key = termKey(request.term);
        limits[key] = (limits[key] || 0) + request.requestedHours;
      }
      return limits;
    }, {}) },
  };
}

/** Advisors work with advising students only. `forbidden` is the 403 message (e.g. the exit exam's own). */
export async function loadAdvisingStudent(
  advisor,
  studentId,
  forbidden = 'Graduation plans are created by advisors for advising students.',
) {
  if (!/^[0-9a-f]{24}$/i.test(String(studentId || ''))) throw httpError(400, 'Invalid student ID.');
  const student = await Student.findById(studentId);
  if (!student) throw httpError(404, 'Student not found.');
  if (advisor.role !== E.ROLES.ADVISOR || student.studentType !== E.STUDENT_TYPES.ADVISING) {
    throw httpError(403, forbidden);
  }
  return student;
}

/**
 * Advisors removed from the advising system keep read access to their own plans but cannot create, change,
 * delete or submit one, or request an exit exam (same rule as advising drafts, slot changes and extra hours).
 */
export function assertAdvisingMember(advisor, action) {
  if (advisor.role === E.ROLES.ADVISOR && !advisor.advising?.isMember) {
    throw httpError(403, `You are not in the advising system, so you cannot ${action}.`);
  }
}

/** Everything the planning screen needs: remaining courses, next terms with standard limits, exit exams. */
export async function getPlanningData(advisor, studentId) {
  const student = await loadAdvisingStudent(advisor, studentId);
  const ctx = await loadContext(student);

  let semester = student.currentSemester;
  const terms = ctx.allowedTerms.map((t) => {
    if (t.season !== E.SEASONS.SUMMER) semester += 1;
    return { ...t, standardCreditHourLimit: effectiveLimit(student, semester, t, ctx.policy) };
  });

  const exitExams = await ExitExamRequest.find({ student: student._id }).sort({ createdAt: -1 }).lean();
  const approvedExitExams = exitExams.filter((e) => e.decision?.status === E.DECISION_STATUS.APPROVED);

  return {
    student: {
      id: student._id,
      name: student.fullName,
      studentId: student.studentId,
      currentSemester: student.currentSemester,
      standing: student.academicStanding,
    },
    currentTerm: { academicYear: ctx.currentTerm.academicYear, season: ctx.currentTerm.season },
    remainingCourses: [...ctx.remaining.values()].map((c) => ({
      courseId: c.id,
      code: c.code,
      name: c.name,
      creditHours: c.creditHours,
      offeringSeasons: c.offeringSeasons,
      isFailed: c.isFailed,
      prerequisites: c.prerequisites.map((p) => ctx.remaining.get(p)?.code).filter(Boolean),
    })),
    terms,
    maxCreditHourLimit: ctx.policy.maxTotal,
    approvedExitExams: approvedExitExams
      .filter((e) => ctx.failedIds.has(String(e.course)))
      .map((e) => ({ requestId: e._id, courseId: e.course, courseCode: e.courseCode })),
    // Every exit-exam request for this student, newest first, so the Advisor sees pending ones and the
    // Coordinator's response (Reqs 108, 109).
    exitExamRequests: exitExams.map((e) => ({
      id: e._id,
      courseCode: e.courseCode,
      status: e.decision?.status ?? E.DECISION_STATUS.PENDING,
      requestedAt: e.createdAt,
      requestedBy: e.requestedBy?.fullName ?? null,
      note: e.decision?.note ?? null,
      decidedBy: e.decision?.decidedBy?.fullName ?? null,
      decidedAt: e.decision?.decidedAt ?? null,
    })),
    canEdit: Boolean(advisor.advising?.isMember),
  };
}

function checkTerms(body, allowEmpty = false) {
  const { terms } = body || {};
  if (!Array.isArray(terms) || (terms.length === 0 && !allowEmpty)) throw httpError(400, 'Assign courses to at least one term.');
  terms.forEach((t) => {
    if (!t || !SEASON_ORDER.includes(t.season) || !/^\d{4}\/\d{4}$/.test(t.academicYear || '') || !Array.isArray(t.courseIds)) {
      throw httpError(400, 'Each term needs academicYear (e.g. 2027/2028), season and courseIds.');
    }
    if (t.creditHourLimit != null && !(Number.isFinite(t.creditHourLimit) && t.creditHourLimit > 0)) {
      throw httpError(400, 'creditHourLimit must be a positive number.');
    }
  });
}

export const personOf = (user) => ({ user: user._id, fullName: user.fullName, email: user.email, role: user.role });

/**
 * Validates the terms and the exit exam for `student`; returns the fields to store on the plan (Reqs 103, 104).
 * allowIncomplete (Req 106): an unfinished draft may leave remaining courses unassigned.
 */
async function buildPlanParts(student, body, { allowIncomplete = false } = {}) {
  const ctx = await loadContext(student);

  let exitRequest = null;
  if (body.exitExamRequestId) {
    if (!/^[0-9a-f]{24}$/i.test(String(body.exitExamRequestId))) throw httpError(400, 'Invalid exit-exam request ID.');
    exitRequest = await ExitExamRequest.findOne({
      _id: body.exitExamRequestId, student: student._id, 'decision.status': E.DECISION_STATUS.APPROVED,
    });
    if (!exitRequest) throw httpError(400, 'That exit-exam request is not approved for this student.');
    if (ctx.failedIds.size !== 1 || !ctx.failedIds.has(String(exitRequest.course))) {
      throw httpError(400, "The exit-exam course is not one of the student's remaining failed courses.");
    }
  }

  const { issues, terms: resolved } = validatePlan({
    student,
    terms: body.terms,
    remaining: ctx.remaining,
    doneIds: ctx.doneIds,
    exitCourseId: exitRequest ? String(exitRequest.course) : null,
    allowedTerms: ctx.allowedTerms,
    policy: ctx.policy,
  });
  // An unfinished draft may leave courses unassigned; every other rule still applies (Req 106).
  const blocking = allowIncomplete ? issues.filter((i) => i.code !== 'unassigned') : issues;
  if (blocking.length) throw httpError(400, 'The graduation plan is not valid.', blocking);

  // A future term may not exist yet; link the ones that do. (MongoDB rejects an empty $or.)
  const existingTerms = resolved.length
    ? await AcademicTerm.find({
      $or: resolved.map((t) => ({ academicYear: t.academicYear, season: t.season })),
    }).select('academicYear season').lean()
    : [];
  const termId = new Map(existingTerms.map((t) => [termKey(t), t._id]));

  return {
    terms: resolved.map((t) => ({
      academicYear: t.academicYear,
      season: t.season,
      term: termId.get(termKey(t)) ?? null,
      creditHourLimit: t.creditHourLimit,
      courses: t.courses.map((c) => ({ course: c.id, courseCode: c.code, creditHours: c.creditHours })),
    })),
    exitExamRequest: exitRequest?._id ?? null,
    exitExamCourse: exitRequest?.course ?? null,
  };
}

/**
 * POST body: { studentId, terms: [{ academicYear, season, courseIds: [], creditHourLimit? }], exitExamRequestId? }
 * Creates the plan as a draft. It must be valid and complete (Req 103); otherwise 400 with every issue.
 * With unfinished: true (Req 106) courses may stay unassigned and terms may be empty; Req 107 re-checks on submit.
 */
export async function createGraduationPlan(advisor, body) {
  const unfinished = body?.unfinished === true;
  const input = unfinished && body.terms == null ? { ...body, terms: [] } : body;
  checkTerms(input, unfinished);
  if (!input.studentId) throw httpError(400, 'studentId is required.');

  const student = await loadAdvisingStudent(advisor, input.studentId);
  assertAdvisingMember(advisor, 'create graduation plans');
  // One graduation plan per student: an accepted plan is final (the open draft / submitted one is the unique index).
  if (await GraduationPlan.exists({ student: student._id, status: E.GRADUATION_PLAN_STATUS.ACCEPTED })) {
    throw httpError(409, `${student.fullName} already has an accepted graduation plan.`);
  }
  const parts = await buildPlanParts(student, input, { allowIncomplete: unfinished });

  const by = personOf(advisor);
  try {
    return await GraduationPlan.create({
      student: student._id,
      studentSnapshot: {
        user: student._id, fullName: student.fullName, email: student.email, role: E.ROLES.STUDENT, studentId: student.studentId,
      },
      createdBy: by,
      status: E.GRADUATION_PLAN_STATUS.DRAFT,
      ...parts,
      history: [{ to: E.GRADUATION_PLAN_STATUS.DRAFT, by }],
    });
  } catch (err) {
    if (err?.code === 11000) throw httpError(409, 'This student already has an open graduation plan.');
    throw err;
  }
}

/**
 * Req 104 — update a graduation plan I created while it is still a draft.
 * PUT body: { terms: [...], exitExamRequestId? } (same shape and rules as creating). The student cannot
 * change; leaving out exitExamRequestId clears the exit-exam link.
 */
export async function updateGraduationPlan(advisor, planId, body) {
  if (!/^[0-9a-f]{24}$/i.test(String(planId || ''))) throw httpError(400, 'Invalid graduation plan ID.');
  const unfinished = body?.unfinished === true;
  const input = unfinished && body.terms == null ? { ...body, terms: [] } : body;
  checkTerms(input, unfinished);

  // Other advisors' plans are invisible: same 404 as a plan that does not exist.
  const plan = await GraduationPlan.findOne({ _id: planId, 'createdBy.user': advisor._id });
  if (!plan) throw httpError(404, 'Graduation plan not found.');
  if (plan.status !== E.GRADUATION_PLAN_STATUS.DRAFT) {
    throw httpError(409, `A ${plan.status} plan cannot be updated. Only a draft can be changed.`);
  }

  const student = await loadAdvisingStudent(advisor, plan.student);
  assertAdvisingMember(advisor, 'change graduation plans');
  const parts = await buildPlanParts(student, input, { allowIncomplete: unfinished });

  // The status check is part of the write, so a submit that lands in between wins and this fails.
  const updated = await GraduationPlan.findOneAndUpdate(
    { _id: plan._id, 'createdBy.user': advisor._id, status: E.GRADUATION_PLAN_STATUS.DRAFT, __v: plan.__v },
    {
      $set: parts,
      $inc: { __v: 1 },
      $push: {
        history: {
          from: E.GRADUATION_PLAN_STATUS.DRAFT, to: E.GRADUATION_PLAN_STATUS.DRAFT, by: personOf(advisor), note: 'Plan updated',
        },
      },
    },
    { returnDocument: 'after', runValidators: true },
  );
  if (!updated) throw httpError(409, 'This plan is no longer a draft and cannot be updated.');
  return updated;
}

/**
 * Req 105 — delete a graduation plan I created while it is still a draft.
 * A submitted (or accepted) plan cannot be deleted. Deleting frees the student for a new plan.
 */
export async function deleteGraduationPlan(advisor, planId) {
  if (!/^[0-9a-f]{24}$/i.test(String(planId || ''))) throw httpError(400, 'Invalid graduation plan ID.');

  // Other advisors' plans are invisible: same 404 as a plan that does not exist.
  const plan = await GraduationPlan.findOne({ _id: planId, 'createdBy.user': advisor._id }).select('status');
  if (!plan) throw httpError(404, 'Graduation plan not found.');
  if (plan.status !== E.GRADUATION_PLAN_STATUS.DRAFT) {
    throw httpError(409, `A ${plan.status} plan cannot be deleted. Only a draft can be deleted.`);
  }
  assertAdvisingMember(advisor, 'delete graduation plans');

  // The status check is part of the write, so a submit that lands in between wins and this fails.
  const result = await GraduationPlan.deleteOne({
    _id: plan._id, 'createdBy.user': advisor._id, status: E.GRADUATION_PLAN_STATUS.DRAFT,
  });
  if (result.deletedCount !== 1) throw httpError(409, 'This plan is no longer a draft and cannot be deleted.');

  // An exit-exam request that pointed at this plan no longer does.
  await ExitExamRequest.updateMany({ graduationPlan: plan._id }, { $set: { graduationPlan: null } });
}

/**
 * Req 106 — plans I created, newest first. Drafts are private: only the creating advisor ever gets them.
 * Query: ?status=draft|submitted|accepted|rejected  &studentId=<id>
 * (Coordinator / student views built later must never return status: draft.)
 */
export async function listMyGraduationPlans(advisor, query = {}) {
  const filter = { 'createdBy.user': advisor._id };
  if (query.status) {
    if (!E.values(E.GRADUATION_PLAN_STATUS).includes(query.status)) throw httpError(400, 'Unknown plan status.');
    filter.status = query.status;
  }
  if (query.studentId) {
    if (!/^[0-9a-f]{24}$/i.test(String(query.studentId))) throw httpError(400, 'Invalid student ID.');
    filter.student = query.studentId;
  }
  return GraduationPlan.find(filter).sort({ updatedAt: -1 }).lean();
}

/** Req 106 — one of my plans; a draft also reports which remaining courses are still unassigned. */
export async function getMyGraduationPlan(advisor, planId) {
  if (!/^[0-9a-f]{24}$/i.test(String(planId || ''))) throw httpError(400, 'Invalid graduation plan ID.');
  // Other advisors' plans (drafts included) are invisible: same 404 as a plan that does not exist.
  const plan = await GraduationPlan.findOne({ _id: planId, 'createdBy.user': advisor._id }).lean();
  if (!plan) throw httpError(404, 'Graduation plan not found.');
  if (plan.status !== E.GRADUATION_PLAN_STATUS.DRAFT) return plan;

  const student = await Student.findById(plan.student);
  if (!student) return plan;
  const ctx = await loadContext(student);
  const assigned = new Set(plan.terms.flatMap((t) => t.courses.map((c) => String(c.course))));
  const exitId = plan.exitExamCourse ? String(plan.exitExamCourse) : null;
  const unassignedCourses = [...ctx.remaining.values()]
    .filter((c) => !assigned.has(c.id) && c.id !== exitId)
    .map((c) => ({ courseId: c.id, code: c.code, name: c.name, creditHours: c.creditHours }));
  return { ...plan, isComplete: unassignedCourses.length === 0, unassignedCourses };
}

/**
 * Req 107 — submit a finalized plan. Allowed only when every remaining course is assigned to one of the
 * next terms, or the only unassigned failed course has an approved exit-exam request. The plan is checked
 * again against the student's current record. Once submitted it is read-only (update and delete return 409)
 * until the Coordinator decides.
 */
export async function submitGraduationPlan(advisor, planId) {
  if (!/^[0-9a-f]{24}$/i.test(String(planId || ''))) throw httpError(400, 'Invalid graduation plan ID.');

  // Other advisors' plans are invisible: same 404 as a plan that does not exist.
  const plan = await GraduationPlan.findOne({ _id: planId, 'createdBy.user': advisor._id });
  if (!plan) throw httpError(404, 'Graduation plan not found.');
  if (plan.status !== E.GRADUATION_PLAN_STATUS.DRAFT) {
    throw httpError(409, `A ${plan.status} plan cannot be submitted. Only a draft can be submitted.`);
  }

  const student = await loadAdvisingStudent(advisor, plan.student);
  assertAdvisingMember(advisor, 'submit graduation plans');
  const ctx = await loadContext(student);

  // The exit exam must still be approved and still cover a remaining failed course.
  let exitCourseId = null;
  if (plan.exitExamRequest) {
    const exit = await ExitExamRequest.findOne({
      _id: plan.exitExamRequest, student: student._id, 'decision.status': E.DECISION_STATUS.APPROVED,
    }).select('course');
    if (!exit || ctx.failedIds.size !== 1 || !ctx.failedIds.has(String(exit.course))) {
      throw httpError(409, 'The exit-exam request on this plan is no longer approved for a remaining failed course. Update the plan first.');
    }
    exitCourseId = String(exit.course);
  }

  const { issues } = validatePlan({
    student,
    terms: plan.terms.map((t) => ({
      academicYear: t.academicYear,
      season: t.season,
      creditHourLimit: t.creditHourLimit,
      courseIds: t.courses.map((c) => String(c.course)),
    })),
    remaining: ctx.remaining,
    doneIds: ctx.doneIds,
    exitCourseId,
    allowedTerms: ctx.allowedTerms,
    policy: ctx.policy,
  });
  if (issues.length) throw httpError(400, 'The graduation plan cannot be submitted yet.', issues);
  if (!plan.terms.some((t) => t.courses.length) && !exitCourseId) {
    throw httpError(400, 'The graduation plan is empty: assign the remaining courses to terms first.');
  }

  // The status check is part of the write, so two submits (or a submit and a delete) cannot both win.
  return mongoose.connection.transaction(async (session) => {
    const submitted = await GraduationPlan.findOneAndUpdate(
      { _id: plan._id, 'createdBy.user': advisor._id, status: E.GRADUATION_PLAN_STATUS.DRAFT, __v: plan.__v },
      {
        $set: { status: E.GRADUATION_PLAN_STATUS.SUBMITTED, submittedAt: new Date() },
        $inc: { __v: 1 },
        $push: {
          history: {
            from: E.GRADUATION_PLAN_STATUS.DRAFT, to: E.GRADUATION_PLAN_STATUS.SUBMITTED, by: personOf(advisor), note: 'Plan submitted',
          },
        },
      },
      { returnDocument: 'after', session },
    );
    if (!submitted) throw httpError(409, 'This plan is no longer a draft and cannot be submitted.');

    if (submitted.exitExamRequest) {
      await ExitExamRequest.updateOne({ _id: submitted.exitExamRequest }, { $set: { graduationPlan: submitted._id } }, { session });
    }
    await notify(E.NOTIFICATION_TYPES.GRADUATION_PLAN_SUBMITTED, {
      studentId: student._id, entity: { kind: 'GraduationPlan', id: submitted._id }, occurrence: submitted.submittedAt.toISOString(),
      message: `${student.fullName} (${student.studentId}) has a graduation plan awaiting your decision.`,
    }, { session });
    return submitted;
  });
}
