// Summer course registration (Sprint 3 extra feature): the open summer courses and the students who already paid
// their deposit (by card, so no wallet movement). Used by seed.js (full seed) and resetSummer.js (summer data only).
import * as E from '../constants/index.js';
import { SummerOffering, SummerRegistration } from '../models/index.js';
import personSnapshot from '../utils/personSnapshot.js';
import { summerIneligibility } from '../services/summerService.js';
import { summerCoursesPlan, summerDemoStudents } from './data.js';

/**
 * passedBy: Map of student id -> Set of the course ids they passed. courseOfferings: where the doctors and TAs of each
 * course come from. Returns { offerings, registrations, problems }; problems is empty when the plan fits the data.
 */
export function buildSummerSeed({
  term, courses, students, passedBy, courseOfferings, administrator, pricePerHour, now = new Date(),
}) {
  const offerings = [];
  const registrations = [];
  if (!term) return { offerings, registrations, problems: ['no summer term'] };
  const problems = [];
  const canTake = (course, student) => student.accountStatus === E.ACCOUNT_STATUS.ACTIVE
    && student.enrollmentStatus !== E.ENROLLMENT_STATUS.INACTIVE
    && !summerIneligibility(course, student, passedBy.get(String(student._id)) || new Set());
  const demo = summerDemoStudents.flatMap(({ studentId, studentType }) => {
    const student = students.find((s) => s.studentId === studentId);
    if (student?.studentType === studentType) return [student];
    problems.push(`summer demo student ${studentId}: no ${studentType} student with this ID`);
    return [];
  });

  summerCoursesPlan.forEach((spec) => {
    const course = courses.find((c) => c.code === spec.code);
    if (!course) { problems.push(`summer course ${spec.code}: not in the catalogue`); return; }
    demo.filter((s) => !canTake(course, s)).forEach((s) => problems.push(`summer demo student ${s.fullName} cannot take ${spec.code}`));
    const price = course.creditHours * pricePerHour;
    const offering = new SummerOffering({
      term: term._id, round: spec.round, course: course._id, courseCode: course.code, courseName: course.name,
      creditHours: course.creditHours, maxStudents: spec.maxStudents, pricePerHour, price, deposit: price / 2,
      createdBy: personSnapshot(administrator),
      // One doctor and one TA who already teach the course in another term.
      instructors: E.values(E.INSTRUCTOR_KINDS).flatMap((kind) => courseOfferings
        .filter((o) => String(o.course) === String(course._id)).flatMap((o) => o.instructors)
        .filter((i) => i.kind === kind && i.instructorId).slice(0, 1)
        .map((i) => ({ instructorId: i.instructorId, kind: i.kind, fullName: i.fullName, email: i.email }))),
    });
    const takers = spec.registered.flatMap((studentId) => {
      const student = students.find((s) => s.studentId === studentId);
      if (student && canTake(course, student)) return [student];
      problems.push(`summer course ${spec.code}: student ${studentId} cannot take it`);
      return [];
    });
    takers.forEach((student, index) => {
      const at = new Date(now.getTime() - (takers.length - index) * 3 * 3600 * 1000);
      registrations.push(new SummerRegistration({
        summerOffering: offering._id, term: term._id, round: spec.round, student: student._id,
        studentSnapshot: personSnapshot(student), courseCode: course.code, creditHours: course.creditHours,
        deposit: price / 2, balance: price / 2, status: E.SUMMER_REGISTRATION_STATUS.REGISTERED, registeredAt: at,
        payments: [{
          kind: E.SUMMER_PAYMENT_KINDS.DEPOSIT, method: E.PAYMENT_METHODS.GATEWAY, amount: price / 2,
          status: E.SUMMER_PAYMENT_STATUS.SUCCEEDED, reference: `SUM-SEED-${course.code.replace(' ', '')}-${index + 1}`, paidAt: at,
        }],
      }));
    });
    offering.registeredCount = takers.length;
    offerings.push(offering);
  });
  return { offerings, registrations, problems };
}
