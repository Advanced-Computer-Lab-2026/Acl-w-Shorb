// Req 40 — advising students request one slot change while their schedule is ready for review.
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { AcademicTerm, Schedule, SlotChangeRequest } from '../models/index.js';
import httpError from '../utils/httpError.js';
import { WorkflowService } from './workflowService.js';

function currentSlotView(section) {
  return {
    type: section.type,
    groupNumber: section.groupNumber,
    meetings: (section.meetings || []).map((meeting) => ({
      day: meeting.day,
      startTime: meeting.startTime,
      endTime: meeting.endTime,
      room: meeting.room,
    })),
  };
}

function newestTermSchedule(schedules) {
  return schedules
    .filter((schedule) => schedule.term)
    .sort((a, b) => {
      const aStart = a.term.termStart ? new Date(a.term.termStart).getTime() : 0;
      const bStart = b.term.termStart ? new Date(b.term.termStart).getTime() : 0;
      return bStart - aStart;
    })[0] ?? null;
}

export async function createSlotChangeRequest(
  studentId,
  { scheduleItemId, componentType, preferenceNote } = {},
) {
  if (!E.values(E.COMPONENT_TYPES).includes(componentType)) {
    throw httpError(400, `Component type must be one of: ${E.values(E.COMPONENT_TYPES).join(', ')}`);
  }
  if (!mongoose.isValidObjectId(scheduleItemId)) {
    throw httpError(400, 'Invalid schedule item id.');
  }

  const trimmedNote = typeof preferenceNote === 'string' ? preferenceNote.trim() : undefined;
  if (trimmedNote && trimmedNote.length > 500) {
    throw httpError(400, 'Preference note must be 500 characters or fewer.');
  }
  const note = trimmedNote || undefined;

  const schedules = await Schedule.find({
    student: studentId,
    kind: E.SCHEDULE_KINDS.ADVISING,
  })
    .populate({
      path: 'term',
      select: 'termStart academicYear season advisingDeadline',
    })
    .populate({ path: 'items.course', select: 'name code' })
    .populate({
      path: 'items.sections.lecture items.sections.tutorial items.sections.lab',
      select: 'type groupNumber meetings',
    });
  const schedule = newestTermSchedule(schedules);
  if (!schedule) throw httpError(404, 'No advising schedule found.');

  const term = await AcademicTerm.findById(schedule.term._id);
  if (!term) throw httpError(404, 'No advising schedule found.');

  if (schedule.state !== E.SCHEDULE_STATES.READY_FOR_REVIEW) {
    if (schedule.state === E.SCHEDULE_STATES.DRAFT) {
      throw httpError(409, 'Your advising schedule is still a draft.');
    }
    if (schedule.state === E.SCHEDULE_STATES.PROCESSED) {
      throw httpError(409, 'Your advising schedule has already been processed.');
    }
    throw httpError(409, 'Your advising schedule is not ready for review.');
  }
  if (!term.isBeforeAdvisingDeadline()) {
    throw httpError(409, 'The advising deadline has passed.');
  }

  const item = schedule.items.id(scheduleItemId);
  if (!item) throw httpError(404, 'Schedule item not found.');

  const currentSection = item.sections?.[componentType];
  if (!currentSection || !currentSection.type) {
    throw httpError(400, `No ${componentType} section is assigned to this schedule item.`);
  }

  const duplicate = await SlotChangeRequest.findOne({
    schedule: schedule._id,
    scheduleItem: scheduleItemId,
    componentType,
    status: E.SLOT_CHANGE_STATUS.PENDING,
  });
  if (duplicate) {
    throw httpError(409, 'A pending slot-change request already exists for this schedule item and component.');
  }

  const requestData = {
    term: term._id,
    schedule: schedule._id,
    scheduleItem: item._id,
    student: studentId,
    course: item.course?._id ?? item.course,
    courseCode: item.courseCode,
    componentType,
    currentSection: currentSection._id,
    status: E.SLOT_CHANGE_STATUS.PENDING,
    ...(note ? { preferenceNote: note } : {}),
  };

  let request;
  try {
    request = await SlotChangeRequest.create(requestData);
  } catch (error) {
    if (error?.code === 11000) {
      throw httpError(409, 'A pending slot-change request already exists for this schedule item and component.');
    }
    throw error;
  }

  await WorkflowService.markSlotChangePending(studentId, term._id, request.createdAt);

  // TODO: notify the assigned advisor (Req 119).
  return {
    id: request._id,
    status: request.status,
    componentType: request.componentType,
    preferenceNote: request.preferenceNote,
    createdAt: request.createdAt,
    course: {
      code: item.courseCode,
      name: item.course?.name ?? null,
    },
    currentSlot: currentSlotView(currentSection),
  };
}
