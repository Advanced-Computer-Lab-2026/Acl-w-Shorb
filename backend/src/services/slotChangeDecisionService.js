/**
 * Req 47 and 48 (Package A 2.5): an Advisor or Coordinator reviews a PENDING advising-student slot-change request.
 *
 *   Req 47 compareSlotChange(): the student's current slot next to every other slot of the same course component
 *          (same offering, same lecture/tutorial/lab type), with remaining seats and the timetable clashes each
 *          one would cause with the rest of the student's schedule.
 *   Req 48 approveSlotChange(): the reviewer picks the exact replacement slot. Inside ONE transaction we re-check
 *          capacity and clashes, move the seat (conditional $inc, so two approvals can never take the same last
 *          seat), update the schedule item, and mark the request Approved.
 *          rejectSlotChange(): marks the request Rejected; nothing in the schedule changes.
 *
 * Both decisions accept an optional response note, notify the student, and re-derive the workflow status
 * (Change Request Pending -> Ready for Student Review once no request is pending). The schedule itself stays
 * Ready for Student Review; only processing (Req 81) moves it on.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  Notification, Schedule, ScheduleActivity, Section, SlotChangeRequest,
} from '../models/index.js';
import httpError from '../utils/httpError.js';
import personSnapshot from '../utils/personSnapshot.js';
import { describeMeeting, meetingsOverlap } from '../utils/timetable.js';
import { addSeatDeltas, adjustSeats } from './seatService.js';
import { assertCanBuildDrafts } from './advisingDraftService.js';
import { assertSlotChangeDetailAccess } from './slotChangeRequestReviewService.js';
import { validateRequestId } from './slotChangeRequestService.js';
import { WorkflowService } from './workflowService.js';

const COMPONENTS = E.values(E.COMPONENT_TYPES);
const TYPE_LABELS = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
const SECTION_FIELDS = 'offering type label groupNumber meetings capacity assignedCount major semester studyGroup instructor.fullName';
const idOf = (value) => String(value?._id ?? value ?? '');

// ---------- pure helpers (no database) ----------

/** "CSEN 401 Tutorial 3" (or the section's own label, e.g. "CSEN 401 T03"). */
export function slotName(courseCode, section) {
  return `${courseCode} ${section.label || `${TYPE_LABELS[section.type] || section.type} ${section.groupNumber}`}`;
}

/**
 * Every other slot in the student's schedule, as clash-check blocks: all live courses and components
 * except the one being replaced. Section fields must be populated (meetings).
 */
export function otherScheduleBlocks(schedule, itemId, componentType) {
  const blocks = [];
  (schedule.items || []).forEach((item) => {
    if (item.state === E.SCHEDULE_ITEM_STATES.REVOKED) return;
    COMPONENTS.forEach((type) => {
      const section = item.sections?.[type];
      if (!section?.meetings) return;
      if (idOf(item._id) === idOf(itemId) && type === componentType) return;
      blocks.push({ label: slotName(item.courseCode, section), meetings: section.meetings });
    });
  });
  return blocks;
}

/** The clashes a slot would cause: [{ with: 'MATH 401 Lecture 1', when: 'Sat 08:15-09:45' }]. */
export function clashesFor(section, blocks) {
  const clashes = [];
  blocks.forEach((block) => {
    const hit = (section.meetings || []).find((a) => block.meetings.some((b) => meetingsOverlap(a, b)));
    if (hit) clashes.push({ with: block.label, when: describeMeeting(hit) });
  });
  return clashes;
}

/** One slot as the comparison shows it: meetings, seats and clashes. */
export function comparisonSlot(section, blocks) {
  const capacity = Number(section.capacity || 0);
  const assignedCount = Number(section.assignedCount || 0);
  const remainingSeats = Math.max(0, capacity - assignedCount);
  const clashes = clashesFor(section, blocks);
  return {
    id: section._id,
    type: section.type,
    label: section.label || null,
    groupNumber: section.groupNumber,
    cohort: section.major ? { major: section.major, semester: section.semester, studyGroup: section.studyGroup } : null,
    instructor: section.instructor?.fullName || null,
    meetings: (section.meetings || []).map((m) => ({
      day: m.day, startMinute: m.startMinute, endMinute: m.endMinute, room: m.room,
    })),
    capacity,
    assignedCount,
    remainingSeats,
    clashes,
    available: remainingSeats > 0 && clashes.length === 0,
  };
}

/**
 * Why this request cannot be APPROVED right now (null when it can). Rejecting only needs a pending request.
 * `item` is the schedule item the request points at (or null when it was removed).
 */
export function approvalProblem(request, schedule, item) {
  if (request.status !== E.SLOT_CHANGE_STATUS.PENDING) return 'Only a pending slot-change request can be decided.';
  if (!schedule) return "The student's schedule no longer exists.";
  if (schedule.state !== E.SCHEDULE_STATES.READY_FOR_REVIEW) {
    return 'The schedule is no longer Ready for Student Review, so its slots cannot be changed through this request.';
  }
  if (!item || item.state === E.SCHEDULE_ITEM_STATES.REVOKED) return `${request.courseCode} is no longer in the student's schedule.`;
  if (idOf(item.sections?.[request.componentType]) !== idOf(request.currentSection)) {
    return `The student's ${request.componentType} for ${request.courseCode} changed after this request was submitted.`;
  }
  return null;
}

/** Optional response note: a string of at most E.SLOT_CHANGE_LIMITS.RESPONSE_NOTE characters, or nothing. */
export function parseResponseNote(note) {
  if (note == null) return undefined;
  if (typeof note !== 'string') throw httpError(400, 'Response note must be text.');
  const trimmed = note.trim();
  if (trimmed.length > E.SLOT_CHANGE_LIMITS.RESPONSE_NOTE) {
    throw httpError(400, `Response note must be ${E.SLOT_CHANGE_LIMITS.RESPONSE_NOTE} characters or fewer.`);
  }
  return trimmed || undefined;
}

// ---------- database ----------

/** Loads the request (with access check), its schedule with populated slots, and the requested item. */
async function loadRequestContext(requestId, staff, session = null) {
  validateRequestId(requestId);
  const request = await SlotChangeRequest.findById(requestId)
    .populate({ path: 'student', select: 'studentId fullName studentType assignedAdvisor' })
    .session(session);
  // Advisors only see their own advising students (404 otherwise, like the details page, Req 43).
  assertSlotChangeDetailAccess(staff, request);
  const sectionPaths = COMPONENTS.map((type) => `items.sections.${type}`).join(' ');
  const schedule = await Schedule.findById(request.schedule)
    .populate({ path: sectionPaths, select: SECTION_FIELDS })
    .session(session);
  const item = schedule?.items.id(request.scheduleItem) ?? null;
  return { request, schedule, item };
}

/** Req 47: the current slot and every alternative of the same course component. */
export async function compareSlotChange(requestId, staff) {
  const { request, schedule, item } = await loadRequestContext(requestId, staff);
  const blocks = schedule && item ? otherScheduleBlocks(schedule, item._id, request.componentType) : [];
  const current = await Section.findById(request.currentSection).select(SECTION_FIELDS).lean();
  const offering = item?.offering ?? current?.offering;
  const alternatives = offering ? await Section.find({
    offering, type: request.componentType, _id: { $ne: request.currentSection },
  }).select(SECTION_FIELDS).sort({ major: 1, semester: 1, groupNumber: 1 }).lean() : [];

  return {
    requestId: request._id,
    courseCode: request.courseCode,
    componentType: request.componentType,
    problem: approvalProblem(request, schedule, item),
    current: current ? comparisonSlot(current, blocks) : null,
    alternatives: alternatives.map((section) => comparisonSlot(section, blocks)),
  };
}

/** Runs `work(session)` in one transaction and returns its result. */
async function inTransaction(work) {
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => { result = await work(session); });
  } finally {
    await session.endSession();
  }
  return result;
}

/** Sets the decision on the request only if it is still pending (a second reviewer gets 409). */
async function recordDecision(request, status, { staff, note, approvedSection = null, at }, session) {
  const reviewer = personSnapshot(staff);
  const { modifiedCount } = await SlotChangeRequest.updateOne(
    { _id: request._id, status: E.SLOT_CHANGE_STATUS.PENDING },
    {
      $set: {
        status, approvedSection, reviewedBy: reviewer, reviewedAt: at, ...(note ? { responseNote: note } : {}),
      },
      $push: { history: { from: E.SLOT_CHANGE_STATUS.PENDING, to: status, by: reviewer, at, ...(note ? { note } : {}) } },
    },
    { session, runValidators: true },
  );
  if (!modifiedCount) throw httpError(409, 'This request was already decided by someone else. Refresh the page.');
}

/** Req 117: tell the student about the decision (in-app notification). */
async function notifyStudent(request, status, replacementName, note, session) {
  const approved = status === E.SLOT_CHANGE_STATUS.APPROVED;
  const component = request.componentType;
  const message = approved
    ? `Your ${component} change for ${request.courseCode} was approved. Your new slot is ${replacementName}.`
    : `Your ${component} change request for ${request.courseCode} was rejected.`;
  await Notification.create([{
    recipient: request.student._id,
    type: E.NOTIFICATION_TYPES.SLOT_CHANGE_DECIDED,
    title: `Slot change ${approved ? 'approved' : 'rejected'}: ${request.courseCode}`,
    message: note ? `${message} Note: ${note}`.slice(0, 2000) : message,
    entity: { kind: 'SlotChangeRequest', id: request._id },
    link: '/student/slot-changes/new',
  }], { session });
}

/** Req 48: approve with the exact replacement slot. */
export async function approveSlotChange(requestId, staff, { approvedSectionId, responseNote } = {}) {
  assertCanBuildDrafts(staff);
  if (!mongoose.isValidObjectId(approvedSectionId)) throw httpError(400, 'Select the replacement slot to approve.');
  const note = parseResponseNote(responseNote);

  return inTransaction(async (session) => {
    const { request, schedule, item } = await loadRequestContext(requestId, staff, session);
    const problem = approvalProblem(request, schedule, item);
    if (problem) throw httpError(409, problem);

    const type = request.componentType;
    const currentId = idOf(request.currentSection);
    if (String(approvedSectionId) === currentId) throw httpError(400, 'Choose a slot different from the current one.');
    const replacement = await Section.findOne({ _id: approvedSectionId, offering: item.offering, type })
      .select(SECTION_FIELDS).session(session);
    if (!replacement) throw httpError(400, `The replacement must be another ${type} slot of ${request.courseCode}.`);

    // Revalidate clashes against the schedule as it is now.
    const name = slotName(request.courseCode, replacement);
    const [clash] = clashesFor(replacement, otherScheduleBlocks(schedule, item._id, type));
    if (clash) throw httpError(409, `${name} clashes with ${clash.with} on ${clash.when}. Choose another slot.`);

    // Release the old seat and take the new one; throws 409 when the replacement has no seat left.
    await adjustSeats(addSeatDeltas(new Map(), [currentId], [String(replacement._id)]), session);

    // Only succeeds if the item still holds the original slot and the schedule is still Ready for Review.
    const { modifiedCount } = await Schedule.updateOne(
      {
        _id: schedule._id,
        state: E.SCHEDULE_STATES.READY_FOR_REVIEW,
        items: { $elemMatch: { _id: item._id, [`sections.${type}`]: request.currentSection } },
      },
      { $set: { [`items.$.sections.${type}`]: replacement._id } },
      { session },
    );
    if (!modifiedCount) throw httpError(409, "The student's schedule changed while approving. Refresh and try again.");

    const at = new Date();
    await recordDecision(request, E.SLOT_CHANGE_STATUS.APPROVED, {
      staff, note, approvedSection: replacement._id, at,
    }, session);

    await ScheduleActivity.create([{
      student: request.student._id,
      studentId: schedule.studentId,
      studentName: request.student.fullName,
      schedule: schedule._id,
      term: schedule.term,
      scheduleRevision: schedule.revision,
      action: E.SCHEDULE_ACTIVITY_ACTIONS.SLOT_CHANGE_APPLIED,
      actor: personSnapshot(staff),
      details: {
        slotChangeRequest: request._id,
        courseCode: request.courseCode,
        componentType: type,
        fromSection: request.currentSection,
        from: slotName(request.courseCode, item.sections[type]),
        toSection: replacement._id,
        to: name,
      },
      at,
    }], { session });

    const when = replacement.meetings?.map(describeMeeting).join(', ');
    await notifyStudent(request, E.SLOT_CHANGE_STATUS.APPROVED, when ? `${name} (${when})` : name, note, session);
    await WorkflowService.recomputeForTerm([request.student._id], request.term, session);
    return { id: request._id, status: E.SLOT_CHANGE_STATUS.APPROVED, approvedSection: replacement._id };
  });
}

/** Req 48: reject with an optional note. The schedule and seats are untouched. */
export async function rejectSlotChange(requestId, staff, { responseNote } = {}) {
  assertCanBuildDrafts(staff);
  const note = parseResponseNote(responseNote);

  return inTransaction(async (session) => {
    const { request } = await loadRequestContext(requestId, staff, session);
    if (request.status !== E.SLOT_CHANGE_STATUS.PENDING) throw httpError(409, 'Only a pending slot-change request can be decided.');
    await recordDecision(request, E.SLOT_CHANGE_STATUS.REJECTED, { staff, note, at: new Date() }, session);
    await notifyStudent(request, E.SLOT_CHANGE_STATUS.REJECTED, null, note, session);
    await WorkflowService.recomputeForTerm([request.student._id], request.term, session);
    return { id: request._id, status: E.SLOT_CHANGE_STATUS.REJECTED };
  });
}
