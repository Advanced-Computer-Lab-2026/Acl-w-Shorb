// HTTP input/output and persistence for student slot-change requests.
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { AcademicTerm, Schedule, SlotChangeRequest } from '../models/index.js';
import * as slotChanges from '../services/slotChangeRequestService.js';
import { WorkflowService } from '../services/workflowService.js';

function populateRequest(query) {
  return query.populate('course', 'code name')
    .populate('currentSection approvedSection', 'type label groupNumber meetings')
    .populate('term', 'name academicYear season');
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
  const schedules = await Schedule.find({ student: req.user._id, kind: E.SCHEDULE_KINDS.ADVISING })
    .populate({ path: 'term', select: 'termStart academicYear season advisingDeadline' })
    .populate({ path: 'items.course', select: 'name code' })
    .populate({
      path: 'items.sections.lecture items.sections.tutorial items.sections.lab',
      select: 'type label groupNumber meetings',
    });
  const schedule = slotChanges.newestTermSchedule(schedules);
  const term = schedule ? await AcademicTerm.findById(schedule.term._id) : null;
  const data = slotChanges.buildRequestData(req.user._id, schedule, term, input);
  const duplicate = await SlotChangeRequest.findOne({
    schedule: data.schedule, scheduleItem: data.scheduleItem,
    componentType: data.componentType, status: E.SLOT_CHANGE_STATUS.PENDING,
  });
  slotChanges.assertNoPendingDuplicate(duplicate);
  let request;
  try {
    request = await SlotChangeRequest.create(data);
  } catch (error) {
    if (error?.code === 11000) slotChanges.assertNoPendingDuplicate(true);
    throw error;
  }
  await WorkflowService.markSlotChangePending(req.user._id, term._id, request.createdAt);
  const item = schedule.items.id(input.scheduleItemId);
  res.status(201).json(slotChanges.submissionView(request, item, item.sections[input.componentType]));
}
