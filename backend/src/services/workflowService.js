import * as E from '../constants/index.js';
import { Student } from '../models/User.js';
import {
  AcademicTerm, MandatoryCourseRemovalRequest, Schedule, SlotChangeRequest, SwapRequest,
} from '../models/index.js';

/**
 * A student's workflow for one term, derived from what exists in that term (Req 6, same rules as the seed):
 *   normal:   open swap request > latest completed / withdrawn / expired swap > schedule assigned > no schedule yet
 *   advising: pending slot change > pending mandatory-course removal (Req 64: Pending Approval) >
 *             schedule state (draft, reopened draft, ready for review, processed) > not started
 *   schedule = the student's latest schedule in the term (or null); swaps = the term's swap requests they
 *   submitted or completed; pendingSlotChange = true when they have a pending slot-change request;
 *   pendingRemoval = true when a mandatory-course removal request for the term awaits the Coordinator.
 */
export function deriveWorkflow(student, termId, {
  schedule = null, swaps = [], pendingSlotChange = false, pendingRemoval = false,
} = {}, now = new Date()) {
  const workflow = (status, blockingStep = null, pendingRequestTypes = []) => ({
    term: termId, status, blockingStep, pendingRequestTypes, updatedAt: now,
  });

  if (student.studentType === E.STUDENT_TYPES.NORMAL) {
    const mine = String(student._id);
    if (swaps.some((s) => s.status === E.SWAP_STATUS.OPEN && String(s.requester) === mine
      && (!s.expiresAt || new Date(s.expiresAt) > now))) {
      return workflow(E.WORKFLOW_STATUS.SWAP_REQUEST_OPEN, E.BLOCKING_STEPS.SWAP_PARTNER, [E.PENDING_REQUEST_TYPES.SWAP]);
    }
    const actionAt = (s) => new Date(s.completedAt || s.withdrawnAt || s.expiredAt || s.createdAt || 0);
    const latest = swaps.filter((s) => [E.SWAP_STATUS.COMPLETED, E.SWAP_STATUS.WITHDRAWN, E.SWAP_STATUS.EXPIRED].includes(s.status))
      .sort((a, b) => actionAt(b) - actionAt(a))[0];
    if (latest?.status === E.SWAP_STATUS.COMPLETED) return workflow(E.WORKFLOW_STATUS.SWAP_COMPLETED);
    if (latest?.status === E.SWAP_STATUS.WITHDRAWN) return workflow(E.WORKFLOW_STATUS.SWAP_WITHDRAWN);
    // Only the requester's own request expires; a completer is never affected by it.
    if (latest?.status === E.SWAP_STATUS.EXPIRED && String(latest.requester) === mine) return workflow(E.WORKFLOW_STATUS.SWAP_EXPIRED);
    return schedule ? workflow(E.WORKFLOW_STATUS.SCHEDULE_ASSIGNED) : workflow(null);
  }

  // Req 64, 69: a removal awaiting the Coordinator is a required approval (same rule as the R122
  // dashboard). It can be requested before the draft exists, but never on a processed schedule.
  const removalPending = () => workflow(
    E.WORKFLOW_STATUS.PENDING_APPROVAL, E.BLOCKING_STEPS.MANDATORY_REMOVAL_DECISION, [E.PENDING_REQUEST_TYPES.MANDATORY_REMOVAL],
  );
  if (!schedule) return pendingRemoval ? removalPending() : workflow(E.WORKFLOW_STATUS.NOT_STARTED, E.BLOCKING_STEPS.BUILD_DRAFT);
  if (pendingSlotChange) {
    return workflow(E.WORKFLOW_STATUS.CHANGE_REQUEST_PENDING, E.BLOCKING_STEPS.SLOT_CHANGE_DECISION, [E.PENDING_REQUEST_TYPES.SLOT_CHANGE]);
  }
  if (schedule.state === E.SCHEDULE_STATES.PROCESSED) return workflow(E.WORKFLOW_STATUS.PROCESSED);
  if (pendingRemoval) return removalPending();
  if (schedule.state === E.SCHEDULE_STATES.READY_FOR_REVIEW) {
    return workflow(E.WORKFLOW_STATUS.READY_FOR_STUDENT_REVIEW, E.BLOCKING_STEPS.STUDENT_REVIEW);
  }
  // A reopened schedule goes back to a draft (Req 82); lastReopenedAt tells it apart from a first draft.
  return workflow(schedule.lastReopenedAt ? E.WORKFLOW_STATUS.REOPENED : E.WORKFLOW_STATUS.DRAFT, E.BLOCKING_STEPS.BUILD_DRAFT);
}

/**
 * WorkflowService handles the system-derived state of a student's scheduling process.
 * According to Req 6, statuses are calculated from completed actions and not manually overwritten.
 */
export const WorkflowService = {
  /**
   * Calculates the current workflow status and blocking step for a student.
   * @param {Student} student - The student document.
   * @returns {Object} { status: string, blockingStep: string }
   */
  calculateStatus(student) {
    const { studentType, workflow } = student;

    // 1. Handle Normal Students
    if (studentType === E.STUDENT_TYPES.NORMAL) {
      return this._calculateNormalStatus(student);
    }

    // 2. Handle Advising Students
    if (studentType === E.STUDENT_TYPES.ADVISING) {
      return this._calculateAdvisingStatus(student);
    }

    return {
      status: null,
      blockingStep: null,
    };
  },

  _calculateNormalStatus(student) {
    // Req 6: Schedule Assigned only once a standard group was actually assigned (that action stores it).
    // A normal student who was never placed in a group has no status yet ("No schedule yet" in the UI).
    const currentStatus = student.workflow?.status || null;
    const currentBlocking = student.workflow?.blockingStep || null;

    return {
      status: currentStatus,
      blockingStep: currentBlocking,
    };
  },

  _calculateAdvisingStatus(student) {
    const { workflow } = student;

    if (!workflow || !workflow.status) {
      return {
        status: E.WORKFLOW_STATUS.NOT_STARTED,
        blockingStep: E.BLOCKING_STEPS.BUILD_DRAFT,
      };
    }

    return {
      status: workflow.status,
      blockingStep: workflow.blockingStep,
    };
  },

  /**
   * Req 6, 40, 50, 52: a submitted slot-change request moves the advising student to Change Request Pending,
   * waiting on the slot-change decision (the same derivation the seed uses). One atomic update, so the
   * advising-student list shows the new status, blocking step and last update, and the
   * "Pending request: Slot change" filter finds the student.
   */
  async markSlotChangePending(studentId, termId, at = new Date(), session = null) {
    await Student.updateOne(
      { _id: studentId, studentType: E.STUDENT_TYPES.ADVISING },
      {
        $set: {
          'workflow.term': termId,
          'workflow.status': E.WORKFLOW_STATUS.CHANGE_REQUEST_PENDING,
          'workflow.blockingStep': E.BLOCKING_STEPS.SLOT_CHANGE_DECISION,
          'workflow.updatedAt': at,
        },
        $addToSet: { 'workflow.pendingRequestTypes': E.PENDING_REQUEST_TYPES.SLOT_CHANGE },
      },
      { session },
    );
  },

  /**
   * Req 16/17 "mark as current": Student.workflow describes the CURRENT term, so when another term becomes
   * current every student whose workflow belongs to an older term is moved to the new one, derived from
   * what already exists there (e.g. students assigned to the new term's templates in advance).
   * Students already on this term keep their workflow. Runs inside the caller's transaction.
   * Returns how many students were updated.
   */
  async moveToTerm(termId, session = null) {
    const students = await Student.find({ 'workflow.term': { $ne: termId } }).select('studentType').session(session).lean();
    if (!students.length) return 0;
    await this._writeDerived(students, termId, session);
    return students.length;
  },

  /**
   * Req 6, 122: re-derives these students' workflow for the term after an action changed it (e.g. a swap
   * was completed, withdrawn or expired). Student.workflow describes the CURRENT term only, so nothing is
   * written for another term. Runs inside the caller's transaction when a session is given.
   * Returns how many students were updated.
   */
  async recomputeForTerm(studentIds, termId, session = null) {
    const ids = [...new Set((studentIds || []).filter(Boolean).map(String))];
    if (!ids.length) return 0;
    const term = await AcademicTerm.findById(termId).select('isCurrent').session(session).lean();
    if (!term?.isCurrent) return 0;
    const students = await Student.find({ _id: { $in: ids } }).select('studentType').session(session).lean();
    await this._writeDerived(students, termId, session);
    return students.length;
  },

  /** Derives and saves the workflow of each student for the term from its schedules, swaps and slot changes. */
  async _writeDerived(students, termId, session) {
    const ids = students.map((s) => s._id);
    const [schedules, swaps, slotChanges, removals] = await Promise.all([
      Schedule.find({ term: termId, student: { $in: ids } }).select('student state lastReopenedAt updatedAt')
        .sort({ updatedAt: -1 }).session(session).lean(),
      SwapRequest.find({ term: termId, $or: [{ requester: { $in: ids } }, { completedBy: { $in: ids } }] })
        .select('requester completedBy status createdAt completedAt withdrawnAt expiredAt expiresAt').session(session).lean(),
      SlotChangeRequest.find({ term: termId, student: { $in: ids }, status: E.SLOT_CHANGE_STATUS.PENDING })
        .select('student').session(session).lean(),
      MandatoryCourseRemovalRequest.find({ term: termId, student: { $in: ids }, 'decision.status': E.DECISION_STATUS.PENDING })
        .select('student').session(session).lean(),
    ]);
    const latestSchedule = new Map();
    schedules.forEach((s) => { if (!latestSchedule.has(String(s.student))) latestSchedule.set(String(s.student), s); });
    const pending = new Set(slotChanges.map((r) => String(r.student)));
    const pendingRemovals = new Set(removals.map((r) => String(r.student)));

    const now = new Date();
    await Student.bulkWrite(students.map((student) => {
      const id = String(student._id);
      const workflow = deriveWorkflow(student, termId, {
        schedule: latestSchedule.get(id) || null,
        swaps: swaps.filter((s) => String(s.requester) === id || String(s.completedBy) === id),
        pendingSlotChange: pending.has(id),
        pendingRemoval: pendingRemovals.has(id),
      }, now);
      return { updateOne: { filter: { _id: student._id }, update: { $set: { workflow } } } };
    }), { session });
  },

  /**
   * Updates the cached workflow state on the student document.
   * This should be called after any action that changes the student's state.
   */
  async recompute(studentId) {
    const student = await Student.findById(studentId);
    if (!student) throw new Error('Student not found');

    const { status, blockingStep } = this.calculateStatus(student);

    student.workflow.status = status;
    student.workflow.blockingStep = blockingStep;
    student.workflow.updatedAt = new Date();

    await student.save();
    return student;
  },
};
