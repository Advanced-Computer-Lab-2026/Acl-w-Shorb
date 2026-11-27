import * as E from '../constants/index.js';
import httpError from '../utils/httpError.js';
import { bachelorCompanionProblems } from './advisingRules.js';

const id = (value) => String(value?._id || value);
const isProjectItem = (item) => item.source === E.SCHEDULE_ITEM_SOURCES.BACHELOR_PROJECT;

/** Req 60: the companion limits from the settings (2 core + 2 humanities by default). */
export function companionLimitsFrom(policy) {
  const maxCore = Number(policy['bachelor.maxCompanionCore'] ?? 2);
  const maxHumanities = Number(policy['bachelor.maxCompanionHuma'] ?? 2);
  return { maxCore, maxHumanities, maxTotal: maxCore + maxHumanities };
}

/**
 * Req 60 (TA, 2026-11-20): the schedule's other courses that are taken with the bachelor project but are not
 * covered by extra hours yet (e.g. mandatory courses added before the project, which then became extra hours).
 * They can be requested even though they are already in the schedule. Items added by an activated request
 * and courses in another active request are covered already.
 */
export function uncoveredCompanionCourseIds(schedule, reservations = []) {
  const active = (schedule?.items || []).filter((item) => item.state !== E.SCHEDULE_ITEM_STATES.REVOKED);
  if (!active.some(isProjectItem)) return new Set();
  const reserved = new Set(reservations.flatMap((r) => r.courses.map((c) => id(c.course))));
  return new Set(active
    .filter((item) => !isProjectItem(item) && item.source !== E.SCHEDULE_ITEM_SOURCES.EXTRA_HOURS)
    .map((item) => id(item.course))
    .filter((courseId) => !reserved.has(courseId)));
}

/**
 * Req 83, before any course is chosen: the student's room for extra hours. `committedHours` counts the schedule's live
 * items plus the courses of other active requests once each; `hoursLeft` is what the +3 / 34-hour rules still allow
 * (null in a bachelor semester, where those limits do not apply and the companion limits do).
 */
export function extraHoursAllowance({ student, schedule, reservations = [], policy }) {
  const band = policy['creditHours.standardAllowance'].find((b) => student.currentSemester >= b.fromSemester && student.currentSemester <= b.toSemester);
  if (!band || !Number.isFinite(band.hours)) throw httpError(409, 'No standard allowance is configured for this semester');
  const standardAllowance = band.hours;
  const active = (schedule.items || []).filter((item) => item.state !== E.SCHEDULE_ITEM_STATES.REVOKED);
  const bachelorSemester = active.some(isProjectItem);
  const committed = new Map(active.map((item) => [id(item.course), item.creditHours]));
  for (const request of reservations) for (const course of request.courses) {
    if (!committed.has(id(course.course))) committed.set(id(course.course), course.creditHours);
  }
  const committedHours = [...committed.values()].reduce((sum, hours) => sum + hours, 0);
  const isProbation = student.academicStanding === E.ACADEMIC_STANDING.PROBATION;
  const graduatingWithinOneYear = student.graduatingWithinOneYear === true;
  const maxTotalHours = bachelorSemester ? null : Math.min(34, policy['creditHours.maxTotal'],
    graduatingWithinOneYear ? 34 : standardAllowance + Math.min(3, policy['creditHours.maxExtraIfNotGraduating']));
  return {
    standardAllowance, bachelorSemester, isProbation, graduatingWithinOneYear, committed, committedHours, maxTotalHours,
    hoursLeft: maxTotalHours == null ? null : Math.max(0, maxTotalHours - committedHours),
  };
}

/**
 * Pure Req 83 calculation. Clients never supply prices, repeat flags or eligibility.
 * Bachelor semester (Req 60, TA 2026-11-20): when the schedule holds the bachelor project, the 34-hour cap and the
 * +3 rule do not apply. The project takes the normal hours; every course taken with it is extra hours (paid,
 * approved like any extra hours), limited to `maxCompanionCore` core + `maxCompanionHuma` humanities courses.
 * `companionCourses` are the Course documents (code, courseType, discipline) of the schedule's other live items and
 * of the courses in other active requests, needed for that limit.
 */
export function quoteExtraHours({ student, schedule, courses, attempts = [], reservations = [], policy, companionCourses = [] }) {
  if (!courses.length || courses.length > 30 || new Set(courses.map(id)).size !== courses.length) {
    throw httpError(400, 'Select between 1 and 30 distinct courses');
  }
  const {
    standardAllowance, bachelorSemester, committed, isProbation, graduatingWithinOneYear, maxTotalHours: maxAllowed,
  } = extraHoursAllowance({ student, schedule, reservations, policy });
  const requestableInSchedule = uncoveredCompanionCourseIds(schedule, reservations);
  const lines = courses.map((course) => {
    const inSchedule = requestableInSchedule.has(id(course));
    if (!Number.isFinite(course.creditHours) || course.creditHours <= 0) throw httpError(400, `${course.code} has no requestable credit hours`);
    if (committed.has(id(course)) && !inSchedule) throw httpError(409, `${course.code} is already scheduled or included in another active request`);
    if (attempts.some((a) => id(a.course) === id(course) && a.result === E.ATTEMPT_RESULTS.PASSED)) throw httpError(400, `${course.code} has already been passed`);
    // A course already in the draft was accepted there (e.g. a failed mandatory course being repeated).
    if (!inSchedule && course.prerequisites.some((p) => !attempts.some((a) => id(a.course) === id(p) && a.result === E.ATTEMPT_RESULTS.PASSED))) {
      throw httpError(400, `${course.code} has unmet prerequisites`);
    }
    const isRepeated = attempts.some((a) => id(a.course) === id(course));
    const pricePerHour = policy[isRepeated ? 'pricing.repeatedCoursePerHour' : 'pricing.newCoursePerHour'];
    return {
      course: course._id, courseCode: course.code, courseName: course.name, creditHours: course.creditHours, isRepeated, pricePerHour,
      subtotal: course.creditHours * pricePerHour, isBachelorCompanion: bachelorSemester, inSchedule,
    };
  });
  const requestedHours = lines.reduce((sum, line) => sum + line.creditHours, 0);
  // Hours already in the schedule are counted once (through `committed`).
  const newHours = lines.filter((line) => !line.inSchedule).reduce((sum, line) => sum + line.creditHours, 0);
  const resultingTotalHours = [...committed.values()].reduce((sum, hours) => sum + hours, 0) + newHours;
  const checks = [
    { rule: 'probation_blocked', passed: !isProbation, message: 'Probation students cannot receive extra hours.' },
    { rule: 'extra_hours_required', passed: resultingTotalHours > standardAllowance, message: `The resulting total must exceed the ${standardAllowance}-hour standard allowance.` },
  ];
  let maxTotalHours = null;
  if (bachelorSemester) {
    const limits = companionLimitsFrom(policy);
    const byId = new Map([...companionCourses, ...courses].map((c) => [id(c), c]));
    const problems = bachelorCompanionProblems([...byId.values()], limits);
    checks.push({
      rule: 'bachelor_companions',
      passed: problems.length === 0,
      message: problems.length ? problems.join(' ')
        : `Bachelor semester: at most ${limits.maxCore} core and ${limits.maxHumanities} humanities courses with the project; the 34-hour and +3 limits do not apply (Req 60).`,
    });
  } else {
    maxTotalHours = maxAllowed;
    checks.push(
      { rule: 'max_34_hours', passed: resultingTotalHours <= 34, message: 'The total cannot exceed 34 hours.' },
      { rule: 'plus_3_rule', passed: resultingTotalHours <= maxTotalHours, message: graduatingWithinOneYear ? 'Graduating within one year: up to 34 total hours.' : `At most three hours above the standard allowance (${maxTotalHours} total).` },
    );
  }
  return { courses: lines.map(({ inSchedule, ...line }) => line), requestedHours, totalCost: lines.reduce((sum, line) => sum + line.subtotal, 0),
    eligibility: { standardAllowance, isProbation, graduatingWithinOneYear, bachelorSemester, maxTotalHours, resultingTotalHours, passed: checks.every((c) => c.passed), checks } };
}

export function assertEligible(quote) {
  const failures = quote.eligibility.checks.filter((check) => !check.passed);
  if (failures.length) throw httpError(400, failures.map((check) => check.message).join(' '));
}
