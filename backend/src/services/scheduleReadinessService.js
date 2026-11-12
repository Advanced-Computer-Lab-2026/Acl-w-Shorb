/** Req 80: publish a completed advising draft for the student's review. */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { Schedule, ScheduleActivity } from '../models/index.js';
import httpError from '../utils/httpError.js';
import personSnapshot from '../utils/personSnapshot.js';
import { WorkflowService } from './workflowService.js';

const idOf = (value) => value?._id || value;

const issueMessage = (issue) => issue?.message || 'A blocking schedule validation issue remains.';

/**
 * Re-checks the completion facts Req 80 can verify from the current Schedule document.
 * Broader rules (mandatory courses, prerequisites, capacity, clashes, and credit hours) come from
 * the last Req 79 validation result stored on the schedule.
 */
export function readinessProblems(schedule) {
  const validation = schedule?.validation;
  const problems = [];

  if (!validation?.checkedAt) {
    problems.push('Validate the schedule before marking it ready for student review.');
  }

  const blockingIssues = (validation?.issues || []).filter((issue) => issue.blocking !== false);
  problems.push(...blockingIssues.map(issueMessage));

  if (validation?.checkedAt && !validation?.isComplete && blockingIssues.length === 0) {
    problems.push('The latest validation does not mark this schedule as complete.');
  }

  const items = (schedule?.items || []).filter((item) => item.state !== E.SCHEDULE_ITEM_STATES.REVOKED);
  if (!items.length) problems.push('Assign the required courses before marking this schedule ready.');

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

export async function markReadyForStudentReview(scheduleId, staff) {
  if (!mongoose.isValidObjectId(scheduleId)) throw httpError(400, 'Invalid schedule ID.');

  const session = await mongoose.startSession();
  let response;

  try {
    await session.withTransaction(async () => {
      const schedule = await Schedule.findById(scheduleId, null, { session })
        .populate({ path: 'student', select: 'fullName studentId studentType', options: { session } })
        .populate({ path: 'items.course', select: 'code requiredComponents', options: { session } });

      if (!schedule) throw httpError(404, 'Schedule not found.');
      if (schedule.kind !== E.SCHEDULE_KINDS.ADVISING || schedule.student?.studentType !== E.STUDENT_TYPES.ADVISING) {
        throw httpError(409, 'Only an advising-student schedule can be marked ready for student review.');
      }
      if (schedule.state !== E.SCHEDULE_STATES.DRAFT) {
        throw httpError(409, schedule.state === E.SCHEDULE_STATES.READY_FOR_REVIEW
          ? 'This schedule is already ready for student review.'
          : 'Only a draft schedule can be marked ready for student review.');
      }

      const problems = readinessProblems(schedule);
      if (problems.length) {
        throw httpError(409, 'Complete and validate the schedule before marking it ready for student review.', problems);
      }

      const now = new Date();
      const actor = personSnapshot(staff);
      schedule.state = E.SCHEDULE_STATES.READY_FOR_REVIEW;
      schedule.readyForReviewAt = now;
      schedule.readyForReviewBy = actor;
      await schedule.save({ session });

      await ScheduleActivity.create([{
        student: idOf(schedule.student),
        studentId: schedule.studentId,
        studentName: schedule.student?.fullName,
        schedule: schedule._id,
        term: schedule.term,
        scheduleRevision: schedule.revision,
        action: E.SCHEDULE_ACTIVITY_ACTIONS.READY_FOR_REVIEW,
        actor,
        at: now,
      }], { session });

      await WorkflowService.recomputeForTerm([idOf(schedule.student)], schedule.term, session);
      response = {
        scheduleId: schedule._id,
        state: schedule.state,
        readyForReviewAt: schedule.readyForReviewAt,
      };
    });
  } finally {
    await session.endSession();
  }

  return response;
}
