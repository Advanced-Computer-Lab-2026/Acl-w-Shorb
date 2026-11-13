/** Req 81: finalize a valid advising schedule after every live blocker is resolved. */
import mongoose from 'mongoose';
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

const idOf = (value) => value?._id || value;
const issueMessage = (issue) => issue?.message || 'A blocking schedule validation issue remains.';

/** Rechecks the completion facts available on the schedule itself. */
export function processingProblems(schedule) {
  const validation = schedule?.validation;
  const problems = [];

  if (!validation?.checkedAt) {
    problems.push('Validate the schedule before processing it.');
  }

  const blockingIssues = (validation?.issues || []).filter((issue) => issue.blocking !== false);
  problems.push(...blockingIssues.map(issueMessage));

  if (validation?.checkedAt && !validation?.isComplete && blockingIssues.length === 0) {
    problems.push('The latest validation does not mark this schedule as complete.');
  }

  const items = (schedule?.items || []).filter((item) => item.state !== E.SCHEDULE_ITEM_STATES.REVOKED);
  if (!items.length) problems.push('Assign the required courses before processing this schedule.');

  for (const item of items) {
    const required = item.course?.requiredComponents || [];
    for (const component of required) {
      if (!item.sections?.[component]) {
        problems.push(`${item.courseCode || item.course?.code || 'A course'} is missing its required ${component} slot.`);
      }
    }
  }

  return [...new Set(problems)];
}

export function liveProcessingProblems({ pendingSlotChange, pendingApproval, unresolvedPaymentChoice }) {
  return [
    ...(pendingSlotChange ? ['Resolve every pending slot-change request before processing this schedule.'] : []),
    ...(pendingApproval ? ['Resolve every required approval before processing this schedule.'] : []),
    ...(unresolvedPaymentChoice ? ['The student must choose how to settle approved extra hours before this schedule can be processed.'] : []),
  ];
}

export async function processAdvisingSchedule(scheduleId, staff) {
  if (!mongoose.isValidObjectId(scheduleId)) throw httpError(400, 'Invalid schedule ID.');

  const session = await mongoose.startSession();
  let response;

  try {
    await session.withTransaction(async () => {
      const schedule = await Schedule.findById(scheduleId, null, { session })
        .populate({ path: 'student', select: 'fullName studentId studentType', options: { session } })
        .populate({ path: 'items.course', select: 'code contactHours', options: { session } });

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
      const [pendingSlotChange, pendingMandatoryRemoval, pendingExtraHours, unresolvedPaymentChoice] = await Promise.all([
        SlotChangeRequest.exists({ schedule: schedule._id, status: E.SLOT_CHANGE_STATUS.PENDING }).session(session),
        MandatoryCourseRemovalRequest.exists({
          student,
          term: schedule.term,
          'decision.status': E.DECISION_STATUS.PENDING,
        }).session(session),
        ExtraHoursRequest.exists({
          student,
          term: schedule.term,
          'decision.status': E.DECISION_STATUS.PENDING,
        }).session(session),
        ExtraHoursRequest.exists({
          student,
          term: schedule.term,
          'settlement.status': E.SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE,
        }).session(session),
      ]);

      const problems = [
        ...processingProblems(schedule),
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
