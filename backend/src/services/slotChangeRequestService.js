// Slot-change business rules and presentation. Database operations belong to the controller.
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import httpError from '../utils/httpError.js';
import personSnapshot from '../utils/personSnapshot.js';

export function requestView(request) {
  return {
    id: request._id,
    scheduleId: request.schedule,
    scheduleItemId: request.scheduleItem,
    term: request.term,
    course: { id: request.course?._id, code: request.courseCode, name: request.course?.name ?? null },
    componentType: request.componentType,
    meetingId: request.meetingId ?? null,
    currentSlot: currentSlotView(request.currentSection, request.meetingId, request.currentMeeting),
    preferenceNote: request.preferenceNote,
    status: request.status,
    response: {
      note: request.responseNote ?? null,
      reviewedBy: request.reviewedBy ?? null,
      reviewedAt: request.reviewedAt ?? null,
      approvedSlot: currentSlotView(request.approvedSection),
    },
    createdAt: request.createdAt,
    withdrawnAt: request.withdrawnAt ?? null,
  };
}

function currentSlotView(section, meetingId, snapshot) {
  if (!section) return null;
  return {
    id: section._id,
    label: section.label,
    type: section.type,
    groupNumber: section.groupNumber,
    meetings: (snapshot ? [snapshot] : (section.meetings || []).filter((meeting) => !meetingId || String(meeting._id) === String(meetingId))).map((meeting) => ({
      id: meeting._id,
      day: meeting.day,
      startTime: meeting.startTime,
      endTime: meeting.endTime,
      startMinute: meeting.startMinute,
      endMinute: meeting.endMinute,
      room: meeting.room,
    })),
  };
}

export function newestTermSchedule(schedules) {
  return schedules
    .filter((schedule) => schedule.term)
    .sort((a, b) => {
      const aStart = a.term.termStart ? new Date(a.term.termStart).getTime() : 0;
      const bStart = b.term.termStart ? new Date(b.term.termStart).getTime() : 0;
      return bStart - aStart || new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0);
    })[0] ?? null;
}

export function assertAdvisingStudent(student) {
  if (student.studentType !== E.STUDENT_TYPES.ADVISING) {
    throw httpError(403, 'Only advising students can access slot-change requests.');
  }
}

export function submissionMetadata(student) {
  return { studentSnapshot: personSnapshot(student), advisor: student.assignedAdvisor ?? undefined };
}

export function validateStatus(status) {
  if (status !== undefined && !E.values(E.SLOT_CHANGE_STATUS).includes(status)) {
    throw httpError(400, 'Invalid slot-change request status.');
  }
}

export function validateRequestId(requestId) {
  if (!mongoose.isValidObjectId(requestId)) throw httpError(400, 'Invalid slot-change request id.');
}

export function validateSubmission({ scheduleItemId, componentType, meetingId, preferenceNote } = {}) {
  if (!E.values(E.COMPONENT_TYPES).includes(componentType)) {
    throw httpError(400, `Component type must be one of: ${E.values(E.COMPONENT_TYPES).join(', ')}`);
  }
  if (!mongoose.isValidObjectId(scheduleItemId)) {
    throw httpError(400, 'Invalid schedule item id.');
  }

  if (meetingId !== undefined && (typeof meetingId !== 'string' || !mongoose.isObjectIdOrHexString(meetingId))) throw httpError(400, 'Invalid meeting id.');

  if (preferenceNote != null && typeof preferenceNote !== 'string') {
    throw httpError(400, 'Preference note must be a string.');
  }
  const trimmedNote = preferenceNote?.trim();
  if (trimmedNote && trimmedNote.length > E.SLOT_CHANGE_LIMITS.PREFERENCE_NOTE) {
    throw httpError(400, `Preference note must be ${E.SLOT_CHANGE_LIMITS.PREFERENCE_NOTE} characters or fewer.`);
  }
  const note = trimmedNote || undefined;

  return { scheduleItemId, componentType, meetingId, preferenceNote: note };
}

export function buildRequestData(studentId, schedule, term, { scheduleItemId, componentType, meetingId, preferenceNote: note }) {
  if (!schedule || !term) throw httpError(404, 'No advising schedule found.');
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
  if (item.state === E.SCHEDULE_ITEM_STATES.REVOKED) {
    throw httpError(409, 'Cannot request a slot change for a revoked course.');
  }

  const currentSection = item.sections?.[componentType];
  if (!currentSection || !currentSection.type) {
    throw httpError(400, `No ${componentType} section is assigned to this schedule item.`);
  }

  const meetings = currentSection.meetings || [];
  const meeting = meetingId ? meetings.find((candidate) => String(candidate._id) === String(meetingId))
    : meetings.length === 1 ? meetings[0] : null;
  if (!meeting?._id) throw httpError(400, 'Select one assigned meeting for this component.');

  return {
    term: term._id,
    schedule: schedule._id,
    scheduleItem: item._id,
    student: studentId,
    course: item.course?._id ?? item.course,
    courseCode: item.courseCode,
    componentType,
    currentSection: currentSection._id,
    meetingId: meeting._id,
    currentMeeting: { _id: meeting._id, day: meeting.day, startMinute: meeting.startMinute, endMinute: meeting.endMinute, room: meeting.room },
    status: E.SLOT_CHANGE_STATUS.PENDING,
    ...(note ? { preferenceNote: note } : {}),
  };

}

export function assertNoPendingDuplicate(duplicate) {
  if (duplicate) throw httpError(409, 'A pending slot-change request already exists for this meeting.');
}

export function assertWithdrawable(request) {
  if (!request) throw httpError(404, 'Slot-change request not found.');
  if (request.status !== E.SLOT_CHANGE_STATUS.PENDING) {
    throw httpError(409, 'Only a pending slot-change request can be withdrawn.');
  }
}

export function withdrawalUpdate(student, now = new Date()) {
  return {
    $set: { status: E.SLOT_CHANGE_STATUS.WITHDRAWN, withdrawnAt: now },
    $push: { history: {
      from: E.SLOT_CHANGE_STATUS.PENDING, to: E.SLOT_CHANGE_STATUS.WITHDRAWN,
      by: personSnapshot(student), at: now,
    } },
  };
}

export function submissionView(request, item, currentSection) {
  return {
    id: request._id,
    status: request.status,
    componentType: request.componentType,
    meetingId: request.meetingId ?? null,
    preferenceNote: request.preferenceNote,
    createdAt: request.createdAt,
    course: {
      code: item.courseCode,
      name: item.course?.name ?? null,
    },
    currentSlot: currentSlotView(currentSection, request.meetingId, request.currentMeeting),
  };
}
