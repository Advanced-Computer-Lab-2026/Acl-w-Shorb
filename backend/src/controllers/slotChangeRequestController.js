// HTTP input/output and persistence for student slot-change requests.
import mongoose from 'mongoose';
import { notify } from '../services/notificationService.js';
import * as E from '../constants/index.js';
import { AcademicTerm, Course, Schedule, SlotChangeRequest, Student } from '../models/index.js';
import * as slotChanges from '../services/slotChangeRequestService.js';
import * as review from '../services/slotChangeRequestReviewService.js';
import * as scheduleService from '../services/scheduleService.js';
import { WorkflowService } from '../services/workflowService.js';
import httpError from '../utils/httpError.js';

function populateRequest(query) {
  return query.populate('course', 'code name')
    .populate('currentSection approvedSection', 'type label groupNumber meetings')
    .populate('term', 'name academicYear season');
}

function populateStaffRequest(query) {
  return populateRequest(query).populate({
    path: 'student', select: 'studentId fullName studentType assignedAdvisor',
    populate: { path: 'assignedAdvisor', select: 'fullName' },
  });
}

export async function getSlotChangeCourseOptions(req, res) {
  const scope = review.slotChangeStudentScope(req.user);
  const students = await Student.distinct('_id', scope);
  const courses = await SlotChangeRequest.distinct('course', { student: { $in: students } });
  const options = await Course.find({ _id: { $in: courses } }).select('code name').sort({ code: 1 }).lean();
  res.json({ courses: options.map((course) => ({ id: course._id, code: course.code, name: course.name })) });
}

export async function getSlotChangeRequests(req, res) {
  review.assertSlotChangeReader(req.user);
  const input = review.parseSlotChangeReviewQuery(req.query);
  const scope = review.slotChangeStudentScope(req.user, input.advisor, input.student);
  const pattern = input.search ? review.slotChangeSearchPattern(input.search) : null;
  const [studentIds, matchingStudentIds] = await Promise.all([
    Student.distinct('_id', scope),
    pattern ? Student.distinct('_id', { ...scope, $or: [{ studentId: pattern }, { fullName: pattern }] }) : [],
  ]);
  const filter = review.buildSlotChangeReviewFilter(input, studentIds, matchingStudentIds);
  const [requests, total] = await Promise.all([
    populateStaffRequest(SlotChangeRequest.find(filter).sort({ createdAt: -1, _id: -1 }).skip(input.skip).limit(input.pageSize)),
    SlotChangeRequest.countDocuments(filter),
  ]);
  res.json({ requests: requests.map((request) => review.staffSlotChangeView(request)), total, page: input.page, pageSize: input.pageSize, totalPages: Math.ceil(total / input.pageSize) });
}

export async function getSlotChangeRequestDetails(req, res) {
  review.assertSlotChangeReader(req.user);
  slotChanges.validateRequestId(req.params.id);
  const request = await populateStaffRequest(SlotChangeRequest.findById(req.params.id));
  review.assertSlotChangeDetailAccess(req.user, request);
  res.json(review.staffSlotChangeView(request, { details: true }));
}

export function requireAdvisingStudent(req, res, next) {
  slotChanges.assertAdvisingStudent(req.user);
  next();
}

export async function getMySlotChangeRequests(req, res) {
  const { status } = req.query;
  slotChanges.validateStatus(status);
  const requests = await populateRequest(SlotChangeRequest.find({
    student: req.user._id,
    ...(status ? { status } : {}),
  }).sort({ createdAt: -1, _id: -1 }));
  res.json(requests.map(slotChanges.requestView));
}

export async function withdrawMySlotChangeRequestController(req, res) {
  const requestId = req.params.id;
  slotChanges.validateRequestId(requestId);
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      const request = await populateRequest(SlotChangeRequest.findOneAndUpdate(
        { _id: requestId, student: req.user._id, status: E.SLOT_CHANGE_STATUS.PENDING },
        slotChanges.withdrawalUpdate(req.user),
        { new: true, runValidators: true, session },
      ));
      if (!request) {
        const existing = await SlotChangeRequest.findOne({ _id: requestId, student: req.user._id }).session(session);
        slotChanges.assertWithdrawable(existing);
      }
      await WorkflowService.recomputeForTerm([req.user._id], request.term._id, session);
      await notify(E.NOTIFICATION_TYPES.SLOT_CHANGE_WITHDRAWN, {
        studentId: req.user._id, entity: { kind: 'SlotChangeRequest', id: request._id },
        message: `${request.studentSnapshot?.fullName || 'Your assigned student'} withdrew their slot-change request. No review is needed.`,
      }, { session });
      result = slotChanges.requestView(request);
    });
  } finally {
    await session.endSession();
  }
  res.json(result);
}

export async function createMySlotChangeRequest(req, res) {
  slotChanges.assertAdvisingStudent(req.user);
  const input = slotChanges.validateSubmission(req.body);
  const student = await Student.findById(req.user._id).select('workflow.term').lean();
  if (!student) throw httpError(404, 'Student not found.');
  const activeTermId = await scheduleService.activeTermFor(student);
  const schedules = await Schedule.find({
    student: req.user._id,
    kind: E.SCHEDULE_KINDS.ADVISING,
    term: activeTermId,
    state: { $in: [E.SCHEDULE_STATES.PROCESSED, E.SCHEDULE_STATES.READY_FOR_REVIEW] },
  })
    .sort({ processedAt: -1, readyForReviewAt: -1 })
    .populate({ path: 'term', select: 'termStart academicYear season advisingDeadline' })
    .populate({ path: 'items.course', select: 'name code' })
    .populate({
      path: 'items.sections.lecture items.sections.tutorial items.sections.lab',
      select: 'type label groupNumber meetings',
    });
  const schedule = schedules[0] ?? null;
  const term = schedule ? await AcademicTerm.findById(schedule.term._id) : null;
  const data = { ...slotChanges.buildRequestData(req.user._id, schedule, term, input), ...slotChanges.submissionMetadata(req.user) };
  const duplicate = await SlotChangeRequest.findOne({
    schedule: data.schedule, scheduleItem: data.scheduleItem,
    componentType: data.componentType, status: E.SLOT_CHANGE_STATUS.PENDING,
    $or: [{ meetingId: data.meetingId }, { meetingId: null }],
  });
  slotChanges.assertNoPendingDuplicate(duplicate);
  let request;
  try {
    await mongoose.connection.transaction(async (session) => {
      // This conditional write is the shared serialization point with processing, which also writes
      // the Schedule inside its transaction. Exactly one side can win a race: processing retries and
      // sees the request, or this update retries and sees a schedule that is no longer reviewable.
      const claim = await Schedule.updateOne(
        { _id: data.schedule, state: E.SCHEDULE_STATES.READY_FOR_REVIEW },
        { $inc: { slotChangeRequestVersion: 1 } },
        { session },
      );
      if (claim.modifiedCount !== 1) {
        throw httpError(409, 'The schedule is no longer Ready for Student Review, so a slot-change request cannot be submitted.');
      }
      [request] = await SlotChangeRequest.create([data], { session });
      await notify(E.NOTIFICATION_TYPES.SLOT_CHANGE_SUBMITTED, {
        studentId: req.user._id, entity: { kind: 'SlotChangeRequest', id: request._id },
        message: `${req.user.fullName || 'Your assigned student'} submitted a slot-change request for ${request.courseCode}.`,
      }, { session });
      await WorkflowService.markSlotChangePending(req.user._id, term._id, request.createdAt, session);
    });
  } catch (error) {
    if (error?.code === 11000) slotChanges.assertNoPendingDuplicate(true);
    throw error;
  }
  const item = schedule.items.id(input.scheduleItemId);
  res.status(201).json(slotChanges.submissionView(request, item, item.sections[input.componentType]));
}
