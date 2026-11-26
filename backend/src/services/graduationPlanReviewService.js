/**
 * Coordinator review of graduation plans and the student's accepted plan.
 *   Req 110  Coordinator: every plan that is not a private draft (submitted or accepted). Advisors keep their own
 *            list (graduationPlanService.listMyGraduationPlans), which already shows the plans they submitted.
 *   Req 111  filter by status, Advisor and submission date (Cairo calendar days).
 *   Req 112  search by student ID, or the Advisor's name or GUC email.
 *   Req 113  accept or reject a submitted plan with a response note:
 *              accept -> status 'accepted', Student.graduatingWithinOneYear = true, the student can now see it;
 *              reject -> back to the creating Advisor as a private 'draft' (the decision stays in history).
 *   Req 114  Advising student: their latest accepted plan (never a draft or a plan still under review).
 *
 * Drafts are private to their creating Advisor (Req 110, 111), so every Coordinator query excludes them.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { Course, GraduationPlan } from '../models/index.js';
import { Student } from '../models/User.js';
import httpError from '../utils/httpError.js';
import personSnapshot from '../utils/personSnapshot.js';
import { escapeRegex } from './studentDirectory.js';
import { cairoDayStart } from './financialRecordService.js';
import { createNotification, notify } from './notificationService.js';

const STATUS = E.GRADUATION_PLAN_STATUS;
// What a Coordinator may see. A rejected plan is a private draft again, so it is not listed (Req 111 rule).
export const REVIEW_STATUSES = [STATUS.SUBMITTED, STATUS.ACCEPTED];
export const PLAN_LIST_LIMITS = Object.freeze({ SEARCH: 100, PAGE_SIZE: 25, MAX_PAGE_SIZE: 100 });
const NOTE_MAX = 2000; // decisionSchema.note maxlength
const DECIDABLE = [E.DECISION_STATUS.APPROVED, E.DECISION_STATUS.REJECTED];
const OBJECT_ID = /^[a-f\d]{24}$/i;

// ---------- query parsing (pure) ----------

function assertId(value, label) {
  if (typeof value !== 'string' || !OBJECT_ID.test(value)) throw httpError(400, `Invalid ${label}.`);
  return value;
}

function queryText(query, key) {
  const value = query[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw httpError(400, `${key} must be a single value.`);
  return value.trim() || undefined;
}

function calendarDate(value, key) {
  if (!value) return undefined;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw httpError(400, `${key} must be a valid date in YYYY-MM-DD format.`);
  }
  return value;
}

function positiveInt(value, fallback, max, key) {
  if (value === undefined) return fallback;
  if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > max) throw httpError(400, `${key} must be a whole number from 1 to ${max}.`);
  return Number(value);
}

const nextDay = (ymd) => new Date(Date.parse(`${ymd}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** GET query for Req 110-112: status, advisor, from, to (YYYY-MM-DD, Cairo), search, page, pageSize. */
export function parsePlanReviewQuery(query = {}) {
  const read = (key) => queryText(query, key);
  const search = read('search');
  if (search && search.length > PLAN_LIST_LIMITS.SEARCH) throw httpError(400, `Search must be ${PLAN_LIST_LIMITS.SEARCH} characters or fewer.`);
  const status = read('status');
  if (status && !REVIEW_STATUSES.includes(status)) throw httpError(400, `Status must be one of: ${REVIEW_STATUSES.join(', ')}.`);
  const advisor = read('advisor');
  if (advisor) assertId(advisor, 'Advisor ID');
  const from = calendarDate(read('from'), 'from');
  const to = calendarDate(read('to'), 'to');
  if (from && to && from > to) throw httpError(400, 'The "from" date must not be after the "to" date.');
  const page = positiveInt(read('page'), 1, 100000, 'page');
  const pageSize = positiveInt(read('pageSize'), PLAN_LIST_LIMITS.PAGE_SIZE, PLAN_LIST_LIMITS.MAX_PAGE_SIZE, 'pageSize');
  return { search, status, advisor, from, to, page, pageSize, skip: (page - 1) * pageSize };
}

/** Req 112: one search box for the student ID or the Advisor's name or GUC email (partial, case-insensitive). */
export function planSearchClauses(search) {
  const contains = (pattern) => ({ $regex: pattern, $options: 'i' });
  const plain = escapeRegex(search);
  const words = search.split(/\s+/).map(escapeRegex).join('\\s+');
  return [
    { 'studentSnapshot.studentId': contains(plain) },
    { 'createdBy.fullName': contains(words) },
    { 'createdBy.email': contains(plain) },
  ];
}

/** Mongo filter for Req 110-112. Drafts never match, whatever the query says. */
export function buildPlanReviewFilter(input) {
  const filter = { status: input.status ? input.status : { $in: REVIEW_STATUSES } };
  if (input.advisor) filter['createdBy.user'] = new mongoose.Types.ObjectId(input.advisor);
  if (input.from || input.to) {
    filter.submittedAt = {
      ...(input.from ? { $gte: cairoDayStart(input.from) } : {}),
      ...(input.to ? { $lt: cairoDayStart(nextDay(input.to)) } : {}),
    };
  }
  if (input.search) filter.$or = planSearchClauses(input.search);
  return filter;
}

// ---------- presentation ----------

const sumHours = (courses) => courses.reduce((n, c) => n + (Number(c.creditHours) || 0), 0);
const person = (p) => (p ? { id: p.user ?? null, fullName: p.fullName, email: p.email, role: p.role ?? null } : null);

/**
 * A plan as the Coordinator and the student see it. `courses` maps course id -> { code, name } so course names
 * show (the plan only stores the code). `withHistory` adds the status history (Coordinator only).
 */
export function planView(plan, courses = new Map(), { withHistory = false } = {}) {
  const course = (id, fallbackCode) => ({ id, code: courses.get(String(id))?.code ?? fallbackCode, name: courses.get(String(id))?.name ?? null });
  const terms = (plan.terms || []).map((t) => ({
    academicYear: t.academicYear,
    season: t.season,
    creditHourLimit: t.creditHourLimit ?? null,
    totalHours: sumHours(t.courses || []),
    courses: (t.courses || []).map((c) => ({ ...course(c.course, c.courseCode), creditHours: c.creditHours })),
  }));
  const decided = plan.decision?.decidedAt ? {
    status: plan.decision.status, decidedBy: person(plan.decision.decidedBy), decidedAt: plan.decision.decidedAt, note: plan.decision.note ?? null,
  } : null;
  return {
    id: plan._id,
    status: plan.status,
    student: {
      id: plan.student?._id ?? plan.student,
      fullName: plan.studentSnapshot?.fullName ?? null,
      studentId: plan.studentSnapshot?.studentId ?? null,
      email: plan.studentSnapshot?.email ?? null,
    },
    advisor: person(plan.createdBy),
    submittedAt: plan.submittedAt ?? null,
    updatedAt: plan.updatedAt ?? null,
    terms,
    totalHours: terms.reduce((n, t) => n + t.totalHours, 0),
    exitExamCourse: plan.exitExamCourse ? course(plan.exitExamCourse, null) : null,
    decision: decided,
    ...(withHistory ? { history: (plan.history || []).map((h) => ({ from: h.from ?? null, to: h.to, by: person(h.by), at: h.at, note: h.note ?? null })) } : {}),
  };
}

/** Course codes and names for every course mentioned in these plans (one query). */
async function courseNames(plans, session = null) {
  const ids = new Set();
  plans.forEach((p) => {
    (p.terms || []).forEach((t) => (t.courses || []).forEach((c) => ids.add(String(c.course))));
    if (p.exitExamCourse) ids.add(String(p.exitExamCourse));
  });
  if (!ids.size) return new Map();
  const rows = await Course.find({ _id: { $in: [...ids] } }).select('code name').session(session).lean();
  return new Map(rows.map((c) => [String(c._id), { code: c.code, name: c.name }]));
}

// ---------- Req 110-112: Coordinator list ----------

/** GET /api/graduation-plans as a Coordinator (Req 110, 111, 112). Newest submission first. */
export async function listPlansForReview(query = {}) {
  const input = parsePlanReviewQuery(query);
  const filter = buildPlanReviewFilter(input);
  const [docs, total] = await Promise.all([
    GraduationPlan.find(filter).sort({ submittedAt: -1, _id: -1 }).skip(input.skip).limit(input.pageSize).lean(),
    GraduationPlan.countDocuments(filter),
  ]);
  const names = await courseNames(docs);
  return {
    plans: docs.map((d) => planView(d, names)),
    total,
    page: input.page,
    pageSize: input.pageSize,
    totalPages: Math.ceil(total / input.pageSize),
  };
}

/** GET /advisor-options (Req 111 Advisor filter): every Advisor with a submitted or accepted plan. */
export async function planAdvisorOptions() {
  const rows = await GraduationPlan.aggregate([
    { $match: { status: { $in: REVIEW_STATUSES }, 'createdBy.user': { $ne: null } } },
    { $sort: { submittedAt: -1 } },
    {
      $group: {
        _id: '$createdBy.user', fullName: { $first: '$createdBy.fullName' }, email: { $first: '$createdBy.email' }, planCount: { $sum: 1 },
      },
    },
    { $sort: { fullName: 1, email: 1 } },
  ]);
  return rows.map((r) => ({ id: r._id, fullName: r.fullName, email: r.email, planCount: r.planCount }));
}

/** GET /api/graduation-plans/:id as a Coordinator: one non-draft plan with its history (404 for a draft). */
export async function getPlanForReview(planId) {
  assertId(String(planId ?? ''), 'graduation plan ID');
  const plan = await GraduationPlan.findOne({ _id: planId, status: { $in: REVIEW_STATUSES } }).lean();
  if (!plan) throw httpError(404, 'Graduation plan not found.');
  return planView(plan, await courseNames([plan]), { withHistory: true });
}

// ---------- Req 113: accept or reject ----------

function parseDecision(body = {}) {
  const { decision } = body || {};
  if (!DECIDABLE.includes(decision)) throw httpError(400, 'Decision must be "approved" (accept) or "rejected".');
  const note = typeof body.note === 'string' ? body.note.trim() : '';
  if (!note) throw httpError(400, 'A response note is required.');
  if (note.length > NOTE_MAX) throw httpError(400, `The response note must be ${NOTE_MAX} characters or fewer.`);
  return { decision, note };
}

/** Notify the creating Advisor and the student; rejected drafts remain private to their Advisor. */
async function notifyDecision(plan, accepted, coordinator, note, session) {
  const student = `${plan.studentSnapshot?.fullName} (${plan.studentSnapshot?.studentId})`;
  const advisorMessage = accepted
    ? `${coordinator.fullName} accepted the graduation plan for ${student}. Note: ${note}`
    : `${coordinator.fullName} rejected the graduation plan for ${student}. It is a private draft again: correct it and submit it again. Note: ${note}`;
  const occurrence = plan.history.length; // Persisted append-only history distinguishes resubmitted decisions.
  if (plan.createdBy?.user) {
    await createNotification({
      recipient: plan.createdBy.user,
      type: E.NOTIFICATION_TYPES.GRADUATION_PLAN_DECIDED,
      title: `Graduation plan ${accepted ? 'accepted' : 'rejected'}: ${plan.studentSnapshot?.fullName}`,
      message: advisorMessage.slice(0, 2000),
      entity: { kind: 'GraduationPlan', id: plan._id },
      link: `/advisor/graduation-plans/${plan._id}`,
      dedupeKey: `graduation_plan_decided:GraduationPlan:${plan._id}:${occurrence}:${plan.createdBy.user}`,
    }, { session });
  }
  await notify(E.NOTIFICATION_TYPES.GRADUATION_PLAN_DECIDED, {
    studentId: plan.student, entity: { kind: 'GraduationPlan', id: plan._id }, occurrence,
    decision: plan.decision.status,
    title: `Your graduation plan was ${accepted ? 'accepted' : 'rejected'}`,
    message: accepted
      ? `The Coordinator accepted your graduation plan. You can now view it in the system. Note: ${note}`
      : `The Coordinator rejected your graduation plan and returned it to your Advisor for revision. Note: ${note}`,
  }, { session });
}

/**
 * PATCH /api/graduation-plans/:id/decision (Req 113). Coordinator. Body: { decision: 'approved' | 'rejected', note }.
 * Once-only: the plan changes only while it is still 'submitted', so a second Coordinator gets 409. The plan,
 * the student's flag and the notifications commit together.
 */
export async function decidePlan(coordinator, planId, body) {
  if (coordinator.role !== E.ROLES.COORDINATOR) throw httpError(403, 'Only a Coordinator can decide a graduation plan.');
  assertId(String(planId ?? ''), 'graduation plan ID');
  const { decision, note } = parseDecision(body);
  const accepted = decision === E.DECISION_STATUS.APPROVED;
  const by = personSnapshot(coordinator);

  const session = await mongoose.startSession();
  let saved;
  try {
    await session.withTransaction(async () => {
      const at = new Date();
      const to = accepted ? STATUS.ACCEPTED : STATUS.DRAFT; // Req 113: a rejected plan goes back to its Advisor
      saved = await GraduationPlan.findOneAndUpdate(
        { _id: planId, status: STATUS.SUBMITTED },
        {
          $set: {
            status: to,
            'decision.status': decision,
            'decision.decidedBy': by,
            'decision.decidedAt': at,
            'decision.note': note,
          },
          $push: { history: { from: STATUS.SUBMITTED, to: accepted ? STATUS.ACCEPTED : STATUS.REJECTED, by, at, note } },
        },
        { session, returnDocument: 'after', runValidators: true },
      );
      if (!saved) {
        const current = await GraduationPlan.findById(planId).select('status decision.status').session(session).lean();
        // A plan rejected a moment ago (e.g. by another Coordinator) is a draft again: say so instead of "not found".
        // A draft that was never decided stays private to its Advisor (404).
        if (current?.status === STATUS.DRAFT && current.decision?.status === E.DECISION_STATUS.REJECTED) {
          throw httpError(409, 'This plan was already rejected and returned to its Advisor. Reload to see the decision.');
        }
        if (!current || current.status === STATUS.DRAFT) throw httpError(404, 'Graduation plan not found.');
        throw httpError(409, `This plan was already ${current.status}. Reload it to see the decision.`);
      }
      // Req 113: acceptance confirms the student can finish within one year.
      if (accepted) await Student.updateOne({ _id: saved.student }, { $set: { graduatingWithinOneYear: true } }, { session });
      await notifyDecision(saved, accepted, coordinator, note, session);
    });
  } finally {
    await session.endSession();
  }

  const view = planView(saved.toObject(), await courseNames([saved]), { withHistory: accepted });
  return {
    plan: view,
    message: accepted
      ? `Plan accepted. ${saved.studentSnapshot?.fullName} can now see it.`
      : `Plan rejected. It went back to ${saved.createdBy?.fullName || 'its Advisor'} as a private draft.`,
  };
}

// ---------- Req 114: the student's accepted plan ----------

/** GET /api/graduation-plans/accepted (Req 114). Advising student only; null when no plan is accepted yet. */
export async function getMyAcceptedPlan(student) {
  if (student.studentType !== E.STUDENT_TYPES.ADVISING) throw httpError(403, 'Graduation plans are available to advising students only.');
  const plan = await GraduationPlan.findOne({ student: student._id, status: STATUS.ACCEPTED })
    .sort({ 'decision.decidedAt': -1, _id: -1 }).lean();
  if (!plan) return { plan: null };
  return { plan: planView(plan, await courseNames([plan])) };
}
