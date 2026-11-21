import * as E from '../constants/index.js';
import { ExtraHoursRequest, Schedule, ScheduleActivity, SlotChangeRequest } from '../models/index.js';
import { addSeatDeltas, adjustSeats } from './seatService.js';
import { WorkflowService } from './workflowService.js';
import { notify } from './notificationService.js';

const isLinked = (item) => item.source === E.SCHEDULE_ITEM_SOURCES.EXTRA_HOURS
  && item.extraHoursRequest && item.state !== E.SCHEDULE_ITEM_STATES.REVOKED;

async function revokeItems(schedule, requests, actor, reason, at, session) {
  const byId = new Map(requests.map((request) => [String(request._id), request]));
  const items = schedule.items.filter((item) => isLinked(item) && byId.has(String(item.extraHoursRequest)));
  if (!items.length) return false;

  const activeRequests = new Set(items.filter((item) => item.state === E.SCHEDULE_ITEM_STATES.ACTIVE)
    .map((item) => String(item.extraHoursRequest)));
  const hours = [...activeRequests].reduce((total, id) => total + byId.get(id).requestedHours, 0);
  const sections = items.flatMap((item) => E.values(E.COMPONENT_TYPES).map((type) => item.sections?.[type]));
  await adjustSeats(addSeatDeltas(new Map(), sections), session);
  for (const item of items) {
    item.state = E.SCHEDULE_ITEM_STATES.REVOKED;
    item.sections = { lecture: null, tutorial: null, lab: null };
  }
  schedule.credit.approvedExtraHours = Math.max(0, (schedule.credit.approvedExtraHours || 0) - hours);
  schedule.validation = { isComplete: false, issues: [] };
  await schedule.save({ session });

  const note = 'Closed because the extra-hours course was revoked.';
  const pendingFilter = { schedule: schedule._id, scheduleItem: { $in: items.map((item) => item._id) }, status: E.SLOT_CHANGE_STATUS.PENDING };
  const pending = await SlotChangeRequest.find(pendingFilter).select('_id student courseCode').session(session).lean();
  const { modifiedCount } = await SlotChangeRequest.updateMany(
    pendingFilter,
    {
      $set: { status: E.SLOT_CHANGE_STATUS.REJECTED, reviewedBy: actor, reviewedAt: at, responseNote: note },
      $push: { history: { from: E.SLOT_CHANGE_STATUS.PENDING, to: E.SLOT_CHANGE_STATUS.REJECTED, by: actor, at, note } },
    },
    { session },
  );
  for (const request of pending) {
    await notify(E.NOTIFICATION_TYPES.SLOT_CHANGE_DECIDED, {
      studentId: request.student, entity: { kind: 'SlotChangeRequest', id: request._id },
      title: `Slot change rejected: ${request.courseCode}`,
      message: `Your slot-change request for ${request.courseCode} was rejected automatically. ${note}`,
    }, { session });
  }
  await ScheduleActivity.create([{
    student: schedule.student,
    studentId: schedule.studentId,
    studentName: requests[0].studentSnapshot?.fullName,
    schedule: schedule._id,
    term: schedule.term,
    scheduleRevision: schedule.revision,
    action: E.SCHEDULE_ACTIVITY_ACTIONS.EXTRA_HOURS_REVOKED,
    actor,
    reason,
    details: { extraHoursRequests: [...byId.keys()], courseCodes: items.map((item) => item.courseCode), creditHours: hours },
    at,
  }], { session });
  return modifiedCount > 0;
}

export async function revokeUnprocessedExtraHours(request, actor, reason, at, session) {
  const schedules = await Schedule.find({
    student: request.student,
    term: request.term,
    kind: E.SCHEDULE_KINDS.ADVISING,
    items: { $elemMatch: { extraHoursRequest: request._id, state: { $ne: E.SCHEDULE_ITEM_STATES.REVOKED } } },
  }).session(session);
  let closedSlotChanges = false;
  for (const schedule of schedules) {
    if (schedule.state === E.SCHEDULE_STATES.PROCESSED) {
      // Serialize with reopening so it always sees the latest reversal state.
      await Schedule.updateOne({ _id: schedule._id }, { $inc: { __v: 1 } }, { session, timestamps: false });
    } else {
      closedSlotChanges = await revokeItems(schedule, [request], actor, reason, at, session) || closedSlotChanges;
    }
  }
  if (closedSlotChanges) await WorkflowService.recomputeForTerm([request.student], request.term, session);
}

export async function revokeReversedExtraHoursOnReopen(schedule, actor, at, session) {
  const ids = schedule.items.filter(isLinked).map((item) => item.extraHoursRequest);
  if (!ids.length) return;
  const reversed = await ExtraHoursRequest.find({
    _id: { $in: ids }, student: schedule.student, term: schedule.term, revokedAt: { $ne: null },
  }).session(session);
  await revokeItems(schedule, reversed, actor, 'Extra hours were reversed before the schedule reopened.', at, session);
}
