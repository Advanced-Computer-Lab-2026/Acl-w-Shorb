/**
 * Req 64: an Advisor asks the Coordinator to remove a course from an advising student's mandatory list.
 * Reqs 65-69 (Coordinator list / search / filter / details / decision) build on this file: see
 * docs/notes/MANDATORY_REMOVAL_R65-R69.md.
 *
 * The mandatory list is DERIVED (failed + unattended courses minus approved removals for the term), so a
 * request never edits the transcript; approval (R69) is what takes the course off the list.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  Course, MandatoryCourseRemovalRequest, Notification, Schedule, Staff,
} from '../models/index.js';
import httpError from '../utils/httpError.js';
import personSnapshot from '../utils/personSnapshot.js';
import { assertBeforeDeadline, assertTermNotEnded } from './termService.js';
import { WorkflowService } from './workflowService.js';
import { loadAdvisingContext } from './advisingProfileService.js';
import { liveItems, removalReasonProblems } from './advisingRules.js';

const DETAILS_MAX = 2000;

export const REMOVAL_REASON_LABELS = Object.freeze({
  [E.MANDATORY_REMOVAL_REASONS.FIRST_MAKEUP_ELIGIBLE]: 'Wrongly mandatory: eligible for the first makeup',
  [E.MANDATORY_REMOVAL_REASONS.SECOND_MAKEUP_ELIGIBLE]: 'Wrongly mandatory: eligible for the second makeup',
  [E.MANDATORY_REMOVAL_REASONS.DEFERRAL_OVER_157_HOURS]: 'Deferral: more than 157 completed hours',
  [E.MANDATORY_REMOVAL_REASONS.DEFERRAL_RESTRICTED_PAIR]: 'Deferral: restricted CS / Math / Physics pair in the same term',
  [E.MANDATORY_REMOVAL_REASONS.OTHER]: 'Other',
});

/** One request as the API returns it (R64 response; reuse for R65 list rows and R68 details). */
export function serializeRemovalRequest(request) {
  return {
    id: request._id,
    term: request.term,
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
  return serializeRemovalRequest(request);
}
