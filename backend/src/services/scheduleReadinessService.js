/** Req 80: publish a completed advising draft for the student's review. */
import mongoose from 'mongoose';
import { notify } from './notificationService.js';
import * as E from '../constants/index.js';
import { Schedule, ScheduleActivity } from '../models/index.js';
import httpError from '../utils/httpError.js';
import personSnapshot from '../utils/personSnapshot.js';
import { WorkflowService } from './workflowService.js';
import { assertCanBuildDrafts } from './advisingDraftService.js';
import { checkCompleteness, populateForValidation } from './scheduleValidationService.js';
import { assertBeforeDeadline, assertTermNotEnded } from './termService.js';

const idOf = (value) => value?._id || value;

export const EMPTY_READY_MESSAGE = 'Assign the required courses before marking this schedule ready.';

export async function markReadyForStudentReview(scheduleId, staff) {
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
        throw httpError(409, 'Only an advising-student schedule can be marked ready for student review.');
      }
      if (schedule.state !== E.SCHEDULE_STATES.DRAFT) {
        throw httpError(409, schedule.state === E.SCHEDULE_STATES.READY_FOR_REVIEW
          ? 'This schedule is already ready for student review.'
          : 'Only a draft schedule can be marked ready for student review.');
      }

      // Req 79/80: validate now; a stored result can be stale or reset by a reopen (Req 82).
      const problems = await checkCompleteness(schedule, { session, emptyMessage: EMPTY_READY_MESSAGE });
      if (problems.length) {
        throw httpError(409, 'Complete and validate the schedule before marking it ready for student review.', problems);
      }

      const now = new Date();
      const actor = personSnapshot(staff);
      schedule.state = E.SCHEDULE_STATES.READY_FOR_REVIEW;
      schedule.readyForReviewAt = now;
      schedule.readyForReviewBy = actor;
      await schedule.save({ session });
      await notify(E.NOTIFICATION_TYPES.SCHEDULE_READY_FOR_REVIEW, {
        studentId: schedule.student, entity: { kind: 'Schedule', id: schedule._id }, occurrence: schedule.revision,
        message: 'Your advising schedule is ready. Review your courses and assigned slots in the system.',
      }, { session });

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

export async function returnScheduleToDraft(scheduleId, staff) {
  assertCanBuildDrafts(staff);
  if (!mongoose.isValidObjectId(scheduleId)) throw httpError(400, 'Invalid schedule ID.');

  try {
    return await mongoose.connection.transaction(async (session) => {
      const schedule = await Schedule.findById(scheduleId, null, { session })
        .populate('student', 'fullName studentType enrollmentStatus')
        .populate('term', 'name termEnd advisingDeadline timezone');
      if (!schedule) throw httpError(404, 'Schedule not found.');
      if (schedule.kind !== E.SCHEDULE_KINDS.ADVISING || schedule.student?.studentType !== E.STUDENT_TYPES.ADVISING
        || schedule.state !== E.SCHEDULE_STATES.READY_FOR_REVIEW) {
        throw httpError(409, 'Only an advising schedule ready for student review can be returned to draft.');
      }
      if (schedule.student.enrollmentStatus === E.ENROLLMENT_STATUS.INACTIVE) {
        throw httpError(409, 'This student is not actively enrolled.');
      }
      if (!schedule.term) throw httpError(409, 'The schedule has no academic term.');
      const at = new Date();
      assertTermNotEnded(schedule.term, at);
      assertBeforeDeadline(schedule.term, E.TERM_DEADLINES.ADVISING, at);

      schedule.state = E.SCHEDULE_STATES.DRAFT;
      schedule.revision += 1; // Republishing needs a new review notification occurrence.
      schedule.readyForReviewAt = undefined;
      schedule.readyForReviewBy = undefined;
      schedule.validation = { isComplete: false, issues: [] };
      await schedule.save({ session });

      await ScheduleActivity.create([{
        student: schedule.student._id, studentId: schedule.studentId, studentName: schedule.student.fullName,
        schedule: schedule._id, term: schedule.term._id, scheduleRevision: schedule.revision,
        action: E.SCHEDULE_ACTIVITY_ACTIONS.RETURNED_TO_DRAFT, actor: personSnapshot(staff), at,
      }], { session });
      await WorkflowService.recomputeForTerm([schedule.student._id], schedule.term._id, session);
      return { scheduleId: schedule._id, state: schedule.state, revision: schedule.revision };
    });
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.student === 1 && error.keyPattern?.term === 1) {
      throw httpError(409, 'This student already has an open draft for this term.');
    }
    throw error;
  }
}
