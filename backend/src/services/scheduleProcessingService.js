/** Req 81: finalize a valid advising schedule after every live blocker is resolved. */
import mongoose from 'mongoose';
import { notify } from './notificationService.js';
import * as E from '../constants/index.js';
import {
  ExtraHoursRequest,
  MandatoryCourseRemovalRequest,
  Schedule,
  ScheduleActivity,
  SlotChangeRequest,
} from '../models/index.js';
import httpError from '../utils/httpError.js';
import personSnapshot from '../utils/personSnapshot.js';
import { WorkflowService } from './workflowService.js';
import { assertCanBuildDrafts } from './advisingDraftService.js';
import { checkCompleteness, populateForValidation } from './scheduleValidationService.js';
import { unresolvedSettlementFilter } from './extraHoursSettlementRules.js';

const idOf = (value) => value?._id || value;

export const EMPTY_PROCESS_MESSAGE = 'Assign the required courses before processing this schedule.';

export function liveProcessingProblems({ pendingSlotChange, pendingApproval, unresolvedPaymentChoice }) {
  return [
    ...(pendingSlotChange ? ['Resolve every pending slot-change request before processing this schedule.'] : []),
    ...(pendingApproval ? ['Resolve every required approval before processing this schedule.'] : []),
    ...(unresolvedPaymentChoice ? ['The student must settle approved extra hours (choose a payment option, or retry a failed payment) before this schedule can be processed.'] : []),
  ];
}

export async function processAdvisingSchedule(scheduleId, staff) {
  // Advisors must still be in the advising system (Req 11, 12); Coordinators always may.
  assertCanBuildDrafts(staff);
  if (!mongoose.isValidObjectId(scheduleId)) throw httpError(400, 'Invalid schedule ID.');

  const session = await mongoose.startSession();
  let response;

  try {
    await session.withTransaction(async () => {
      const schedule = await populateForValidation(Schedule.findById(scheduleId, null, { session }), session)
        .populate({ path: 'student', select: 'fullName studentId studentType', options: { session } });

      if (!schedule) throw httpError(404, 'Schedule not found.');
      if (schedule.kind !== E.SCHEDULE_KINDS.ADVISING || schedule.student?.studentType !== E.STUDENT_TYPES.ADVISING) {
        throw httpError(409, 'Only an advising-student schedule can be processed.');
      }
      if (schedule.state !== E.SCHEDULE_STATES.READY_FOR_REVIEW) {
        throw httpError(409, schedule.state === E.SCHEDULE_STATES.PROCESSED
          ? 'This schedule has already been processed.'
          : 'Mark the completed schedule Ready for Student Review before processing it.');
      }

      const student = idOf(schedule.student);
      // One query at a time: a transaction's session does not support concurrent operations.
      const pendingSlotChange = await SlotChangeRequest.exists({
        schedule: schedule._id, status: E.SLOT_CHANGE_STATUS.PENDING,
      }).session(session);
      const pendingMandatoryRemoval = await MandatoryCourseRemovalRequest.exists({
        student, term: schedule.term, 'decision.status': E.DECISION_STATUS.PENDING,
      }).session(session);
      const pendingExtraHours = await ExtraHoursRequest.exists({
        student, term: schedule.term, 'decision.status': E.DECISION_STATUS.PENDING,
      }).session(session);
      // R90/R93: a failed or cancelled gateway attempt is still unsettled.
      const unresolvedPaymentChoice = await ExtraHoursRequest.exists({
        student, term: schedule.term, ...unresolvedSettlementFilter(),
      }).session(session);

      // Req 79/81: validate now; a stored result can be stale.
      const problems = [
        ...await checkCompleteness(schedule, { session, emptyMessage: EMPTY_PROCESS_MESSAGE }),
        ...liveProcessingProblems({
          pendingSlotChange: Boolean(pendingSlotChange),
          pendingApproval: Boolean(pendingMandatoryRemoval || pendingExtraHours),
          unresolvedPaymentChoice: Boolean(unresolvedPaymentChoice),
        }),
      ];
      if (problems.length) {
        throw httpError(409, 'Resolve the schedule blockers before processing it.', problems);
      }

      const now = new Date();
      const actor = personSnapshot(staff);
      schedule.state = E.SCHEDULE_STATES.PROCESSED;
      schedule.processedAt = now;
      schedule.processedBy = actor;
      await schedule.save({ session });
      await notify(E.NOTIFICATION_TYPES.SCHEDULE_PROCESSED, {
        studentId: student, entity: { kind: 'Schedule', id: schedule._id }, occurrence: schedule.revision,
        message: 'Your advising schedule has been processed. You can view your finalized schedule in the system.',
      }, { session });

      await ScheduleActivity.create([{
        student,
        studentId: schedule.studentId,
        studentName: schedule.student?.fullName,
        schedule: schedule._id,
        term: schedule.term,
        scheduleRevision: schedule.revision,
        action: E.SCHEDULE_ACTIVITY_ACTIONS.PROCESSED,
        actor,
        at: now,
      }], { session });

      await WorkflowService.recomputeForTerm([student], schedule.term, session);
      response = {
        scheduleId: schedule._id,
        state: schedule.state,
        processedAt: schedule.processedAt,
      };
    });
  } finally {
    await session.endSession();
  }

  return response;
}
