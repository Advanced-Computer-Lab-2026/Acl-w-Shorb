import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  AcademicTerm, Schedule, ScheduleActivity, Student,
} from '../models/index.js';
import httpError from '../utils/httpError.js';
import personSnapshot from '../utils/personSnapshot.js';
import { assertBeforeDeadline, assertTermNotEnded } from './termService.js';
import { WorkflowService } from './workflowService.js';
import { applyBachelorRegistration, assertCanBuildDrafts } from './advisingDraftService.js';
import { loadPolicy } from './advisingProfileService.js';
import { creditAllowance, isOnProbation } from './advisingRules.js';

function draftResponse(schedule, created) {
  return {
    created,
    schedule: {
      _id: schedule._id,
      student: schedule.student,
      term: schedule.term,
      kind: schedule.kind,
      state: schedule.state,
      revision: schedule.revision,
      createdAt: schedule.createdAt,
      updatedAt: schedule.updatedAt,
    },
  };
}

async function termForStudent(student, session) {
  const termQuery = student.workflow?.term
    ? AcademicTerm.findById(student.workflow.term)
    : AcademicTerm.findOne({ isCurrent: true });
  const term = await (session ? termQuery.session(session) : termQuery);
  if (!term) {
    throw httpError(404, student.workflow?.term
      ? 'The student scheduling term was not found.'
      : 'No current academic term has been set.');
  }
  return term;
}

export async function createOrResumeAdvisingDraft(studentId, staff) {
  assertCanBuildDrafts(staff);
  if (!mongoose.isValidObjectId(studentId)) throw httpError(400, 'Invalid student ID.');

  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      const student = await Student.findById(studentId).session(session);
      if (!student) throw httpError(404, 'Student not found.');
      if (student.studentType !== E.STUDENT_TYPES.ADVISING) {
        throw httpError(403, 'Draft schedules can only be created for advising students.');
      }

      const term = await termForStudent(student, session);
      const scheduleFilter = {
        student: student._id,
        term: term._id,
        kind: E.SCHEDULE_KINDS.ADVISING,
      };
      const draft = await Schedule.findOne({
        ...scheduleFilter,
        state: E.SCHEDULE_STATES.DRAFT,
      }).sort({ updatedAt: -1, createdAt: -1 }).session(session);

      if (draft) {
        result = draftResponse(draft, false);
        return;
      }

      const finalizedSchedule = await Schedule.exists({
        ...scheduleFilter,
        state: { $in: [E.SCHEDULE_STATES.READY_FOR_REVIEW, E.SCHEDULE_STATES.PROCESSED] },
      }).session(session);
      if (finalizedSchedule) {
        throw httpError(409, 'This student already has a schedule requiring an explicit reopen before a new draft can be created.');
      }

      assertTermNotEnded(term);
      assertBeforeDeadline(term, E.TERM_DEADLINES.ADVISING);
      if (student.enrollmentStatus !== E.ENROLLMENT_STATUS.ACTIVE) {
        throw httpError(409, 'A draft schedule cannot be created for a student who is not actively enrolled.');
      }

      const actor = personSnapshot(staff);
      // Req 59: store the system-calculated allowance from the start, so Req 73/79 have a limit to check.
      const policy = await loadPolicy(session);
      const { allowance } = creditAllowance(
        { currentSemester: student.currentSemester, isProbation: isOnProbation(student, policy.probationThreshold) },
        policy,
      );
      const [schedule] = await Schedule.create([{
        student: student._id,
        studentId: student.studentId,
        term: term._id,
        kind: E.SCHEDULE_KINDS.ADVISING,
        state: E.SCHEDULE_STATES.DRAFT,
        credit: { standardAllowance: allowance, approvedExtraHours: 0 },
        createdBy: actor,
      }], { session });

      await ScheduleActivity.create([{
        student: student._id,
        studentId: student.studentId,
        studentName: student.fullName,
        schedule: schedule._id,
        term: term._id,
        scheduleRevision: schedule.revision,
        action: E.SCHEDULE_ACTIVITY_ACTIONS.CREATED,
        actor,
      }], { session });
      await WorkflowService.recomputeForTerm([student._id], term._id, session);

      result = draftResponse(schedule, true);
    });
  } catch (error) {
    if (error.code === 11000) {
      const student = await Student.findById(studentId).select('workflow.term').lean();
      if (!student) throw error;
      const term = await termForStudent(student, null);
      const draft = await Schedule.findOne({
        student: studentId,
        term: term._id,
        kind: E.SCHEDULE_KINDS.ADVISING,
        state: E.SCHEDULE_STATES.DRAFT,
      });
      if (draft) return draftResponse(draft, false);
    }
    throw error;
  } finally {
    await session.endSession();
  }

  // Req 60: a bachelor project registered for this term goes into the new draft straight away. The draft is
  // already created, so a problem here leaves the registration in place (shown on the Bachelor project tab).
  if (result.created) {
    try {
      await applyBachelorRegistration(staff, studentId, result.schedule.term);
    } catch {
      // keep the created draft; the registration stays for the staff to act on
    }
  }
  return result;
}
