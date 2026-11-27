/**
 * Mandatory-course removal requests.
 *   Req 64: an Advisor asks the Coordinator to remove a course from an advising student's mandatory list.
 *   Req 65-68: the Coordinator lists, searches, filters and opens the requests.
 *   Req 69: the Coordinator approves or rejects a pending request with a response note.
 * Background and decisions: docs/notes/MANDATORY_REMOVAL_R65-R69.md.
 *
 * The mandatory list is DERIVED (failed + unattended courses minus approved removals for the term), so a
 * request never edits the transcript; approval (R69) is what takes the course off the list.
 */
import mongoose from 'mongoose';
import { notify } from './notificationService.js';
import * as E from '../constants/index.js';
import {
  AcademicTerm, Course, MandatoryCourseRemovalRequest, Notification, Schedule, ScheduleActivity, SlotChangeRequest, Staff,
} from '../models/index.js';
import { normalizeCourseCode } from '../models/_shared.js';
import httpError from '../utils/httpError.js';
import personSnapshot from '../utils/personSnapshot.js';
import { assertBeforeDeadline, assertTermNotEnded } from './termService.js';
import { WorkflowService } from './workflowService.js';
import { loadAdvisingContext } from './advisingProfileService.js';
import { liveItems, removalReasonProblems } from './advisingRules.js';
import { escapeRegex } from './studentDirectory.js';
import { cairoDayStart } from './financialRecordService.js';
import { addSeatDeltas, adjustSeats } from './seatService.js';

const DETAILS_MAX = 2000;
const NOTE_MAX = 2000; // decisionSchema.note maxlength
export const REMOVAL_LIST_LIMITS = Object.freeze({ SEARCH: 100, PAGE_SIZE: 25, MAX_PAGE_SIZE: 100 });
const DECIDABLE = [E.DECISION_STATUS.APPROVED, E.DECISION_STATUS.REJECTED];

export const REMOVAL_REASON_LABELS = Object.freeze({
  [E.MANDATORY_REMOVAL_REASONS.FIRST_MAKEUP_ELIGIBLE]: 'Wrongly mandatory: eligible for the first makeup',
  [E.MANDATORY_REMOVAL_REASONS.SECOND_MAKEUP_ELIGIBLE]: 'Wrongly mandatory: eligible for the second makeup',
  [E.MANDATORY_REMOVAL_REASONS.DEFERRAL_OVER_157_HOURS]: 'Deferral: more than 157 completed hours',
  [E.MANDATORY_REMOVAL_REASONS.DEFERRAL_RESTRICTED_PAIR]: 'Deferral: restricted CS / Math / Physics pair in the same term',
  [E.MANDATORY_REMOVAL_REASONS.OTHER]: 'Other',
});

const snapshotView = (p) => (p ? { id: p.user ?? null, fullName: p.fullName, email: p.email, role: p.role } : null);

/**
 * One request as the API returns it: R64 response, R65 list rows and R68 details (same shape).
 * `termName` comes from the caller (requests store the term id only).
 */
export function serializeRemovalRequest(request, { termName = null } = {}) {
  return {
    id: request._id,
    term: request.term,
    termName,
    student: {
      id: request.student,
      studentId: request.studentSnapshot?.studentId,
      fullName: request.studentSnapshot?.fullName,
      email: request.studentSnapshot?.email,
    },
    course: {
      id: request.course, code: request.courseCode, name: request.courseName, creditHours: request.creditHours,
    },
    pairedCourse: request.pairedCourse ? { id: request.pairedCourse, code: request.pairedCourseCode } : null,
    mandatoryBecause: request.mandatoryBecause || null,
    reason: request.reason,
    reasonLabel: REMOVAL_REASON_LABELS[request.reason] || request.reason,
    details: request.details,
    requestedBy: request.requestedBy
      ? { id: request.requestedBy.user, fullName: request.requestedBy.fullName, email: request.requestedBy.email }
      : null,
    status: request.decision?.status,
    decision: request.decision?.status === E.DECISION_STATUS.PENDING ? null : {
      status: request.decision?.status,
      decidedBy: request.decision?.decidedBy
        ? { fullName: request.decision.decidedBy.fullName, email: request.decision.decidedBy.email }
        : null,
      decidedAt: request.decision?.decidedAt,
      note: request.decision?.note,
    },
    submittedAt: request.createdAt,
    updatedAt: request.updatedAt,
  };
}

function assertActiveAdvisor(user) {
  if (user.role !== E.ROLES.ADVISOR || !user.advising?.isMember) {
    throw httpError(403, 'Only Advisors in the advising system can request the removal of a mandatory course.');
  }
}

function parseBody(body = {}) {
  const { studentId, courseId, reason, pairedCourseId, termId } = body;
  if (!mongoose.isValidObjectId(studentId)) throw httpError(400, 'Invalid student ID.');
  if (!mongoose.isValidObjectId(courseId)) throw httpError(400, 'Invalid course ID.');
  if (!E.values(E.MANDATORY_REMOVAL_REASONS).includes(reason)) {
    throw httpError(400, `Reason must be one of: ${E.values(E.MANDATORY_REMOVAL_REASONS).join(', ')}.`);
  }
  const details = typeof body.details === 'string' ? body.details.trim() : '';
  if (!details) throw httpError(400, 'Explain the reason for the removal.');
  if (details.length > DETAILS_MAX) throw httpError(400, `The explanation must be ${DETAILS_MAX} characters or fewer.`);
  const needsPair = reason === E.MANDATORY_REMOVAL_REASONS.DEFERRAL_RESTRICTED_PAIR;
  if (needsPair && !mongoose.isValidObjectId(pairedCourseId)) {
    throw httpError(400, 'Select the course it would be paired with in the same term.');
  }
  return {
    studentId: String(studentId),
    courseId: String(courseId),
    reason,
    details,
    pairedCourseId: needsPair ? String(pairedCourseId) : null,
    termId,
  };
}

/** Coordinators get an in-app notification for every new request (Req 65 inbox). */
async function notifyCoordinators(request, advisor, session) {
  const coordinators = await Staff.find({ role: E.ROLES.COORDINATOR, accountStatus: E.ACCOUNT_STATUS.ACTIVE })
    .select('_id').session(session).lean();
  if (!coordinators.length) return;
  await Notification.insertMany(coordinators.map((c) => ({
    recipient: c._id,
    type: E.NOTIFICATION_TYPES.MANDATORY_REMOVAL_REQUESTED,
    title: 'Mandatory-course removal requested',
    message: `${advisor.fullName} asked to remove ${request.courseCode} from the mandatory courses of `
      + `${request.studentSnapshot.fullName} (${request.studentSnapshot.studentId}).`,
    entity: { kind: 'MandatoryCourseRemovalRequest', id: request._id },
    link: `/coordinator/mandatory-removal-requests/${request._id}`,
  })), { session });
}

/** POST /api/mandatory-course-removal-requests (Req 64). Advisor only. */
export async function createRemovalRequest(user, body) {
  assertActiveAdvisor(user);
  const input = parseBody(body);
  const ctx = await loadAdvisingContext(input.studentId, input.termId, { user });
  const { student, term } = ctx;

  if (student.enrollmentStatus === E.ENROLLMENT_STATUS.INACTIVE) {
    throw httpError(409, `${student.fullName} is not actively enrolled.`);
  }
  assertTermNotEnded(term);
  assertBeforeDeadline(term, E.TERM_DEADLINES.ADVISING);
  if (ctx.schedule?.state === E.SCHEDULE_STATES.PROCESSED) {
    throw httpError(409, `${student.fullName}'s ${term.name} schedule is processed. Reopen it before requesting a removal (Req 82).`);
  }

  const [course, pairedCourse] = await Promise.all([
    Course.findById(input.courseId).select('code name creditHours discipline').lean(),
    input.pairedCourseId ? Course.findById(input.pairedCourseId).select('code name discipline').lean() : null,
  ]);
  if (!course) throw httpError(404, 'Course not found.');
  if (input.pairedCourseId && !pairedCourse) throw httpError(404, 'Paired course not found.');

  const candidate = ctx.mandatory.find((c) => c.courseId === input.courseId);
  if (!candidate) {
    if (ctx.approvedRemovalCourseIds.includes(input.courseId)) {
      throw httpError(409, `${course.code} was already removed from ${student.fullName}'s mandatory courses for ${term.name}.`);
    }
    throw httpError(409, `${course.code} is not a mandatory course for ${student.fullName} (only failed or unattended courses are).`);
  }
  if (ctx.pendingRemovals.some((r) => String(r.course) === input.courseId)) {
    throw httpError(409, `A removal request for ${course.code} is already waiting for the Coordinator.`);
  }

  // Req 64 valid cases, checked against the student's record.
  const pairedId = pairedCourse ? String(pairedCourse._id) : null;
  const pairedInSameTerm = Boolean(pairedId) && (
    liveItems(ctx.schedule).some((i) => String(i.course) === pairedId)
    || (ctx.mandatory.some((c) => c.courseId === pairedId) && ctx.offeredCourseIds.has(pairedId)));
  const problems = removalReasonProblems({
    reason: input.reason,
    candidate,
    attempts: ctx.attempts,
    student,
    deferralThreshold: ctx.policy.deferralThreshold,
    course,
    pairedCourse,
    pairedInSameTerm,
    restrictedPairs: ctx.program?.restrictedCoursePairs || [],
  });
  if (problems.length) throw httpError(400, problems.join(' '), problems);

  const advisor = personSnapshot(user);
  const session = await mongoose.startSession();
  let request;
  try {
    await session.withTransaction(async () => {
      // Req 64, 81: processing refuses while a removal is pending, but it checks that inside its own
      // transaction. Writing the schedule here makes the two transactions conflict, so a request can
      // never be stored next to a schedule processed at the same moment (the retry sees "processed").
      if (ctx.schedule) {
        const locked = await Schedule.updateOne(
          { _id: ctx.schedule._id, state: { $ne: E.SCHEDULE_STATES.PROCESSED } },
          { $inc: { __v: 1 } },
          { session, timestamps: false },
        );
        if (locked.matchedCount !== 1) {
          throw httpError(409, `${student.fullName}'s ${term.name} schedule is processed. Reopen it before requesting a removal (Req 82).`);
        }
      }
      [request] = await MandatoryCourseRemovalRequest.create([{
        term: term._id,
        student: student._id,
        studentSnapshot: personSnapshot({ ...student, role: E.ROLES.STUDENT }),
        course: course._id,
        courseCode: course.code,
        courseName: course.name,
        creditHours: course.creditHours,
        mandatoryBecause: { result: candidate.result, ...candidate.latestAttempt },
        ...(pairedCourse ? { pairedCourse: pairedCourse._id, pairedCourseCode: pairedCourse.code } : {}),
        reason: input.reason,
        details: input.details,
        requestedBy: advisor,
        decision: { status: E.DECISION_STATUS.PENDING },
        history: [{ to: E.DECISION_STATUS.PENDING, by: advisor, note: 'Request submitted' }],
      }], { session });
      await notifyCoordinators(request, user, session);
      // Req 6: the student now waits on the Coordinator (Pending Approval) in the current term.
      await WorkflowService.recomputeForTerm([student._id], term._id, session);
    });
  } catch (error) {
    if (error?.code === 11000) {
      throw httpError(409, `A removal request for ${course.code} is already waiting for the Coordinator.`);
    }
    throw error;
  } finally {
    await session.endSession();
  }
  return serializeRemovalRequest(request, { termName: term.name });
}

/* ------------------------------------------------------------------ */
/* Req 65-68: Coordinator list, search, filter and details             */
/* ------------------------------------------------------------------ */

const OBJECT_ID = /^[a-f\d]{24}$/i;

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
  if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > max) {
    throw httpError(400, `${key} must be a whole number from 1 to ${max}.`);
  }
  return Number(value);
}

const nextDay = (ymd) => new Date(Date.parse(`${ymd}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * GET query for Req 65-67. Every filter is optional and they combine (AND):
 *   search     Req 66: student ID or GUC email, course code, Advisor name or GUC email (partial, case-insensitive)
 *   advisor    Req 67: requesting Advisor's user id (see GET /advisor-options)
 *   course     the course asked to be removed (see GET /course-options)
 *   status     Req 67: pending | approved | rejected | withdrawn
 *   from, to   Req 67: submission date range, YYYY-MM-DD in Cairo time; `to` includes the whole day
 *   termId     the term the removal is for
 *   page, pageSize
 */
export function parseRemovalQuery(query = {}) {
  const read = (key) => queryText(query, key);
  const search = read('search');
  if (search && search.length > REMOVAL_LIST_LIMITS.SEARCH) {
    throw httpError(400, `Search must be ${REMOVAL_LIST_LIMITS.SEARCH} characters or fewer.`);
  }
  const status = read('status');
  if (status && !E.values(E.DECISION_STATUS).includes(status)) {
    throw httpError(400, `Status must be one of: ${E.values(E.DECISION_STATUS).join(', ')}.`);
  }
  const advisor = read('advisor');
  if (advisor) assertId(advisor, 'Advisor ID');
  const course = read('course');
  if (course) assertId(course, 'course ID');
  const termId = read('termId');
  if (termId) assertId(termId, 'term ID');
  const from = calendarDate(read('from'), 'from');
  const to = calendarDate(read('to'), 'to');
  if (from && to && from > to) throw httpError(400, 'The "from" date must not be after the "to" date.');
  const page = positiveInt(read('page'), 1, 100000, 'page');
  const pageSize = positiveInt(read('pageSize'), REMOVAL_LIST_LIMITS.PAGE_SIZE, REMOVAL_LIST_LIMITS.MAX_PAGE_SIZE, 'pageSize');
  return { search, status, advisor, course, termId, from, to, page, pageSize, skip: (page - 1) * pageSize };
}

/**
 * Req 66: one search box: student ID or GUC email, course code, Advisor name or GUC email. Course codes are stored as "CSEN 701", so "csen701" / "CSEN  701" are normalised
 * first and the space is optional; a name typed with several spaces still matches.
 */
export function removalSearchClauses(search) {
  const contains = (pattern) => ({ $regex: pattern, $options: 'i' });
  const plain = escapeRegex(search);
  const words = search.split(/\s+/).map(escapeRegex).join('\\s+');
  const code = escapeRegex(normalizeCourseCode(search)).replace(/ /g, '\\s*');
  return [
    { 'studentSnapshot.studentId': contains(plain) },
    { 'studentSnapshot.email': contains(plain) },
    { courseCode: contains(code) },
    { 'requestedBy.fullName': contains(words) },
    { 'requestedBy.email': contains(plain) },
  ];
}

export function buildRemovalFilter(input) {
  const filter = {};
  if (input.status) filter['decision.status'] = input.status;
  if (input.advisor) filter['requestedBy.user'] = new mongoose.Types.ObjectId(input.advisor);
  if (input.course) filter.course = new mongoose.Types.ObjectId(input.course);
  if (input.termId) filter.term = new mongoose.Types.ObjectId(input.termId);
  if (input.from || input.to) {
    filter.createdAt = {
      ...(input.from ? { $gte: cairoDayStart(input.from) } : {}),
      ...(input.to ? { $lt: cairoDayStart(nextDay(input.to)) } : {}),
    };
  }
  if (input.search) filter.$or = removalSearchClauses(input.search);
  return filter;
}

async function termNames(requests, session = null) {
  const ids = [...new Set(requests.map((r) => String(r.term)))];
  if (!ids.length) return new Map();
  const terms = await AcademicTerm.find({ _id: { $in: ids } }).select('name').session(session).lean();
  return new Map(terms.map((t) => [String(t._id), t.name]));
}

/** GET /api/mandatory-course-removal-requests (Req 65, 66, 67). Coordinator. Newest first. */
export async function listRemovalRequests(query = {}) {
  const input = parseRemovalQuery(query);
  const filter = buildRemovalFilter(input);
  const [docs, total] = await Promise.all([
    MandatoryCourseRemovalRequest.find(filter).sort({ createdAt: -1, _id: -1 })
      .skip(input.skip).limit(input.pageSize).lean(),
    MandatoryCourseRemovalRequest.countDocuments(filter),
  ]);
  const names = await termNames(docs);
  return {
    requests: docs.map((d) => serializeRemovalRequest(d, { termName: names.get(String(d.term)) ?? null })),
    total,
    page: input.page,
    pageSize: input.pageSize,
    totalPages: Math.ceil(total / input.pageSize),
  };
}

/**
 * GET /advisor-options (Req 67 Advisor filter): every Advisor who has submitted a request, from the
 * snapshots, so an Advisor removed from the advising system (Req 12) can still be filtered on.
 */
export async function removalAdvisorOptions() {
  const rows = await MandatoryCourseRemovalRequest.aggregate([
    { $match: { 'requestedBy.user': { $ne: null } } },
    { $sort: { createdAt: -1 } },
    {
      $group: {
        _id: '$requestedBy.user',
        fullName: { $first: '$requestedBy.fullName' },
        email: { $first: '$requestedBy.email' },
        requestCount: { $sum: 1 },
      },
    },
    { $sort: { fullName: 1, email: 1 } },
  ]);
  return rows.map((r) => ({ id: r._id, fullName: r.fullName, email: r.email, requestCount: r.requestCount }));
}

/** GET /course-options (Course filter): every course that has a removal request, with its code and name. */
export async function removalCourseOptions() {
  const rows = await MandatoryCourseRemovalRequest.aggregate([
    { $sort: { createdAt: -1 } },
    { $group: { _id: '$course', code: { $first: '$courseCode' }, name: { $first: '$courseName' }, requestCount: { $sum: 1 } } },
    { $sort: { code: 1 } },
  ]);
  return rows.map((r) => ({ id: r._id, code: r.code, name: r.name || '', requestCount: r.requestCount }));
}

const isRemovableItem = (item, courseId) => String(item.course) === String(courseId)
  && item.source === E.SCHEDULE_ITEM_SOURCES.MANDATORY
  && item.state !== E.SCHEDULE_ITEM_STATES.REVOKED;

const assignedSections = (item) => E.values(E.COMPONENT_TYPES).map((t) => item.sections?.[t]).filter(Boolean);

/** Unprocessed advising schedules of the request's student and term (Req 69 "any unprocessed draft"). */
function unprocessedSchedules(request, session = null) {
  return Schedule.find({
    student: request.student,
    term: request.term,
    kind: E.SCHEDULE_KINDS.ADVISING,
    state: { $ne: E.SCHEDULE_STATES.PROCESSED },
  }).session(session);
}

/** GET /api/mandatory-course-removal-requests/:id (Req 68). Coordinator. */
export async function getRemovalRequest(requestId) {
  assertId(requestId, 'request ID');
  const request = await MandatoryCourseRemovalRequest.findById(requestId).lean();
  if (!request) throw httpError(404, 'Mandatory-course removal request not found.');
  const names = await termNames([request]);

  // Req 68/69: show what approving would do to the student's schedule right now.
  let approvalEffect = null;
  if (request.decision?.status === E.DECISION_STATUS.PENDING) {
    const schedules = await unprocessedSchedules(request).select('state revision items').lean();
    const affected = schedules
      .map((s) => ({ s, items: s.items.filter((i) => isRemovableItem(i, request.course)) }))
      .filter(({ items }) => items.length);
    // Req 69: pending slot changes on the removed item that approval would close as rejected.
    const pendingSlotChanges = affected.length
      ? await SlotChangeRequest.find({
        status: E.SLOT_CHANGE_STATUS.PENDING,
        $or: affected.map(({ s, items }) => ({ schedule: s._id, scheduleItem: { $in: items.map((i) => i._id) } })),
      }).select('schedule').lean()
      : [];
    approvalEffect = {
      removesFromSchedules: affected.map(({ s, items }) => ({
        scheduleId: s._id,
        state: s.state,
        revision: s.revision,
        creditHours: items.reduce((sum, i) => sum + (i.creditHours || 0), 0),
        assignedSlots: items.reduce((sum, i) => sum + assignedSections(i).length, 0),
        pendingSlotChanges: pendingSlotChanges.filter((r) => String(r.schedule) === String(s._id)).length,
      })),
    };
  }
  return {
    ...serializeRemovalRequest(request, { termName: names.get(String(request.term)) ?? null }),
    history: (request.history || []).map((h) => ({
      from: h.from ?? null, to: h.to, at: h.at, note: h.note ?? null, by: snapshotView(h.by),
    })),
    approvalEffect,
  };
}

/* ------------------------------------------------------------------ */
/* Req 69: approve or reject with a response note                      */
/* ------------------------------------------------------------------ */

function parseDecision(body = {}) {
  const { decision } = body || {};
  if (!DECIDABLE.includes(decision)) throw httpError(400, 'Decision must be "approved" or "rejected".');
  const note = typeof body.note === 'string' ? body.note.trim() : '';
  if (!note) throw httpError(400, 'A response note is required.');
  if (note.length > NOTE_MAX) throw httpError(400, `The response note must be ${NOTE_MAX} characters or fewer.`);
  return { decision, note };
}

const SLOT_CHANGE_CLOSED_NOTE = 'Closed automatically: the course was removed from the schedule after its mandatory-course removal was approved.';

/**
 * Req 69 approval: removes the course's mandatory item from every unprocessed advising schedule of that
 * student and term, gives its lecture / tutorial / lab seats back, closes pending slot-change requests on
 * the removed item and logs the change (Req 123). Processed schedules are never touched (R64 refuses a
 * request on a processed schedule and R81 refuses to process while one is pending).
 */
async function removeFromUnprocessedSchedules(request, by, at, session) {
  const schedules = await unprocessedSchedules(request, session);
  const deltas = new Map();
  const changes = [];
  let closedSlotChanges = 0;
  // One operation at a time: a transaction's session does not support concurrent operations.
  // eslint-disable-next-line no-restricted-syntax
  for (const schedule of schedules) {
    const items = schedule.items.filter((i) => isRemovableItem(i, request.course));
    if (!items.length) {
      // Bumps the version so a draft edit loaded before this decision (e.g. R63 re-adding the course)
      // fails with "someone else changed this schedule" instead of saving a removed course.
      // eslint-disable-next-line no-await-in-loop
      await Schedule.updateOne({ _id: schedule._id }, { $inc: { __v: 1 } }, { session, timestamps: false });
      // eslint-disable-next-line no-continue
      continue;
    }
    const itemIds = items.map((i) => i._id);
    const released = items.flatMap(assignedSections);
    addSeatDeltas(deltas, released, []);
    itemIds.forEach((id) => schedule.items.pull(id));
    // eslint-disable-next-line no-await-in-loop
    await schedule.save({ session });

    // Req 69 (TA): a pending slot change on the removed course is closed as rejected, and the student is told.
    const pendingFilter = { schedule: schedule._id, scheduleItem: { $in: itemIds }, status: E.SLOT_CHANGE_STATUS.PENDING };
    // eslint-disable-next-line no-await-in-loop
    const pending = await SlotChangeRequest.find(pendingFilter).select('_id student courseCode').session(session).lean();
    const pendingIds = pending.map((slotChange) => slotChange._id);
    // eslint-disable-next-line no-await-in-loop
    const closed = await SlotChangeRequest.updateMany(
      { ...pendingFilter, _id: { $in: pendingIds } },
      {
        $set: {
          status: E.SLOT_CHANGE_STATUS.REJECTED, reviewedBy: by, reviewedAt: at, responseNote: SLOT_CHANGE_CLOSED_NOTE,
        },
        $push: {
          history: {
            from: E.SLOT_CHANGE_STATUS.PENDING, to: E.SLOT_CHANGE_STATUS.REJECTED, by, at, note: SLOT_CHANGE_CLOSED_NOTE,
          },
        },
      },
      { session },
    );
    closedSlotChanges += closed.modifiedCount;
    for (const slotChange of pending) {
      // eslint-disable-next-line no-await-in-loop
      await notify(E.NOTIFICATION_TYPES.SLOT_CHANGE_DECIDED, {
        studentId: slotChange.student, entity: { kind: 'SlotChangeRequest', id: slotChange._id },
        title: `Slot change rejected: ${slotChange.courseCode}`,
        message: `Your slot-change request for ${slotChange.courseCode} was rejected automatically. ${slotChange.courseCode} was removed from your schedule after its mandatory-course removal was approved.`,
      }, { session });
    }

    // eslint-disable-next-line no-await-in-loop
    await ScheduleActivity.create([{
      student: request.student,
      studentId: schedule.studentId,
      studentName: request.studentSnapshot?.fullName,
      schedule: schedule._id,
      term: request.term,
      scheduleRevision: schedule.revision,
      action: E.SCHEDULE_ACTIVITY_ACTIONS.MANDATORY_COURSE_REMOVED,
      actor: by,
      reason: request.decision?.note,
      details: {
        removalRequest: request._id, course: request.course, courseCode: request.courseCode, releasedSections: released,
      },
      at,
    }], { session });

    changes.push({
      scheduleId: schedule._id,
      state: schedule.state,
      revision: schedule.revision,
      removedCreditHours: items.reduce((sum, i) => sum + (i.creditHours || 0), 0),
      releasedSlots: released.length,
    });
  }
  await adjustSeats(deltas, session);
  return { changes, closedSlotChanges };
}

async function notifyRequestingAdvisor(request, coordinator, session) {
  const advisorId = request.requestedBy?.user;
  if (!advisorId) return;
  const approved = request.decision.status === E.DECISION_STATUS.APPROVED;
  const student = `${request.studentSnapshot?.fullName} (${request.studentSnapshot?.studentId})`;
  const head = approved
    ? `${coordinator.fullName} approved removing ${request.courseCode} from the mandatory courses of ${student}.`
    : `${coordinator.fullName} rejected removing ${request.courseCode} from the mandatory courses of ${student}; it stays mandatory.`;
  const message = `${head} Note: ${request.decision.note}`;
  await Notification.create([{
    recipient: advisorId,
    type: E.NOTIFICATION_TYPES.MANDATORY_REMOVAL_DECIDED,
    title: `Mandatory-course removal ${approved ? 'approved' : 'rejected'}`,
    message: message.length > 2000 ? `${message.slice(0, 1997)}...` : message,
    entity: { kind: 'MandatoryCourseRemovalRequest', id: request._id },
    link: `/students/${request.student}/profile`,
  }], { session });
}

/**
 * PATCH /api/mandatory-course-removal-requests/:id/decision (Req 69). Coordinator.
 * Body: { decision: 'approved' | 'rejected', note }.
 *
 * Once-only and atomic: the status changes only while it is still pending (a second decision gets 409),
 * and the schedule change, seats, notification and workflow refresh commit together or not at all.
 * Not blocked by the advising deadline: R80 / R81 are not either, and a pending request blocks processing,
 * so the Coordinator must always be able to answer it.
 */
export async function decideRemovalRequest(user, requestId, body) {
  if (user.role !== E.ROLES.COORDINATOR) throw httpError(403, 'Only a Coordinator can decide a removal request.');
  assertId(requestId, 'request ID');
  const { decision, note } = parseDecision(body);
  const by = personSnapshot(user);

  const session = await mongoose.startSession();
  let request;
  let effect;
  try {
    await session.withTransaction(async () => {
      const at = new Date();
      effect = { changes: [], closedSlotChanges: 0 }; // reset when the transaction is retried
      request = await MandatoryCourseRemovalRequest.findOneAndUpdate(
        { _id: requestId, 'decision.status': E.DECISION_STATUS.PENDING },
        {
          $set: {
            'decision.status': decision, 'decision.decidedBy': by, 'decision.decidedAt': at, 'decision.note': note,
          },
          $push: { history: { from: E.DECISION_STATUS.PENDING, to: decision, by, at, note } },
        },
        { session, returnDocument: 'after', runValidators: true },
      );
      if (!request) {
        const current = await MandatoryCourseRemovalRequest.findById(requestId).select('decision.status').session(session).lean();
        if (!current) throw httpError(404, 'Mandatory-course removal request not found.');
        throw httpError(409, `This request has already been ${current.decision?.status}. Reload it to see the decision.`);
      }
      // Approval takes the course off the derived mandatory list by itself (approved removals for the term
      // are subtracted); the draft still has to drop the course. Rejection leaves everything as it is.
      if (decision === E.DECISION_STATUS.APPROVED) {
        effect = await removeFromUnprocessedSchedules(request, by, at, session);
      }
      await notifyRequestingAdvisor(request, user, session);
      // Req 6: Pending Approval clears (unless another removal for the term is still pending).
      await WorkflowService.recomputeForTerm([request.student], request.term, session);
    });
  } catch (error) {
    if (error?.name === 'VersionError') {
      throw httpError(409, "Someone changed the student's schedule at the same time. Reload and try again.");
    }
    throw error;
  } finally {
    await session.endSession();
  }

  const names = await termNames([request]);
  return {
    request: serializeRemovalRequest(request, { termName: names.get(String(request.term)) ?? null }),
    scheduleChanges: effect.changes,
    closedSlotChangeRequests: effect.closedSlotChanges,
  };
}
