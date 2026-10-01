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
    // This logic would normally check for a processed schedule and active SwapRequests
    // For now, we use the cached values in the workflow object, but provide a fallback.
    const currentStatus = student.workflow?.status || E.WORKFLOW_STATUS.SCHEDULE_ASSIGNED;
    const currentBlocking = student.workflow?.blockingStep || null;

    return {
      status: currentStatus,
      blockingStep: currentBlocking,
    };
  },

  _calculateAdvisingStatus(student) {
    // Advising pipeline: Not Started -> Draft -> Ready for Review -> Change Request -> Approval -> Payment -> Processed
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
