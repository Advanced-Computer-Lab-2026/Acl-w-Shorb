/**
 * The courses students already passed (CourseAttempt, result 'passed'), so a course passed in summer is not taken
 * again: summer registration does not offer it, and a normal student's group schedule leaves it out
 * (services/scheduleAssignmentService.js).
 */
import * as E from '../constants/index.js';
import { AcademicTerm, CourseAttempt } from '../models/index.js';

/** Set of the course ids one student passed. */
export async function passedCourseIds(studentId, session = null) {
  const ids = await CourseAttempt.distinct('course', { student: studentId, result: E.ATTEMPT_RESULTS.PASSED }).session(session);
  return new Set(ids.map(String));
}

/**
 * Map of student id -> Set of the course ids they passed in another term than `termId`. A pass in that term itself is
 * the result of the schedule being built, so it never takes the course out of it.
 */
export async function passedOutsideTerm(studentIds, termId, session = null) {
  const term = await AcademicTerm.findById(termId).select('academicYear season').session(session).lean();
  const attempts = await CourseAttempt.find({
    student: { $in: studentIds },
    result: E.ATTEMPT_RESULTS.PASSED,
    ...(term ? { $nor: [{ academicYear: term.academicYear, season: term.season }] } : {}),
  }).select('student course').session(session).lean();
  const passed = new Map(studentIds.map((id) => [String(id), new Set()]));
  attempts.forEach((a) => passed.get(String(a.student)).add(String(a.course)));
  return passed;
}
