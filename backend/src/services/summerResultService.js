/**
 * Results of a summer course (Sprint 3 extra feature). Once the summer has ended, the Administrator records passed or
 * failed for every fully paid student; a wrong result can be corrected later. Saving, in one transaction:
 *   - writes the student's transcript line (CourseAttempt, season summer)
 *   - adds the credit hours of a passed course to the student's completed hours
 *   - takes a passed course out of a group schedule the student already has (refreshPassedCourses); a schedule
 *     assigned later leaves it out by itself
 *   - tells the student
 * Only passed / failed is recorded, not a grade, so the result does not count in the GPA.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { CourseAttempt, Student, SummerOffering, SummerRegistration } from '../models/index.js';
import httpError from '../utils/httpError.js';
import personSnapshot from '../utils/personSnapshot.js';
import { createNotification } from './notificationService.js';
import { refreshPassedCourses } from './scheduleAssignmentService.js';
import { summerName } from './summerYear.js';

const PASSED = E.ATTEMPT_RESULTS.PASSED;
const isId = (id) => mongoose.isObjectIdOrHexString(String(id || ''));

function readResults(value) {
  if (!Array.isArray(value) || !value.length) throw httpError(400, 'Choose a result for at least one student.');
  const results = new Map();
  value.forEach((row) => {
    if (!isId(row?.registrationId)) throw httpError(400, 'Invalid registration ID.');
    if (!E.SUMMER_RESULTS.includes(row.result)) throw httpError(400, `A result must be one of: ${E.SUMMER_RESULTS.join(', ')}.`);
    results.set(String(row.registrationId), row.result);
  });
  return results;
}

async function tellStudent(registration, offering, { corrected, scheduleChanged }, session) {
  const passed = registration.result === PASSED;
  await createNotification({
    recipient: registration.student, type: E.NOTIFICATION_TYPES.SUMMER_RESULT,
    title: `${offering.courseCode} summer result: ${passed ? 'passed' : 'failed'}`,
    message: [
      corrected && 'Your result was corrected.',
      `You ${passed ? 'passed' : 'did not pass'} ${offering.courseCode} in ${summerName(offering.term)}.`,
      scheduleChanged && (passed ? 'It was taken out of your group schedule.' : 'It is back in your group schedule.'),
    ].filter(Boolean).join(' '),
    entity: { kind: 'SummerRegistration', id: registration._id }, link: '/student/summer',
    dedupeKey: `summer-result:${registration._id}:${registration.resultAt.getTime()}`,
  }, { session });
}

/**
 * POST /summer/admin/offerings/:id/results { results: [{ registrationId, result: 'passed' | 'failed' }] }.
 * Results that are already recorded the same way are left alone. Returns { saved, schedulesChanged }.
 */
export async function recordResults(admin, id, body = {}) {
  if (!isId(id)) throw httpError(400, 'Invalid summer course ID.');
  const results = readResults(body?.results);
  const offering = await SummerOffering.findById(id).populate('term').lean();
  if (!offering) throw httpError(404, 'Summer course not found.');
  if (offering.status !== E.SUMMER_OFFERING_STATUS.CONFIRMED) throw httpError(409, 'Only a confirmed summer course has results.');
  const now = new Date();
  if (offering.term.termEnd > now) throw httpError(409, `Results can be recorded once ${summerName(offering.term)} has ended.`);

  let outcome;
  await mongoose.connection.transaction(async (session) => {
    const registrations = await SummerRegistration.find({ _id: { $in: [...results.keys()] }, summerOffering: offering._id }).session(session);
    if (registrations.length !== results.size) throw httpError(404, 'One of the students is not registered for this course.');
    const unpaid = registrations.find((r) => r.status !== E.SUMMER_REGISTRATION_STATUS.PAID);
    if (unpaid) throw httpError(409, `${unpaid.studentSnapshot?.fullName || 'A student'} did not pay in full, so no result can be recorded.`);

    const changed = registrations.filter((r) => r.result !== results.get(String(r._id)));
    const corrected = new Set(changed.filter((r) => r.result).map((r) => String(r._id)));
    for (const registration of changed) {
      const before = registration.result;
      const result = results.get(String(registration._id));
      registration.set({ result, resultAt: now, resultBy: personSnapshot(admin) });
      // eslint-disable-next-line no-await-in-loop
      await registration.save({ session });
      // eslint-disable-next-line no-await-in-loop
      await CourseAttempt.updateOne(
        {
          student: registration.student, course: offering.course, academicYear: offering.term.academicYear,
          season: E.SEASONS.SUMMER, attemptType: E.ATTEMPT_TYPES.REGULAR,
        },
        {
          $set: {
            courseCode: offering.courseCode, courseName: offering.courseName, creditHours: offering.creditHours,
            term: offering.term._id, result, grade: { letter: result === PASSED ? 'P' : 'F' }, countsInGpa: false,
          },
        },
        { upsert: true, session, runValidators: true },
      );
      const hours = (result === PASSED ? offering.creditHours : 0) - (before === PASSED ? offering.creditHours : 0);
      // eslint-disable-next-line no-await-in-loop
      if (hours) await Student.updateOne({ _id: registration.student }, { $inc: { completedCreditHours: hours } }, { session });
    }
    const rescheduled = changed.length ? await refreshPassedCourses(changed.map((r) => r.student), admin, session) : new Set();
    for (const registration of changed) {
      // eslint-disable-next-line no-await-in-loop
      await tellStudent(registration, offering, {
        corrected: corrected.has(String(registration._id)), scheduleChanged: rescheduled.has(String(registration.student)),
      }, session);
    }
    outcome = { saved: changed.length, schedulesChanged: rescheduled.size };
  });
  return outcome;
}
