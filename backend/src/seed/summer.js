/**
 * Summer course registration (Sprint 3 extra feature): the open summer courses and the students who already paid
 * their deposit (by card, so no wallet movement), plus the summer that just ended, with its results. Used by seed.js
 * (full seed) and resetSummer.js (summer data only).
 */
import * as E from '../constants/index.js';
import { CourseAttempt, SummerOffering, SummerRegistration, WalletTransaction } from '../models/index.js';
import personSnapshot from '../utils/personSnapshot.js';
import { summerIneligibility } from '../services/summerService.js';
import { finishedSummer, summerCoursesPlan, summerDemoStudents } from './data.js';

// One summer course with its price, and one doctor and one TA who already teach the course in another term.
function newOffering(spec, { course, term, courseOfferings, administrator, pricePerHour }) {
  const price = course.creditHours * pricePerHour;
  return new SummerOffering({
    term: term._id, round: spec.round, course: course._id, courseCode: course.code, courseName: course.name,
    creditHours: course.creditHours, maxStudents: spec.maxStudents, pricePerHour, price, deposit: price / 2,
    createdBy: personSnapshot(administrator),
    instructors: E.values(E.INSTRUCTOR_KINDS).flatMap((kind) => courseOfferings
      .filter((o) => String(o.course) === String(course._id)).flatMap((o) => o.instructors)
      .filter((i) => i.kind === kind && i.instructorId).slice(0, 1)
      .map((i) => ({ instructorId: i.instructorId, kind: i.kind, fullName: i.fullName, email: i.email }))),
  });
}

/** The money the demo students start with (data.js `wallet`): [{ student, amount, transaction }]. */
export const openingWallets = (students) => summerDemoStudents.filter((d) => d.wallet).map(({ studentId, wallet }) => {
  const student = students.find((s) => s.studentId === studentId);
  return {
    student, amount: wallet,
    transaction: new WalletTransaction({
      student: student._id, type: E.WALLET_TX_TYPES.CREDIT, reason: E.WALLET_TX_REASONS.REFUND, amount: wallet, balanceAfter: wallet,
      reference: `WAL-SEED-${studentId}`, note: 'Opening balance', createdAt: new Date('2026-09-01T09:00:00Z'),
    }),
  };
});

const canTakeCourse = (course, student, passedBy) => student.accountStatus === E.ACCOUNT_STATUS.ACTIVE
  && student.enrollmentStatus !== E.ENROLLMENT_STATUS.INACTIVE
  && !summerIneligibility(course, student, passedBy.get(String(student._id)) || new Set());

const cardPayment = (kind, amount, reference, paidAt) => ({
  kind, method: E.PAYMENT_METHODS.GATEWAY, amount, status: E.SUMMER_PAYMENT_STATUS.SUCCEEDED, reference, paidAt,
});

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
  const canTake = (course, student) => canTakeCourse(course, student, passedBy);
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
    const offering = newOffering(spec, { course, term, courseOfferings, administrator, pricePerHour });
    const { price } = offering;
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
        payments: [cardPayment(E.SUMMER_PAYMENT_KINDS.DEPOSIT, price / 2, `SUM-SEED-${course.code.replace(' ', '')}-${index + 1}`, at)],
      }));
    });
    offering.registeredCount = takers.length;
    offerings.push(offering);
  });
  return { offerings, registrations, problems };
}

/**
 * The summer that just ended (data.js finishedSummer): confirmed courses with fully paid students, and the result of
 * each on the transcript (P or F, not counted in the GPA). `term` is that summer, `passedBy` without its results. Returns { offerings, registrations, attempts, hours, problems }; hours = Map of student id -> credit
 * hours to add to their completed hours.
 */
export function buildFinishedSummer({ term, courses, students, passedBy, courseOfferings, administrator, pricePerHour }) {
  const built = { offerings: [], registrations: [], attempts: [], hours: new Map(), problems: [] };
  if (!term) { built.problems.push('no finished summer term'); return built; }
  const daysBefore = (n) => new Date(term.termStart.getTime() - n * 24 * 3600 * 1000);
  finishedSummer.courses.forEach((spec) => {
    const course = courses.find((c) => c.code === spec.code);
    if (!course) { built.problems.push(`finished summer course ${spec.code}: not in the catalogue`); return; }
    const offering = newOffering(spec, { course, term, courseOfferings, administrator, pricePerHour });
    Object.entries(spec.results).forEach(([studentId, result], index) => {
      const student = students.find((s) => s.studentId === studentId);
      if (!student || !canTakeCourse(course, student, passedBy)) {
        built.problems.push(`finished summer course ${spec.code}: student ${studentId} cannot take it`);
        return;
      }
      const reference = `SUM-SEED-2026-${course.code.replace(' ', '')}-${index + 1}`;
      built.registrations.push(new SummerRegistration({
        summerOffering: offering._id, term: term._id, round: spec.round, student: student._id,
        studentSnapshot: personSnapshot(student), courseCode: course.code, creditHours: course.creditHours,
        deposit: offering.deposit, balance: offering.price - offering.deposit, status: E.SUMMER_REGISTRATION_STATUS.PAID,
        registeredAt: daysBefore(20 - index), paidAt: daysBefore(5), createdAt: daysBefore(20 - index),
        payments: [
          cardPayment(E.SUMMER_PAYMENT_KINDS.DEPOSIT, offering.deposit, `${reference}-A`, daysBefore(20 - index)),
          cardPayment(E.SUMMER_PAYMENT_KINDS.BALANCE, offering.price - offering.deposit, `${reference}-B`, daysBefore(5)),
        ],
      }));
      const passed = result === E.ATTEMPT_RESULTS.PASSED;
      built.attempts.push(new CourseAttempt({
        student: student._id, course: course._id, courseCode: course.code, courseName: course.name,
        creditHours: course.creditHours, academicYear: term.academicYear, season: E.SEASONS.SUMMER, term: term._id,
        result, grade: { letter: passed ? 'P' : 'F' }, countsInGpa: false,
      }));
      const key = String(student._id);
      if (passed) built.hours.set(key, (built.hours.get(key) || 0) + course.creditHours);
    });
    offering.set({
      status: E.SUMMER_OFFERING_STATUS.CONFIRMED, registeredCount: Object.keys(spec.results).length,
      decidedBy: personSnapshot(administrator), decidedAt: daysBefore(10), createdAt: daysBefore(40),
    });
    built.offerings.push(offering);
  });
  return built;
}
