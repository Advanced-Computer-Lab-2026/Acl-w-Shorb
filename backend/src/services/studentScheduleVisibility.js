import * as E from '../constants/index.js';

// Req 31: students can read only the schedule type and workflow states allowed for their subtype.
export function studentScheduleVisibility(student) {
  if (student?.studentType === E.STUDENT_TYPES.ADVISING) {
    return {
      kind: E.SCHEDULE_KINDS.ADVISING,
      state: { $in: [E.SCHEDULE_STATES.READY_FOR_REVIEW, E.SCHEDULE_STATES.PROCESSED] },
    };
  }

  if (student?.studentType === E.STUDENT_TYPES.NORMAL) {
    return {
      kind: E.SCHEDULE_KINDS.STANDARD,
      state: { $in: [E.SCHEDULE_STATES.PROCESSED] },
    };
  }

  // Unknown or missing types fail closed instead of inheriting either student's visibility.
  return { kind: { $exists: false }, state: { $in: [] } };
}
