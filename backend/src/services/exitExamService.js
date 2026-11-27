// Req 108 — an advisor requests an exit exam for an advising student with exactly one remaining failed
// course that cannot be repeated before graduation. Req 109 — the Coordinator approves or rejects it.
// Req 115 — the student sees their own requests and the Coordinator's response.
//
// Rules (change them here):
//   - Advisors only, advising students only.
//   - "Remaining failed course" = failed or unattended and never passed, not approved for removal
//     (the same definition the graduation plan uses). The student must have exactly one.
//   - The advisor names the reason (not offered / no valid placement / other) and explains it. A
//     "not offered" claim is checked against the same three-term horizon shown by graduation planning.
//   - One live (pending or approved) request per student and course; a rejected or withdrawn one can be redone.
import * as E from '../constants/index.js';
import mongoose from 'mongoose';
import { createNotification, notify } from './notificationService.js';
import { ExitExamRequest, Student } from '../models/index.js';
import httpError from '../utils/httpError.js';
import {
  assertAdvisingMember, loadAdvisingStudent, loadContext, personOf,
} from './graduationPlanService.js';

const MIN_EXPLANATION = 10;
const MAX_EXPLANATION = 2000;

export function assertExitExamReasonSupported(justification, course, terms) {
  if (justification !== E.EXIT_EXAM_JUSTIFICATIONS.NOT_OFFERED) return;
  const offeredSeasons = new Set(course.offeringSeasons || []);
  const availableTerms = terms.filter((term) => offeredSeasons.has(term.season));
  if (availableTerms.length) {
    const labels = availableTerms.map((term) => `${term.season} ${term.academicYear}`).join(', ');
    throw httpError(409, `${course.code} is offered in the graduation-planning horizon (${labels}); use a different reason if no valid placement remains.`);
  }
}

/**
 * POST body: { studentId, justification: 'not_offered' | 'no_valid_placement' | 'other', explanation }
 * The course is not chosen by the advisor: it is the student's only remaining failed course.
 */
export async function createExitExamRequest(advisor, body = {}) {
  if (!body.studentId) throw httpError(400, 'studentId is required.');
  if (!E.values(E.EXIT_EXAM_JUSTIFICATIONS).includes(body.justification)) {
    throw httpError(400, `justification must be one of: ${E.values(E.EXIT_EXAM_JUSTIFICATIONS).join(', ')}.`);
  }
  const explanation = String(body.explanation ?? '').trim();
  if (explanation.length < MIN_EXPLANATION) {
    throw httpError(400, 'Explain why the course cannot be placed in the next Winter, Spring or Summer term.');
  }
  if (explanation.length > MAX_EXPLANATION) throw httpError(400, `The explanation is limited to ${MAX_EXPLANATION} characters.`);

  const student = await loadAdvisingStudent(advisor, body.studentId, 'Exit exams are requested by advisors for advising students.');
  assertAdvisingMember(advisor, 'request exit exams');
  const ctx = await loadContext(student);

  const failed = [...ctx.failedIds];
  if (failed.length === 0) throw httpError(409, 'This student has no remaining failed course, so an exit exam is not needed.');
  if (failed.length > 1) {
    const codes = failed.map((id) => ctx.remaining.get(id)?.code).filter(Boolean).join(', ');
    throw httpError(409, `This student has ${failed.length} remaining failed courses (${codes}). An exit exam is only for exactly one.`);
  }
  const course = ctx.remaining.get(failed[0]);
  if (!course) throw httpError(409, "The student's remaining failed course could not be found in the catalogue.");
  assertExitExamReasonSupported(body.justification, course, ctx.allowedTerms);

  const by = personOf(advisor);
  try {
    return await mongoose.connection.transaction(async (session) => {
      const [request] = await ExitExamRequest.create([{
        student: student._id,
        studentSnapshot: {
          user: student._id, fullName: student.fullName, email: student.email, role: E.ROLES.STUDENT, studentId: student.studentId,
        },
        course: course.id,
        courseCode: course.code,
        justification: body.justification,
        explanation,
        requestedBy: by,
        history: [{ to: E.DECISION_STATUS.PENDING, by, note: 'Exit exam requested' }],
      }], { session });
      await notify(E.NOTIFICATION_TYPES.EXIT_EXAM_REQUESTED, {
        studentId: student._id, entity: { kind: 'ExitExamRequest', id: request._id },
        message: `${student.fullName} (${student.studentId}) has an exit-exam request for ${course.code} awaiting your decision.`,
      }, { session });
      return request;
    });
  } catch (err) {
    if (err?.code === 11000) {
      throw httpError(409, `There is already a pending or approved exit-exam request for ${course.code}.`);
    }
    throw err;
  }
}

/* ---------------- Req 109 — the Coordinator decides ---------------- */

const DECIDABLE = [E.DECISION_STATUS.APPROVED, E.DECISION_STATUS.REJECTED];

/** Req 109 — requests for the Coordinator. Query: ?status=pending|approved|rejected|withdrawn (all when omitted). */
export async function listExitExamRequests(query = {}) {
  const filter = {};
  if (query.status) {
    if (!E.values(E.DECISION_STATUS).includes(query.status)) throw httpError(400, 'Unknown request status.');
    filter['decision.status'] = query.status;
  }
  return ExitExamRequest.find(filter).sort({ createdAt: -1 }).lean();
}

/**
 * Req 109 — approve or reject a pending request with a response note.
 * PATCH body: { decision: 'approved' | 'rejected', note }
 *   approved -> the course may be represented by the exit exam in the student's graduation plan
 *   rejected -> the Advisor must place the course in a valid term before submitting the plan
 * Only a pending request can be decided, once. Approval needs the course to still be one of the
 * student's remaining failed courses.
 */
export async function decideExitExamRequest(coordinator, requestId, body = {}) {
  if (!/^[0-9a-f]{24}$/i.test(String(requestId || ''))) throw httpError(400, 'Invalid exit-exam request ID.');
  if (!DECIDABLE.includes(body.decision)) throw httpError(400, 'decision must be "approved" or "rejected".');
  const note = String(body.note ?? '').trim();
  if (!note) throw httpError(400, 'A response note is required.');
  if (note.length > MAX_EXPLANATION) throw httpError(400, `The note is limited to ${MAX_EXPLANATION} characters.`);

  const request = await ExitExamRequest.findById(requestId);
  if (!request) throw httpError(404, 'Exit-exam request not found.');
  if (request.decision.status !== E.DECISION_STATUS.PENDING) {
    throw httpError(409, `This request was already ${request.decision.status}.`);
  }

  if (body.decision === E.DECISION_STATUS.APPROVED) {
    const student = await Student.findById(request.student);
    if (!student) throw httpError(409, 'The student for this request no longer exists.');
    const ctx = await loadContext(student);
    if (ctx.failedIds.size !== 1 || !ctx.failedIds.has(String(request.course))) {
      throw httpError(409, `${request.courseCode} is no longer one of this student's remaining failed courses.`);
    }
    const course = ctx.remaining.get(String(request.course));
    if (course) assertExitExamReasonSupported(request.justification, course, ctx.allowedTerms);
  }

  const by = personOf(coordinator);
  // The pending check is part of the write, so two coordinators cannot both decide the same request.
  return mongoose.connection.transaction(async (session) => {
    const decided = await ExitExamRequest.findOneAndUpdate(
      { _id: request._id, 'decision.status': E.DECISION_STATUS.PENDING },
      {
        $set: {
          'decision.status': body.decision, 'decision.decidedBy': by, 'decision.decidedAt': new Date(), 'decision.note': note,
        },
        $push: {
          history: {
            from: E.DECISION_STATUS.PENDING, to: body.decision, by, note,
          },
        },
      },
      { returnDocument: 'after', session },
    );
    if (!decided) throw httpError(409, 'This request was already decided.');
    // The requesting Advisor is told too: after a rejection they must place the course in a valid term (Req 109).
    if (decided.requestedBy?.user) {
      const who = `${decided.studentSnapshot?.fullName} (${decided.studentSnapshot?.studentId})`;
      await createNotification({
        recipient: decided.requestedBy.user,
        type: E.NOTIFICATION_TYPES.EXIT_EXAM_DECIDED,
        title: `Exit exam ${body.decision}: ${decided.studentSnapshot?.fullName}`,
        message: (body.decision === E.DECISION_STATUS.APPROVED
          ? `${coordinator.fullName} approved the exit exam for ${decided.courseCode} (${who}). It can now replace the course in the graduation plan. Note: ${note}`
          : `${coordinator.fullName} rejected the exit exam for ${decided.courseCode} (${who}). Place the course in a valid term before submitting the graduation plan. Note: ${note}`).slice(0, 2000),
        entity: { kind: 'ExitExamRequest', id: decided._id },
        link: `/advisor/graduation-plans/new/${decided.student}`,
        dedupeKey: `exit_exam_decided:ExitExamRequest:${decided._id}:advisor:${decided.requestedBy.user}`,
      }, { session });
    }
    await notify(E.NOTIFICATION_TYPES.EXIT_EXAM_DECIDED, {
      studentId: decided.student, entity: { kind: 'ExitExamRequest', id: decided._id },
      message: `Your exit-exam request for ${decided.courseCode} was ${body.decision}. ${note}`,
    }, { session });
    return decided;
  });
}

/* ---------------- Req 115 — the student sees their own requests ---------------- */

/**
 * Req 115 — an advising student's own exit-exam requests, newest first: the course, the status and the
 * Coordinator's response note once decided. Only the student's own requests; names are shown, e-mail
 * addresses and staff ids are not.
 */
export async function listMyExitExamRequests(student) {
  if (student?.role !== E.ROLES.STUDENT || student.studentType !== E.STUDENT_TYPES.ADVISING) {
    throw httpError(403, 'Exit-exam requests are available to advising students only.');
  }
  const requests = await ExitExamRequest.find({ student: student._id })
    .sort({ createdAt: -1 })
    .populate({ path: 'course', select: 'name' })
    .lean();

  return requests.map((r) => {
    const decided = r.decision?.status && r.decision.status !== E.DECISION_STATUS.PENDING;
    return {
      id: r._id,
      courseCode: r.courseCode,
      courseName: r.course?.name ?? null,
      justification: r.justification,
      explanation: r.explanation,
      status: r.decision?.status ?? E.DECISION_STATUS.PENDING,
      requestedAt: r.createdAt,
      requestedBy: r.requestedBy?.fullName ?? null,
      response: decided
        ? { note: r.decision.note ?? null, decidedBy: r.decision.decidedBy?.fullName ?? null, decidedAt: r.decision.decidedAt ?? null }
        : null,
    };
  });
}
