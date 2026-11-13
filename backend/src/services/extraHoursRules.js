import * as E from '../constants/index.js';
import httpError from '../utils/httpError.js';

const id = (value) => String(value?._id || value);

// Pure Req 83 calculation. Clients never supply prices, repeat flags or eligibility.
export function quoteExtraHours({ student, schedule, courses, attempts = [], reservations = [], policy }) {
  if (!courses.length || courses.length > 30 || new Set(courses.map(id)).size !== courses.length) {
    throw httpError(400, 'Select between 1 and 30 distinct courses');
  }
  const band = policy['creditHours.standardAllowance'].find((b) => student.currentSemester >= b.fromSemester && student.currentSemester <= b.toSemester);
  if (!band || !Number.isFinite(band.hours)) throw httpError(409, 'No standard allowance is configured for this semester');
  const standardAllowance = band.hours;
  const active = (schedule.items || []).filter((item) => item.state !== E.SCHEDULE_ITEM_STATES.REVOKED);
  const committed = new Map(active.map((item) => [id(item.course), item.creditHours]));
  for (const request of reservations) for (const course of request.courses) {
    if (!committed.has(id(course.course))) committed.set(id(course.course), course.creditHours);
  }
  const lines = courses.map((course) => {
    if (!Number.isFinite(course.creditHours) || course.creditHours <= 0) throw httpError(400, `${course.code} has no requestable credit hours`);
    if (committed.has(id(course))) throw httpError(409, `${course.code} is already scheduled or included in another active request`);
    if (attempts.some((a) => id(a.course) === id(course) && a.result === E.ATTEMPT_RESULTS.PASSED)) throw httpError(400, `${course.code} has already been passed`);
    if (course.prerequisites.some((p) => !attempts.some((a) => id(a.course) === id(p) && a.result === E.ATTEMPT_RESULTS.PASSED))) {
      throw httpError(400, `${course.code} has unmet prerequisites`);
    }
    const isRepeated = attempts.some((a) => id(a.course) === id(course));
    const pricePerHour = policy[isRepeated ? 'pricing.repeatedCoursePerHour' : 'pricing.newCoursePerHour'];
    return { course: course._id, courseCode: course.code, courseName: course.name, creditHours: course.creditHours, isRepeated, pricePerHour, subtotal: course.creditHours * pricePerHour };
  });
  const requestedHours = lines.reduce((sum, line) => sum + line.creditHours, 0);
  const resultingTotalHours = [...committed.values()].reduce((sum, hours) => sum + hours, 0) + requestedHours;
  const isProbation = student.academicStanding === E.ACADEMIC_STANDING.PROBATION;
  const graduatingWithinOneYear = student.graduatingWithinOneYear === true;
  const maxTotalHours = Math.min(34, policy['creditHours.maxTotal'], graduatingWithinOneYear ? 34 : standardAllowance + Math.min(3, policy['creditHours.maxExtraIfNotGraduating']));
  const checks = [
    { rule: 'probation_blocked', passed: !isProbation, message: 'Probation students cannot receive extra hours.' },
    { rule: 'extra_hours_required', passed: resultingTotalHours > standardAllowance, message: `The resulting total must exceed the ${standardAllowance}-hour standard allowance.` },
    { rule: 'max_34_hours', passed: resultingTotalHours <= 34, message: 'The total cannot exceed 34 hours.' },
    { rule: 'plus_3_rule', passed: resultingTotalHours <= maxTotalHours, message: graduatingWithinOneYear ? 'Graduating within one year: up to 34 total hours.' : `At most three hours above the standard allowance (${maxTotalHours} total).` },
  ];
  return { courses: lines, requestedHours, totalCost: lines.reduce((sum, line) => sum + line.subtotal, 0),
    eligibility: { standardAllowance, isProbation, graduatingWithinOneYear, maxTotalHours, resultingTotalHours, passed: checks.every((c) => c.passed), checks } };
}

export function assertEligible(quote) {
  const failures = quote.eligibility.checks.filter((check) => !check.passed);
  if (failures.length) throw httpError(400, failures.map((check) => check.message).join(' '));
}
