import * as E from '../constants/index.js';
import { Student } from '../models/User.js';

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
  async markSlotChangePending(studentId, termId, at = new Date()) {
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
    );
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
