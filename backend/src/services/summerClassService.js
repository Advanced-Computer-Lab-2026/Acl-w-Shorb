/**
 * Classes of a confirmed summer course (Sprint 3 extra feature). Once the Administrator has set up and published the
 * course offering, the Coordinator (or Administrator) gives every student who paid (the deposit or both halves) a
 * lecture, tutorial and lab,
 * as the course needs them: a group with a free seat that does not clash with their other summer classes.
 * The groups are kept on the summer registration; seats go through adjustSeats() like everywhere else.
 */
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { Course, CourseOffering, Section, Student, SummerOffering, SummerRegistration } from '../models/index.js';
import httpError from '../utils/httpError.js';
import { describeMeetings } from '../utils/timetable.js';
import { clashesAny } from './timetableSearch.js';
import { addSeatDeltas, adjustSeats } from './seatService.js';
import { createNotification } from './notificationService.js';

const S = E.SUMMER_REGISTRATION_STATUS;
const TYPES = E.values(E.COMPONENT_TYPES); // lecture, tutorial, lab
// Students of a confirmed course who get classes: the second half may still be due. Fully paid students go first.
const GETS_CLASSES = [S.PAID, S.BALANCE_DUE];
const idOf = (value) => String(value?._id ?? value);
export const sectionIds = (registration) => TYPES.map((type) => registration.sections?.[type]).filter(Boolean);

/** A registration's classes for display: [{ type, label, times, instructor }]. `sections` must be populated. */
export const classesView = (registration) => TYPES.map((type) => [type, registration.sections?.[type]])
  .filter(([, section]) => section?.meetings)
  .map(([type, section]) => ({
    type, label: section.label || `Group ${section.groupNumber}`, times: describeMeetings(section.meetings).map((time) => time.replace('-', '–')), instructor: section.instructor?.fullName ?? null,
  }));
export const POPULATE_CLASSES = TYPES.map((type) => ({ path: `sections.${type}`, select: 'type label groupNumber meetings instructor' }));

/** One group per needed type, no clashes, emptiest groups first; null when nothing fits. */
export function pickClasses(types, sectionsByType, taken) {
  const search = (index, chosen) => {
    if (index === types.length) return chosen;
    for (const section of sectionsByType.get(types[index]) || []) {
      if (!clashesAny(section, [...taken, ...chosen])) {
        const found = search(index + 1, [...chosen, section]);
        if (found) return found;
      }
    }
    return null;
  };
  return search(0, []);
}

async function assignOne(registrationId, { summer, types }) {
  return mongoose.connection.transaction(async (session) => {
    const registration = await SummerRegistration.findById(registrationId).session(session);
    if (!GETS_CLASSES.includes(registration.status) || sectionIds(registration).length) return null;
    const student = await Student.findById(registration.student).select('major').session(session).lean();
    const others = await SummerRegistration.find({
      student: registration.student, term: registration.term, status: { $in: GETS_CLASSES }, _id: { $ne: registration._id },
    }).select('sections').session(session).lean();
    const taken = await Section.find({ _id: { $in: others.flatMap(sectionIds) } }).select('meetings').session(session).lean();
    const sections = await Section.find({
      offering: summer.courseOffering, $expr: { $lt: ['$assignedCount', '$capacity'] },
    }).sort({ assignedCount: 1, groupNumber: 1 }).session(session).lean();
    const byType = new Map(types.map((type) => [type, sections.filter((s) => s.type === type && (!s.major || s.major === student.major))]));
    const full = types.find((type) => !byType.get(type).length);
    if (full) throw httpError(409, `no ${full} with a free seat`);
    const chosen = pickClasses(types, byType, taken);
    if (!chosen) throw httpError(409, 'every free group clashes with their other summer classes');
    await adjustSeats(addSeatDeltas(new Map(), [], chosen.map((s) => s._id)), session);
    chosen.forEach((section) => registration.set(`sections.${section.type}`, section._id));
    registration.classesAssignedAt = new Date();
    await registration.save({ session });
    await createNotification({
      recipient: registration.student, type: E.NOTIFICATION_TYPES.SUMMER_CLASSES_ASSIGNED,
      title: `Your ${summer.courseCode} summer classes are ready`,
      message: `${chosen.map((s) => `${s.type[0].toUpperCase()}${s.type.slice(1)}: ${describeMeetings(s.meetings).join(', ')}`).join('. ')}.`,
      entity: { kind: 'SummerRegistration', id: registration._id }, link: '/student/summer',
      dedupeKey: `summer-classes:${registration._id}`,
    }, { session });
    return true;
  });
}

/** POST /summer/admin/offerings/:id/assign-classes: { assigned, failed: [{ student, reason }] } */
export async function assignClasses(id) {
  if (!mongoose.isObjectIdOrHexString(String(id || ''))) throw httpError(400, 'Invalid summer course ID.');
  const summer = await SummerOffering.findById(id).lean();
  if (!summer) throw httpError(404, 'Summer course not found.');
  if (summer.status !== E.SUMMER_OFFERING_STATUS.CONFIRMED) throw httpError(409, 'Confirm the course before assigning classes.');
  const offering = await CourseOffering.findById(summer.courseOffering).lean();
  if (offering?.status !== E.PUBLICATION_STATUS.PUBLISHED) throw httpError(409, `Classes can be assigned once the ${summer.courseCode} course offering is published.`);
  const course = await Course.findById(summer.course);
  const registrations = await SummerRegistration.find({ summerOffering: id, status: { $in: GETS_CLASSES } }).sort({ registeredAt: 1 }).lean();
  const waiting = registrations.filter((r) => !sectionIds(r).length)
    .sort((a, b) => GETS_CLASSES.indexOf(a.status) - GETS_CLASSES.indexOf(b.status)); // stable: then by registration time
  if (!waiting.length) throw httpError(409, 'Every registered student already has classes.');
  let assigned = 0;
  const failed = [];
  // One transaction per student, so one student who does not fit never blocks the others.
  for (const registration of waiting) {
    try {
      // eslint-disable-next-line no-await-in-loop
      if (await assignOne(registration._id, { summer, types: course.requiredComponents })) assigned += 1;
    } catch (error) {
      if (!error.status || error.status >= 500) throw error;
      failed.push({ student: registration.studentSnapshot?.fullName || 'A student', reason: error.message });
    }
  }
  return { assigned, failed, courseCode: summer.courseCode, offering: idOf(offering) };
}
