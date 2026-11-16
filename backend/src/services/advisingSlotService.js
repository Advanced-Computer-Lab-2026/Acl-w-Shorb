/**
 * Req 75-78 (Package A 2.1): an Advisor or Coordinator manages the lecture / tutorial / lab slots of ONE course
 * in an advising student's DRAFT schedule.
 *
 *   Req 75 listItemSlots():  for every component the course needs, the assigned slot and every other slot of the
 *                            course's offering (any study group) with remaining seats and timetable clashes.
 *   Req 76 / 77 assignSlot(): assign a slot, or change the assigned one.
 *   Req 78 removeSlot():     remove the assigned slot and give its seat back.
 *
 * A draft already holds a seat in each of its slots (Req 22). Every change runs in ONE transaction:
 *   1. clash check against the rest of the schedule (overlapping slots are refused),
 *   2. seatService.adjustSeats(): conditional $inc, so two users can never take the same final seat,
 *   3. a conditional Schedule update that only succeeds if nobody changed this slot in the meantime.
 * Tutorial and lab are independent for advising students (agreed 13 Nov 2026).
 * Req 79 validation is re-run every time the draft is viewed, so missing-slot issues update by themselves.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { Schedule, Section } from '../models/index.js';
import httpError from '../utils/httpError.js';
import { effectiveDeadline } from '../utils/devDeadlines.js';
import { addSeatDeltas, adjustSeats } from './seatService.js';
import { assertCanBuildDrafts } from './advisingDraftService.js';
import { assertBeforeDeadline, assertTermNotEnded } from './termService.js';
import { requiredMeetingCount, sortSections } from './courseOfferingRules.js';
import {
  SLOT_FIELDS, clashesFor, comparisonSlot, otherScheduleBlocks, slotName,
} from './slotComparison.js';

const COMPONENTS = E.values(E.COMPONENT_TYPES);
const TYPE_LABELS = { lecture: 'lecture', tutorial: 'tutorial', lab: 'lab' };
const idOf = (value) => String(value?._id ?? value ?? '');

// ---------- pure helpers (no database) ----------

/** Why this draft's slots cannot be changed right now (null when they can). `now` is injectable for tests. */
export function editProblem(schedule, now = new Date()) {
  if (schedule.state === E.SCHEDULE_STATES.PROCESSED) {
    return 'This schedule has been processed. Reopen it with a reason before changing its slots.';
  }
  if (schedule.state === E.SCHEDULE_STATES.READY_FOR_REVIEW) {
    return 'This schedule is ready for student review, so its slots can only change through a slot-change request.';
  }
  if (schedule.student?.enrollmentStatus === E.ENROLLMENT_STATUS.INACTIVE) {
    return `${schedule.student.fullName} is not actively enrolled, so the schedule cannot be changed.`;
  }
  const term = schedule.term;
  if (term && now > term.termEnd) return `${term.name} has already ended.`;
  // effectiveDeadline: the stored deadline, unless DEV_DEADLINES_OPEN keeps advising open (development only).
  if (term && now > effectiveDeadline(term, E.TERM_DEADLINES.ADVISING)) return `The advising deadline for ${term.name} has passed.`;
  return null;
}

/** Components the course needs (from its contact hours), plus any component that is assigned anyway. */
export function itemComponents(item) {
  return COMPONENTS.filter((type) => requiredMeetingCount(item.course, type) > 0 || item.sections?.[type]);
}

function assertComponentType(type) {
  if (!COMPONENTS.includes(type)) throw httpError(400, `Slot type must be one of: ${COMPONENTS.join(', ')}.`);
}

// ---------- database ----------

/**
 * Loads an advising schedule with everything the slot rules need and finds the course item.
 * Sections are populated (meetings, seats), the course with its contact hours, the student and the term.
 */
async function loadItem(scheduleId, itemId, session = null) {
  if (!mongoose.isValidObjectId(scheduleId)) throw httpError(400, 'Invalid schedule ID.');
  if (!mongoose.isValidObjectId(itemId)) throw httpError(400, 'Invalid course ID in this schedule.');
  const options = session ? { session } : undefined;
  const schedule = await Schedule.findById(scheduleId, null, options)
    .populate({ path: COMPONENTS.map((type) => `items.sections.${type}`).join(' '), select: SLOT_FIELDS, options })
    .populate({ path: 'items.course', select: 'code name contactHours', options })
    .populate({ path: 'student', select: 'fullName studentId studentType enrollmentStatus', options })
    .populate({ path: 'term', select: 'name termEnd advisingDeadline timezone', options });
  if (!schedule) throw httpError(404, 'Schedule not found.');
  if (schedule.kind !== E.SCHEDULE_KINDS.ADVISING || schedule.student?.studentType !== E.STUDENT_TYPES.ADVISING) {
    throw httpError(409, 'Slots can only be managed on an advising-student schedule.');
  }
  const item = schedule.items.id(itemId);
  if (!item || item.state === E.SCHEDULE_ITEM_STATES.REVOKED) throw httpError(404, 'This course is not in the schedule.');
  return { schedule, item };
}

/**
 * Same checks as every draft change (Req 62-74): draft state, enrolment, then term not ended and advising
 * deadline (through termService, so the messages match the other draft actions).
 */
function assertEditable(schedule) {
  const problem = editProblem(schedule);
  if (!problem) return;
  const isActiveDraft = schedule.state === E.SCHEDULE_STATES.DRAFT
    && schedule.student?.enrollmentStatus !== E.ENROLLMENT_STATUS.INACTIVE;
  if (isActiveDraft && schedule.term) {
    assertTermNotEnded(schedule.term);
    assertBeforeDeadline(schedule.term, E.TERM_DEADLINES.ADVISING);
  }
  throw httpError(409, problem);
}

/** Req 75: the slots of one course in the draft, grouped by component. */
export async function listItemSlots(scheduleId, itemId, staff) {
  assertCanBuildDrafts(staff);
  const { schedule, item } = await loadItem(scheduleId, itemId);
  const types = itemComponents(item);
  const sections = types.length ? sortSections(await Section.find({ offering: item.offering, type: { $in: types } })
    .select(SLOT_FIELDS).lean()) : [];

  return {
    scheduleId: schedule._id,
    itemId: item._id,
    courseCode: item.courseCode,
    courseName: item.course?.name ?? null,
    editable: !editProblem(schedule),
    problem: editProblem(schedule),
    components: types.map((type) => {
      const blocks = otherScheduleBlocks(schedule, item._id, type);
      const assignedId = idOf(item.sections?.[type]);
      const ofType = sections.filter((s) => s.type === type);
      const assigned = ofType.find((s) => idOf(s._id) === assignedId) || item.sections?.[type] || null;
      return {
        type,
        requiredMeetings: requiredMeetingCount(item.course, type),
        assigned: assigned ? comparisonSlot(assigned, blocks) : null,
        alternatives: ofType.filter((s) => idOf(s._id) !== assignedId).map((s) => comparisonSlot(s, blocks)),
      };
    }),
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

/**
 * Sets item.sections[type] from `fromId` to `toId` (either may be null) only if the item still holds `fromId`
 * and the schedule is still a draft. Throws 409 when someone changed it in the meantime.
 */
async function writeSlot(schedule, item, type, fromId, toId, session) {
  const { modifiedCount } = await Schedule.updateOne(
    {
      _id: schedule._id,
      state: E.SCHEDULE_STATES.DRAFT,
      items: { $elemMatch: { _id: item._id, [`sections.${type}`]: fromId ?? null } },
    },
    { $set: { [`items.$.sections.${type}`]: toId ?? null } },
    { session },
  );
  if (!modifiedCount) throw httpError(409, 'Someone else changed this schedule at the same time. Reload it and try again.');
}

/** Req 76 (assign) and Req 77 (change): put `sectionId` in the course's `type` slot. */
export async function assignSlot(scheduleId, itemId, type, sectionId, staff) {
  assertCanBuildDrafts(staff);
  assertComponentType(type);
  if (!mongoose.isValidObjectId(sectionId)) throw httpError(400, `Select the ${TYPE_LABELS[type]} slot to assign.`);

  const action = await inTransaction(async (session) => {
    const { schedule, item } = await loadItem(scheduleId, itemId, session);
    assertEditable(schedule);
    if (!requiredMeetingCount(item.course, type)) throw httpError(400, `${item.courseCode} has no ${TYPE_LABELS[type]} hours.`);

    const currentId = item.sections?.[type] ? idOf(item.sections[type]) : null;
    if (currentId === String(sectionId)) throw httpError(400, `This ${TYPE_LABELS[type]} slot is already assigned.`);
    const section = await Section.findOne({ _id: sectionId, offering: item.offering, type })
      .select(SLOT_FIELDS).session(session);
    if (!section) throw httpError(400, `Choose a ${TYPE_LABELS[type]} slot of ${item.courseCode}.`);

    // Overlapping slots are refused (checked against the schedule as it is now).
    const [clash] = clashesFor(section, otherScheduleBlocks(schedule, item._id, type));
    if (clash) throw httpError(409, `${slotName(item.courseCode, section)} clashes with ${clash.with} on ${clash.when}. Choose another slot.`);

    // Takes the new seat (409 when none is left) and gives the old one back.
    await adjustSeats(addSeatDeltas(new Map(), currentId ? [currentId] : [], [String(section._id)]), session);
    await writeSlot(schedule, item, type, item.sections?.[type]?._id ?? null, section._id, session);
    return currentId ? 'changed' : 'assigned';
  });
  return { action, ...(await listItemSlots(scheduleId, itemId, staff)) };
}

/** Req 78: remove the course's `type` slot and release its seat. */
export async function removeSlot(scheduleId, itemId, type, staff) {
  assertCanBuildDrafts(staff);
  assertComponentType(type);

  await inTransaction(async (session) => {
    const { schedule, item } = await loadItem(scheduleId, itemId, session);
    assertEditable(schedule);
    const current = item.sections?.[type];
    if (!current) throw httpError(409, `No ${TYPE_LABELS[type]} slot is assigned to ${item.courseCode}.`);
    await adjustSeats(addSeatDeltas(new Map(), [idOf(current)], []), session);
    await writeSlot(schedule, item, type, current._id ?? current, null, session);
  });
  return { action: 'removed', ...(await listItemSlots(scheduleId, itemId, staff)) };
}
