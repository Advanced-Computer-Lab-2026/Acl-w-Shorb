/**
 * Sprint 3 B1 (Bachleor.md): who takes part in a bachelor cycle, and which term a new cycle is for.
 *   Normal students:   active, enrolled, CS or DMET, currentSemester 7 (semester 8 in the cycle's term).
 *   Advising students: only once their Advisor added the bachelor project for the cycle's term (R60): a
 *                      registration for that term, or a live bachelor_project item in that term's advising schedule.
 * Checked again on every action and when topics are assigned (B7), so a student who lost eligibility drops out.
 */
import * as E from '../constants/index.js';
import { AcademicTerm, Schedule, Student } from '../models/index.js';
import { cycleTermId } from './bachelorRules.js';

export const NORMAL_BACHELOR_SEMESTER = 7;

const ACTIVE_STUDENT = { accountStatus: E.ACCOUNT_STATUS.ACTIVE, enrollmentStatus: E.ENROLLMENT_STATUS.ACTIVE };
const STUDENT_FIELDS = 'studentId fullName email major currentSemester studentType gpa completedCreditHours assignedAdvisor';

/** B1: a cycle is always for the next Winter / Spring term after the current one (Summer is skipped). null when none. */
export async function nextBachelorTerm() {
  const current = await AcademicTerm.findOne({ isCurrent: true }).lean();
  if (!current) return null;
  return AcademicTerm.findOne({
    season: { $in: [E.SEASONS.WINTER, E.SEASONS.SPRING] },
    termStart: { $gt: current.termStart },
  }).sort({ termStart: 1 }).lean();
}

const normalFilter = () => ({
  ...ACTIVE_STUDENT,
  studentType: E.STUDENT_TYPES.NORMAL,
  major: { $in: E.BACHELOR_MAJORS },
  currentSemester: NORMAL_BACHELOR_SEMESTER,
});

/** Ids of advising students whose bachelor project is in the term's advising schedule (not revoked). */
const projectScheduleStudents = (termId, session = null) => Schedule.distinct('student', {
  term: termId,
  kind: E.SCHEDULE_KINDS.ADVISING,
  items: { $elemMatch: { source: E.SCHEDULE_ITEM_SOURCES.BACHELOR_PROJECT, state: { $ne: E.SCHEDULE_ITEM_STATES.REVOKED } } },
}).session(session);

const advisingFilter = (termId, scheduledIds) => ({
  ...ACTIVE_STUDENT,
  studentType: E.STUDENT_TYPES.ADVISING,
  major: { $in: E.BACHELOR_MAJORS },
  $or: [{ 'bachelorProjectRegistration.term': termId }, { _id: { $in: scheduledIds } }],
});

/** Every eligible student of the cycle: { normal: [...], advising: [...] } (lean, sorted by student ID). */
export async function eligibleStudents(cycle, { select = STUDENT_FIELDS, session = null } = {}) {
  const termId = cycleTermId(cycle);
  const scheduled = await projectScheduleStudents(termId, session);
  // One query at a time: a transaction's session doesn't run operations in parallel.
  const normal = await Student.find(normalFilter()).select(select).sort({ studentId: 1 }).session(session).lean();
  const advising = await Student.find(advisingFilter(termId, scheduled)).select(select).sort({ studentId: 1 }).session(session).lean();
  return { normal, advising };
}

/** How many students take part: { normal, advising, total }. */
export async function eligibleCounts(cycle) {
  const termId = cycleTermId(cycle);
  const scheduled = await projectScheduleStudents(termId);
  const [normal, advising] = await Promise.all([
    Student.countDocuments(normalFilter()),
    Student.countDocuments(advisingFilter(termId, scheduled)),
  ]);
  return { normal, advising, total: normal + advising };
}

/**
 * One student's eligibility for a cycle: { eligible, reason }. `reason` explains a refusal in words a student
 * understands (shown on their bachelor page).
 */
export async function studentEligibility(student, cycle) {
  if (student.accountStatus !== E.ACCOUNT_STATUS.ACTIVE || student.enrollmentStatus === E.ENROLLMENT_STATUS.INACTIVE) {
    return { eligible: false, reason: 'Your account is not active.' };
  }
  if (!E.BACHELOR_MAJORS.includes(student.major)) {
    return { eligible: false, reason: 'Only CS and DMET students take the bachelor project.' };
  }
  if (student.studentType === E.STUDENT_TYPES.NORMAL) {
    return student.currentSemester === NORMAL_BACHELOR_SEMESTER
      ? { eligible: true, reason: null }
      : { eligible: false, reason: `Bachelor topics are chosen in semester ${NORMAL_BACHELOR_SEMESTER}, for the bachelor project in semester 8.` };
  }
  // The cycle's term may be populated (student routes) or an id: always compare ids.
  const termId = cycleTermId(cycle);
  const registered = student.bachelorProjectRegistration && String(student.bachelorProjectRegistration.term) === String(termId);
  if (registered) return { eligible: true, reason: null };
  const scheduled = await projectScheduleStudents(termId);
  return scheduled.some((id) => String(id) === String(student._id))
    ? { eligible: true, reason: null }
    : { eligible: false, reason: 'Your Advisor has not added the bachelor project to your plan for this term yet.' };
}
