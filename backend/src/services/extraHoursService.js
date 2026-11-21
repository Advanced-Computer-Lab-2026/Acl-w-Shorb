import mongoose from 'mongoose';
import { notify } from './notificationService.js';
import * as E from '../constants/index.js';
import { AcademicTerm, Course, CourseAttempt, CourseOffering, ExtraHoursRequest, Schedule, Setting, DEFAULT_SETTINGS, Student } from '../models/index.js';
import httpError from '../utils/httpError.js';
import personSnapshot from '../utils/personSnapshot.js';
import { quoteExtraHours, assertEligible } from './extraHoursRules.js';

export const validId = (value, label = 'id') => {
  if (typeof value !== 'string' || !/^[a-f\d]{24}$/i.test(value)) throw httpError(400, `Invalid ${label}`);
  return value;
};
export function assertAdvisor(user) {
  if (user.role !== E.ROLES.ADVISOR || !user.advising?.isMember) throw httpError(403, 'An active advising-system Advisor is required');
}

export async function extraHoursContext(studentId, session = null, scheduleId = null) {
  validId(String(studentId), 'student id');
  const student = await Student.findOne({ _id: studentId, studentType: E.STUDENT_TYPES.ADVISING }).session(session).lean();
  if (!student) throw httpError(404, 'Advising student not found');
  const term = await AcademicTerm.findOne({ isCurrent: true }).session(session).lean();
  if (!term) throw httpError(409, 'No current academic term is configured');
  const schedule = await Schedule.findOne({ student: student._id, term: term._id, kind: E.SCHEDULE_KINDS.ADVISING })
    .sort({ revision: -1, updatedAt: -1, _id: -1 }).session(session).lean();
  if (!schedule || schedule.state === E.SCHEDULE_STATES.PROCESSED || new Date() > term.termEnd) throw httpError(409, 'An unprocessed advising schedule in the current term is required');
  if (scheduleId && String(schedule._id) !== String(scheduleId)) throw httpError(409, 'The student has a newer schedule. Reject this request and ask the Advisor to submit it again.');
  const settings = await Setting.find({ key: { $in: DEFAULT_SETTINGS.map((s) => s.key) } }).session(session).lean();
  const policy = Object.fromEntries([...DEFAULT_SETTINGS, ...settings].map((s) => [s.key, s.value]));
  const attempts = await CourseAttempt.find({ student: student._id }).session(session).lean();
  return { student, term, schedule, policy, attempts };
}

async function eligibleCourses(context, session) {
  const offerings = await CourseOffering.find({
    term: context.term._id,
    status: E.PUBLICATION_STATUS.PUBLISHED,
    eligibleGroups: { $elemMatch: { major: { $in: [context.student.major, 'ALL'] }, semester: context.student.currentSemester } },
  }).select('course').session(session).lean();
  return Course.find({ _id: { $in: offerings.map((o) => o.course) }, isArchived: { $ne: true }, 'placements.major': { $in: [context.student.major, 'ALL'] } })
    .sort({ code: 1 }).session(session).lean();
}
async function buildQuote(context, courseIds, session, excludeId = null) {
  if (!Array.isArray(courseIds) || !courseIds.length || courseIds.length > 30) throw httpError(400, 'Select between 1 and 30 courses');
  courseIds.forEach((value) => validId(value, 'course id'));
  if (new Set(courseIds).size !== courseIds.length) throw httpError(400, 'A course cannot be selected twice');
  const available = await eligibleCourses(context, session);
  const courses = courseIds.map((value) => available.find((course) => String(course._id) === value));
  if (courses.some((course) => !course)) throw httpError(400, 'Every course must have a published offering for this student and term');
  const reservations = await activeReservations(context, session, excludeId);
  return quoteExtraHours({ ...context, courses, reservations });
}
function activeReservations(context, session, excludeId = null) {
  return ExtraHoursRequest.find({ student: context.student._id, term: context.term._id,
    ...(excludeId ? { _id: { $ne: excludeId } } : {}), 'decision.status': { $in: [E.DECISION_STATUS.PENDING, E.DECISION_STATUS.APPROVED] },
    revokedAt: null, 'cancellation.cancelledAt': null, 'settlement.status': { $nin: [E.SETTLEMENT_STATUS.CANCELLED, E.SETTLEMENT_STATUS.REFUNDED] },
  }).session(session).lean();
}
// Serialize eligibility-sensitive requests on the schedule's existing version field.
// No courses, seats, usable hours or workflow values are changed here.
async function lockSchedule(schedule, session) {
  const result = await Schedule.updateOne({ _id: schedule._id, __v: schedule.__v }, { $inc: { __v: 1 } }, { session, timestamps: false });
  if (result.modifiedCount !== 1) throw httpError(409, 'The schedule changed. Refresh and try again.');
}

export async function requestOptions(user, studentId) {
  assertAdvisor(user);
  const context = await extraHoursContext(studentId);
  const available = await eligibleCourses(context, null);
  const reservations = await activeReservations(context, null);
  const excluded = new Set([
    ...context.schedule.items.filter((c) => c.state !== E.SCHEDULE_ITEM_STATES.REVOKED).map((c) => String(c.course)),
    ...reservations.flatMap((r) => r.courses.map((c) => String(c.course))),
    ...context.attempts.filter((a) => a.result === E.ATTEMPT_RESULTS.PASSED).map((a) => String(a.course)),
  ]);
  return { student: personSnapshot(context.student), term: { id: context.term._id, name: context.term.name },
    schedule: { id: context.schedule._id, revision: context.schedule.revision, selectedHours: context.schedule.credit?.selectedHours },
    courses: available.filter((course) => !excluded.has(String(course._id))
      && course.prerequisites.every((p) => context.attempts.some((a) => String(a.course) === String(p) && a.result === E.ATTEMPT_RESULTS.PASSED)))
      .map((course) => ({ id: course._id, code: course.code, name: course.name, creditHours: course.creditHours })),
  };
}
export async function previewRequest(user, body) {
  assertAdvisor(user);
  const context = await extraHoursContext(body.student);
  return buildQuote(context, body.courses, null);
}
export async function submitRequest(user, body) {
  assertAdvisor(user);
  let result;
  await mongoose.connection.transaction(async (session) => {
    const context = await extraHoursContext(body.student, session);
    await lockSchedule(context.schedule, session);
    const quote = await buildQuote(context, body.courses, session);
    assertEligible(quote);
    if (body.requestedHours !== quote.requestedHours) throw httpError(400, 'Requested hours must equal the selected courses’ credit hours');
    [result] = await ExtraHoursRequest.create([{ term: context.term._id, student: context.student._id, schedule: context.schedule._id,
      studentSnapshot: personSnapshot(context.student), requestedBy: personSnapshot(user), courses: quote.courses, eligibility: quote.eligibility,
      history: [{ to: E.DECISION_STATUS.PENDING, by: personSnapshot(user), note: 'Extra-hours request submitted' }],
    }], { session });
    await notify(E.NOTIFICATION_TYPES.EXTRA_HOURS_REQUESTED, {
      studentId: context.student._id, entity: { kind: 'ExtraHoursRequest', id: result._id },
      message: `${context.student.fullName} (${context.student.studentId}) has an extra-hours request awaiting your decision.`,
    }, { session });
  });
  return result;
}

export async function decideRequest(user, requestId, body) {
  validId(requestId, 'request id');
  if (user.role !== E.ROLES.COORDINATOR) throw httpError(403, 'Only a Coordinator can decide a request');
  if (![E.DECISION_STATUS.APPROVED, E.DECISION_STATUS.REJECTED].includes(body.status)) throw httpError(400, 'Choose approve or reject');
  const note = typeof body.note === 'string' ? body.note.trim() : '';
  if (!note || note.length > 2000) throw httpError(400, 'A response note of 1–2000 characters is required');
  let result;
  await mongoose.connection.transaction(async (session) => {
    const request = await ExtraHoursRequest.findById(requestId).session(session);
    if (!request) throw httpError(404, 'Extra-hours request not found');
    if (request.decision.status !== E.DECISION_STATUS.PENDING || request.settlement.status !== E.SETTLEMENT_STATUS.NOT_APPLICABLE || request.cancellation?.cancelledAt || request.revokedAt || request.activatedAt) throw httpError(409, 'Only a pending, unsettled request can be decided');
    if (body.status === E.DECISION_STATUS.APPROVED) {
      const context = await extraHoursContext(String(request.student), session, request.schedule);
      await lockSchedule(context.schedule, session);
      const quote = await buildQuote(context, request.courses.map((c) => String(c.course)), session, request._id);
      assertEligible(quote);
      if (quote.courses.some((c, i) => c.creditHours !== request.courses[i].creditHours || c.pricePerHour !== request.courses[i].pricePerHour || c.isRepeated !== request.courses[i].isRepeated)) {
        throw httpError(409, 'Course hours or pricing changed. Reject this request and ask the Advisor to submit a new one.');
      }
      request.eligibility = quote.eligibility;
      request.settlement.status = E.SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE;
    }
    const at = new Date();
    request.decision = { status: body.status, note, decidedAt: at, decidedBy: personSnapshot(user) };
    request.history.push({ from: E.DECISION_STATUS.PENDING, to: body.status, by: personSnapshot(user), at, note });
    if (body.status === E.DECISION_STATUS.APPROVED) request.history.push({ from: E.SETTLEMENT_STATUS.NOT_APPLICABLE, to: E.SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE, by: personSnapshot(user), at, note: 'Awaiting the student’s settlement choice; hours are not active.' });
    await request.save({ session });
    await notify(E.NOTIFICATION_TYPES.EXTRA_HOURS_DECIDED, {
      studentId: request.student, entity: { kind: 'ExtraHoursRequest', id: request._id },
      decision: body.status,
      message: `Your extra-hours request was ${body.status}. ${note}`,
    }, { session });
    result = request;
  });
  return result;
}

export async function withdrawRequest(user, requestId) {
  assertAdvisor(user);
  validId(requestId, 'request id');
  const request = await ExtraHoursRequest.findOneAndUpdate({ _id: requestId, 'requestedBy.user': user._id,
    'decision.status': E.DECISION_STATUS.PENDING, 'settlement.status': E.SETTLEMENT_STATUS.NOT_APPLICABLE, activatedAt: null, 'cancellation.cancelledAt': null,
  }, { $set: { 'decision.status': E.DECISION_STATUS.WITHDRAWN }, $inc: { __v: 1 },
    $push: { history: { from: E.DECISION_STATUS.PENDING, to: E.DECISION_STATUS.WITHDRAWN, by: personSnapshot(user), at: new Date(), note: 'Withdrawn by the requesting Advisor before approval.' } },
  }, { returnDocument: 'after', runValidators: true });
  if (!request) throw httpError(409, 'Only your own pending, unsettled request can be withdrawn');
  return request;
}
