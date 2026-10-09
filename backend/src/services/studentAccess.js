import { ROLES, STUDENT_TYPES } from '../constants/index.js';
import httpError from '../utils/httpError.js';

export function studentDirectoryFilter(user, requestedType) {
  if (![ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMINISTRATOR].includes(user.role)) {
    throw httpError(403, 'You do not have access to the student directory.');
  }
  if (user.role === ROLES.ADVISOR) return { studentType: STUDENT_TYPES.ADVISING };
  return requestedType ? { studentType: requestedType } : {};
}

export function assertStudentDirectoryAccess(user, student) {
  const scope = studentDirectoryFilter(user);
  if (scope.studentType && student.studentType !== scope.studentType) {
    throw httpError(403, 'Advisors can only open advising students in the student directory.');
  }
}

export function assertStudentHistoryAccess(user, student) {
  if (![ROLES.ADVISOR, ROLES.COORDINATOR].includes(user.role)
    || student.studentType !== STUDENT_TYPES.ADVISING) {
    throw httpError(403, 'Academic history is available to advisors and coordinators for advising students.');
  }
}
