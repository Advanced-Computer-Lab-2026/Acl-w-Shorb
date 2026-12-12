/**
 * Summer course registration (Sprint 3 extra feature).
 *
 *   Administrator  adds courses to Round 1 or 2 (maximum students, doctors and TAs), sees who registered, can change
 *                  the seats and staff or close registration early, then confirms the course (the other half becomes
 *                  due; a draft course offering is made for the summer term) or cancels it (everything the students
 *                  paid goes back to their wallets: the deposit, or the full price once both halves are paid).
 *                  Cancelling is possible until the summer term starts, also after the deadline or after confirming.
 *   Summers        prepared ahead by the Administrator; a student registers only for the summer of the academic year
 *                  they are in (services/summerYear.js).
 *   Rounds         each round has its own registration deadline (services/summerRounds.js).
 *   Classes        given to fully paid students once the offering is published (services/summerClassService.js).
 *   Results        not entered in the app: a result reaches the transcript (CourseAttempt) from the database.
 *   Student        sees only the summer courses they are eligible for (offered in summer, prerequisites passed,
 *                  not already passed, their major) and registers by paying the deposit, half the price.
 *                  Paying: the wallet when its balance is enough, otherwise the card (Stripe test checkout, R91).
 *                  A student may withdraw until the course is confirmed or the round closes: the deposit goes back to their wallet.
 *                  A deposit is a full place (classes too); the second half is due once the course is confirmed.
 *                  Only a paid deposit holds a seat: once the course is full, unfinished card payments are closed.
 *   Hour cap       per round: 10 hours, 12 in the student's last summer (semester 8), 8 on probation (settings).
 *   Price          credit hours x the summer's price per credit hour; deposit = half, balance = the other half.
 *                  Set by the Administrator for each summer (pricing.summerPerHour, EGP 3,000, until then) and fixed
 *                  once the summer has a course.
 *
 * Seats, wallet debits / credits and refunds run in transactions (CLAUDE.md rule 5): a seat is taken with a
 * conditional $inc on registeredCount, the wallet with a conditional $inc on walletBalance.
 * Card payments follow the extra-hours flow: the card is only authorized on Stripe's page; the registration is
 * applied in a transaction and the money captured inside it, or the authorization is released (never charged).
 */
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import * as E from '../constants/index.js';
import {
  AcademicTerm, Course, CourseOffering, Instructor, Section, Staff, Student, SummerOffering, SummerRegistration,
  WalletTransaction,
} from '../models/index.js';
import httpError from '../utils/httpError.js';
import personSnapshot from '../utils/personSnapshot.js';
import { getSetting } from './settingsService.js';
import { createNotification } from './notificationService.js';
import {
  capturePayment, createCheckout, expireCheckout, gatewayConfigured, readCheckout, releasePayment, toMinorUnits,
} from './paymentGatewayService.js';
import { registrationClosedReason, roundView, setRoundDeadline, summerStarted } from './summerRounds.js';
import { currentAcademicYear, summerName, summerYear } from './summerYear.js';
import { POPULATE_CLASSES, classesView, sectionIds } from './summerClassService.js';
import { addSeatDeltas, adjustSeats } from './seatService.js';
import { setPublished } from './courseOfferingService.js';
import { passedCourseIds } from './passedCourses.js';

const S = E.SUMMER_REGISTRATION_STATUS;
const O = E.SUMMER_OFFERING_STATUS;
const P = E.SUMMER_PAYMENT_STATUS;

const idOf = (value) => String(value?._id ?? value);
const validId = (id, label) => {
  if (!mongoose.isObjectIdOrHexString(String(id || ''))) throw httpError(400, `Invalid ${label} ID.`);
  return String(id);
};
const money = (amount, currency = 'EGP') => `${currency} ${Number(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const roundName = (round) => `Round ${round}`;
const sentence = (text) => (/[.!?]$/.test(text) ? text : `${text}.`);
const newReference = () => `SUM-${new Date().getUTCFullYear()}-${randomUUID().slice(0, 12).toUpperCase()}`;
const clientUrl = () => (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '');

/* ------------------------------------------------------------------ */
/* Rules                                                               */
/* ------------------------------------------------------------------ */

/** Hours a student may take in one summer round: 8 on probation, 12 in their last summer (semester 8), else 10. */
export async function summerHourCap(student) {
  if (student.academicStanding === E.ACADEMIC_STANDING.PROBATION) return Number(await getSetting('creditHours.summerMaxProbation'));
  if (student.currentSemester === 8) return Number(await getSetting('creditHours.summerMaxLastSummer'));
  return Number(await getSetting('creditHours.summerMax'));
}

/**
 * Why a student cannot take a course in the summer, or null when they can. `passedIds` = courses they passed.
 * Offered in summer, for their major (or common), not passed already, every prerequisite passed.
 */
export function summerIneligibility(course, student, passedIds) {
  if (course.isArchived) return 'The course is archived.';
  if (!(course.offeringSeasons || []).includes(E.SEASONS.SUMMER)) return 'The course is not offered in summer.';
  const majors = (course.placements || []).map((p) => p.major);
  if (majors.length && !majors.includes('ALL') && !majors.includes(student.major)) return `The course is not part of the ${student.major} programme.`;
  if (passedIds.has(idOf(course._id))) return 'Already passed.';
  const missing = (course.prerequisites || []).filter((p) => !passedIds.has(idOf(p)));
  if (missing.length) return 'Prerequisites not passed yet.';
  return null;
}

/** Hours the student already holds in a round (paid registrations), optionally leaving one registration out. */
async function hoursInRound(studentId, termId, round, { except = null, session = null } = {}) {
  const regs = await SummerRegistration.find({
    student: studentId, term: termId, round, status: { $in: E.SUMMER_SEATED_REGISTRATIONS },
    ...(except ? { _id: { $ne: except } } : {}),
  }).select('creditHours').session(session).lean();
  return regs.reduce((sum, r) => sum + r.creditHours, 0);
}

async function loadStudent(id, session = null) {
  const student = await Student.findById(id).session(session).lean();
  if (!student) throw httpError(404, 'Student not found.');
  return student;
}

function assertCanRegister(student) {
  if (student.accountStatus !== E.ACCOUNT_STATUS.ACTIVE) throw httpError(403, 'Your account is not active.');
  if (student.enrollmentStatus === E.ENROLLMENT_STATUS.INACTIVE) throw httpError(409, 'Only actively enrolled students can register for summer courses.');
}

function assertTermOpen(term) {
  if (!term || term.season !== E.SEASONS.SUMMER) throw httpError(409, 'This is not a summer term.');
  if (new Date() > term.termEnd) throw httpError(409, `${summerName(term)} has already ended.`);
}

/** Students register only for the summer of the academic year they are in. */
async function assertStudentsSummer(term, session = null) {
  const year = await currentAcademicYear(session);
  if (term.academicYear === year) return;
  throw httpError(409, `${summerName(term)} is for the academic year ${term.academicYear}. ${year ? `You can only register for Summer ${summerYear(year)}.` : 'No academic year is running now.'}`);
}

/** Everything that must still hold when a deposit is applied (checked again inside the transaction). */
async function assertCanTake({ offering, student, course, term, registrationId = null, startedAt = new Date(), session = null }) {
  assertCanRegister(student);
  assertTermOpen(term);
  await assertStudentsSummer(term, session);
  // A card payment started in time still counts when it finishes after the deadline.
  const closed = registrationClosedReason(offering, term, startedAt);
  if (closed) throw httpError(409, closed);
  const problem = summerIneligibility(course, student, await passedCourseIds(student._id, session));
  if (problem) throw httpError(409, `You cannot take ${offering.courseCode} this summer: ${problem}`);
  // A course runs once for a student: holding it in one round rules out the other round of the same summer.
  const elsewhere = await SummerRegistration.findOne({
    student: student._id, term: offering.term, courseCode: offering.courseCode, status: { $in: E.SUMMER_SEATED_REGISTRATIONS },
    ...(registrationId ? { _id: { $ne: registrationId } } : {}),
  }).select('round').session(session).lean();
  if (elsewhere) throw httpError(409, `You are already registered for ${offering.courseCode} in ${roundName(elsewhere.round)}.`);
  const cap = await summerHourCap(student);
  const used = await hoursInRound(student._id, offering.term, offering.round, { except: registrationId, session });
  if (used + offering.creditHours > cap) {
    throw httpError(409, `${roundName(offering.round)} allows ${cap} credit hours for you; you already have ${used}, and ${offering.courseCode} has ${offering.creditHours}.`);
  }
}

/* ------------------------------------------------------------------ */
/* Notifications                                                       */
/* ------------------------------------------------------------------ */

async function notifyStudent(studentId, { type, title, message, registrationId, key }, session) {
  await createNotification({
    recipient: studentId, type, title, message,
    entity: { kind: 'SummerRegistration', id: registrationId }, link: '/student/summer',
    dedupeKey: `${type}:${registrationId}:${key}`,
  }, { session });
}

/** The Administrator(s) learn when a course reaches its maximum (once per course). */
async function notifyCourseFull(offering, term, session) {
  const admins = await Staff.find({ role: E.ROLES.ADMINISTRATOR, accountStatus: E.ACCOUNT_STATUS.ACTIVE }).select('_id').session(session).lean();
  for (const admin of admins) {
    // eslint-disable-next-line no-await-in-loop
    await createNotification({
      recipient: admin._id, type: E.NOTIFICATION_TYPES.SUMMER_COURSE_FULL,
      title: `Summer course full: ${offering.courseCode}`,
      message: `${offering.courseCode} (${summerName(term)}, ${roundName(offering.round)}) is full: ${offering.registeredCount} of ${offering.maxStudents} students registered.`,
      entity: { kind: 'SummerOffering', id: offering._id }, link: `/admin/summer/${offering._id}`,
      dedupeKey: `summer-full:${offering._id}:${admin._id}`,
    }, { session });
  }
}

/* ------------------------------------------------------------------ */
/* Views                                                               */
/* ------------------------------------------------------------------ */

// `made`: the course offering of a confirmed course; its doctors and TAs are then the current ones.
const offeringView = (o, term, made = null) => ({
  id: idOf(o._id),
  term: term ? { id: idOf(term._id), name: summerName(term) } : idOf(o.term),
  round: o.round,
  courseId: idOf(o.course),
  courseCode: o.courseCode,
  courseName: o.courseName,
  creditHours: o.creditHours,
  maxStudents: o.maxStudents,
  registeredCount: o.registeredCount,
  seatsLeft: Math.max(0, o.maxStudents - o.registeredCount),
  pricePerHour: o.pricePerHour,
  price: o.price,
  deposit: o.deposit,
  currency: o.currency,
  status: o.status,
  instructors: (made?.instructors || o.instructors || []).map((i) => ({ instructorId: idOf(i.instructorId ?? i.user ?? i.fullName), kind: i.kind, fullName: i.fullName })),
  registrationClosedAt: o.registrationClosedAt ?? null,
  // Open = students can register right now (not closed by the Administrator, the round's deadline not passed).
  registrationOpen: Boolean(term?.termStart) && !registrationClosedReason(o, term),
  decidedBy: o.decidedBy?.fullName ?? null,
  decidedAt: o.decidedAt ?? null,
  cancelReason: o.cancelReason ?? null,
  courseOffering: o.courseOffering ? idOf(o.courseOffering) : null,
  createdAt: o.createdAt,
});

const registrationView = (r) => ({
  id: idOf(r._id),
  summerOffering: idOf(r.summerOffering?._id ?? r.summerOffering),
  round: r.round,
  courseCode: r.courseCode,
  creditHours: r.creditHours,
  deposit: r.deposit,
  balance: r.balance,
  currency: r.currency,
  status: r.status,
  registeredAt: r.registeredAt ?? null,
  paidAt: r.paidAt ?? null,
  withdrawnAt: r.withdrawnAt ?? null,
  refundedAt: r.refundedAt ?? null,
  classes: classesView(r),
  payments: (r.payments || []).map((p) => ({
    id: idOf(p._id), kind: p.kind, method: p.method, amount: p.amount, status: p.status, reference: p.reference ?? null,
    paidAt: p.paidAt ?? null, failureReason: p.failureReason ?? null,
  })),
});

/* ------------------------------------------------------------------ */
/* Administrator                                                       */
/* ------------------------------------------------------------------ */

/** How many students hold or are paying for a place in each summer course: the fewest seats it can have. */
async function seatsNeeded(offerings, session = null) {
  const paying = await SummerRegistration.aggregate([
    { $match: { summerOffering: { $in: offerings.map((o) => o._id) }, status: S.PAYING } },
    { $group: { _id: '$summerOffering', count: { $sum: 1 } } },
  ]).session(session);
  const byId = new Map(paying.map((p) => [idOf(p._id), p.count]));
  return new Map(offerings.map((o) => [idOf(o._id), { paying: byId.get(idOf(o._id)) || 0, least: o.registeredCount + (byId.get(idOf(o._id)) || 0) }]));
}

async function loadSummerTerm(termId) {
  const term = await AcademicTerm.findById(validId(termId, 'term')).lean();
  if (!term) throw httpError(404, 'Term not found.');
  if (term.season !== E.SEASONS.SUMMER) throw httpError(409, 'This is not a summer term.');
  return term;
}

/** A later summer the Administrator is preparing: students cannot register until its academic year starts. */
const isUpcoming = (term, year) => term.academicYear !== year && new Date() <= term.termEnd;

/** GET /summer/admin/rounds?term=: the summer terms, and Round 1 / Round 2 of one with their deadline and courses. */
export async function roundsOverview(termId) {
  const now = new Date();
  const [terms, year] = await Promise.all([
    AcademicTerm.find({ season: E.SEASONS.SUMMER }).sort({ termStart: -1 }).lean(), currentAcademicYear(),
  ]);
  // The given term, else the next summer that has not ended, else the latest one.
  const term = (termId && terms.find((t) => idOf(t._id) === String(termId)))
    || [...terms].reverse().find((t) => t.termEnd > now) || terms[0] || null;
  const list = { terms: terms.map((t) => ({ id: idOf(t._id), name: summerName(t), ended: t.termEnd <= now })), term: null, rounds: [] };
  if (!term) return list;
  const offerings = await SummerOffering.find({ term: term._id }).sort({ courseCode: 1 }).lean();
  const needed = await seatsNeeded(offerings);
  const made = await CourseOffering.find({ _id: { $in: offerings.map((o) => o.courseOffering).filter(Boolean) } }).select('instructors').lean();
  const madeFor = (o) => made.find((m) => idOf(m._id) === idOf(o.courseOffering));
  // What is left to do on the confirmed courses until the summer ends: second halves to pay and classes to give.
  const ended = term.termEnd <= now;
  const todo = await SummerRegistration.aggregate([
    { $match: { term: term._id, $or: [{ status: S.BALANCE_DUE }, { status: S.PAID, classesAssignedAt: null }] } },
    { $group: { _id: { offering: '$summerOffering', status: '$status' }, count: { $sum: 1 } } },
  ]);
  const left = (o, status) => todo.find((t) => idOf(t._id.offering) === idOf(o._id) && t._id.status === status)?.count || 0;
  const order = [O.OPEN, O.CONFIRMED, O.CANCELLED]; // courses still to decide first
  offerings.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
  return {
    ...list,
    term: {
      id: idOf(term._id), name: summerName(term), academicYear: term.academicYear, termStart: term.termStart, ended,
      upcoming: isUpcoming(term, year), pricePerHour: await summerPrice(term),
      priceLocked: ended || offerings.some((o) => o.status !== O.CANCELLED),
    },
    rounds: E.SUMMER_ROUNDS.map((round) => ({
      ...roundView(term, round),
      offerings: offerings.filter((o) => o.round === round).map((o) => ({
        ...offeringView(o, term, madeFor(o)), payingCount: needed.get(idOf(o._id)).paying, owingCount: ended ? 0 : left(o, S.BALANCE_DUE),
        noClassesCount: ended ? 0 : left(o, S.PAID),
      })),
    })),
  };
}

/** The price of one credit hour in a summer, in EGP. */
async function summerPrice(term) {
  return term.summerPricePerHour ?? Number(await getSetting('pricing.summerPerHour'));
}

/** PATCH /summer/admin/terms/:termId/price { pricePerHour }: only while the summer has no course. */
export async function changeSummerPrice(termId, body = {}) {
  const price = Number(body.pricePerHour);
  if (!Number.isInteger(price) || price < 1 || price > 100000) throw httpError(400, 'The price per credit hour must be a whole number from 1 to 100,000.');
  const term = await loadSummerTerm(termId);
  assertTermOpen(term);
  await mongoose.connection.transaction(async (session) => {
    // Writes to the term first, as adding a course does: a course can never be added at the old price meanwhile.
    await AcademicTerm.updateOne({ _id: term._id }, { $set: { summerPricePerHour: price } }, { session });
    if (await SummerOffering.exists({ term: term._id, status: { $ne: O.CANCELLED } }).session(session)) {
      throw httpError(409, `${summerName(term)} already has courses, so its price can no longer change.`);
    }
  });
  return { pricePerHour: price };
}

/** PATCH /summer/admin/terms/:termId/rounds/:round { deadline } */
export async function changeRoundDeadline(termId, round, body = {}) {
  const term = await loadSummerTerm(termId);
  assertTermOpen(term);
  return setRoundDeadline(term, Number(round), body.deadline);
}

/** GET /summer/admin/options?term=: the courses offered in summer, the rounds to add them to and the summer's price. */
export async function adminOptions({ term: termId } = {}) {
  const term = await loadSummerTerm(termId);
  const [courses, offerings, price, year] = await Promise.all([
    Course.find({ offeringSeasons: E.SEASONS.SUMMER, isArchived: { $ne: true } }).sort({ code: 1 }).select('code name creditHours placements').lean(),
    SummerOffering.find({ term: term._id, status: { $ne: O.CANCELLED } }).select('course round').lean(),
    summerPrice(term),
    currentAcademicYear(),
  ]);
  const roundsOf = (courseId) => offerings.filter((o) => idOf(o.course) === idOf(courseId)).map((o) => o.round).sort();
  return {
    term: { id: idOf(term._id), name: summerName(term), academicYear: term.academicYear, upcoming: isUpcoming(term, year) },
    rounds: E.SUMMER_ROUNDS.map((r) => roundView(term, r)),
    pricePerHour: price,
    courses: courses.map((c) => ({
      id: idOf(c._id), code: c.code, name: c.name, creditHours: c.creditHours,
      placements: (c.placements || []).map((p) => ({ major: p.major, semester: p.semester })), rounds: roundsOf(c._id),
    })),
  };
}

/**
 * GET /summer/admin/courses/:courseId/instructors: the active doctors and TAs who already teach the course in any
 * term. A course nobody has taught yet gets every doctor / TA (`everyone` says which kinds).
 */
export async function courseInstructors(courseId) {
  const id = validId(courseId, 'course');
  const [past, active] = await Promise.all([
    CourseOffering.find({ course: id }).select('instructors').lean(),
    Instructor.find({ isActive: true }).select('fullName email kind department').sort({ fullName: 1 }).lean(),
  ]);
  const teaches = new Set(past.flatMap((o) => (o.instructors || []).map((i) => idOf(i.instructorId))));
  const pick = (kind) => {
    const all = active.filter((i) => i.kind === kind);
    const own = all.filter((i) => teaches.has(idOf(i._id)));
    return { everyone: !own.length, people: (own.length ? own : all).map((i) => ({ id: idOf(i._id), fullName: i.fullName, department: i.department ?? null })) };
  };
  return { doctors: pick(E.INSTRUCTOR_KINDS.DOCTOR), tas: pick(E.INSTRUCTOR_KINDS.TA) };
}

async function readInstructors(ids) {
  if (!Array.isArray(ids)) throw httpError(400, 'Doctors and TAs must be a list.');
  const unique = [...new Set(ids.map((id) => validId(id, 'doctor or TA')))];
  const found = await Instructor.find({ _id: { $in: unique }, isActive: true }).select('fullName email kind').lean();
  if (found.length !== unique.length) throw httpError(400, 'One of the doctors or TAs no longer exists or is inactive.');
  return unique.map((id) => found.find((i) => idOf(i._id) === id)).map((i) => ({ instructorId: i._id, kind: i.kind, fullName: i.fullName, email: i.email }));
}

/** A summer course needs at least one doctor and one TA. */
function assertStaff(instructors) {
  const has = (kind) => instructors.some((i) => i.kind === kind);
  const missing = [!has(E.INSTRUCTOR_KINDS.DOCTOR) && 'one doctor', !has(E.INSTRUCTOR_KINDS.TA) && 'one TA'].filter(Boolean);
  if (missing.length) throw httpError(400, `Choose at least ${missing.join(' and ')}.`);
}

function readMaxStudents(value) {
  const maxStudents = Number(value);
  if (!Number.isInteger(maxStudents) || maxStudents < 1 || maxStudents > 1000) throw httpError(400, 'The maximum number of students must be a whole number from 1 to 1000.');
  return maxStudents;
}

/** POST /summer/admin/offerings { termId, round, courseId, maxStudents, instructors: [instructorId] } */
export async function createSummerOffering(admin, body = {}) {
  const courseId = validId(body.courseId, 'course');
  const round = Number(body.round);
  if (!E.SUMMER_ROUNDS.includes(round)) throw httpError(400, 'Round must be 1 or 2.');
  const maxStudents = readMaxStudents(body.maxStudents);
  const [term, course, instructors] = await Promise.all([
    loadSummerTerm(body.termId), Course.findById(courseId).lean(), readInstructors(body.instructors ?? []),
  ]);
  assertStaff(instructors);
  assertTermOpen(term);
  if (roundView(term, round).deadlinePassed) throw httpError(409, `${roundName(round)} registration has closed. Move its deadline to add a course.`);
  if (!course || course.isArchived) throw httpError(404, 'Course not found.');
  if (!(course.offeringSeasons || []).includes(E.SEASONS.SUMMER)) throw httpError(409, `${course.code} is not offered in summer.`);
  try {
    let offering;
    await mongoose.connection.transaction(async (session) => {
      // Writes to the term, so a price change at the same time waits for this course (changeSummerPrice).
      const current = await AcademicTerm.findOneAndUpdate({ _id: term._id }, { $currentDate: { updatedAt: true } }, { returnDocument: 'after', session }).lean();
      const pricePerHour = await summerPrice(current);
      const price = course.creditHours * pricePerHour;
      [offering] = await SummerOffering.create([{
        term: term._id, round, course: course._id, courseCode: course.code, courseName: course.name, creditHours: course.creditHours,
        maxStudents, pricePerHour, price, deposit: price / 2, instructors, createdBy: personSnapshot(admin),
      }], { session });
    });
    return offeringView(offering.toObject(), term);
  } catch (error) {
    if (error.code === 11000) throw httpError(409, `${course.code} is already in ${roundName(round)} of ${summerName(term)}.`);
    throw error;
  }
}

/**
 * PATCH /summer/admin/offerings/:id { maxStudents?, instructors? }. Seats can change at any time, but never below the
 * students who registered, counting those still paying their deposit. Staff change until the course is confirmed;
 * after that they are part of the course offering.
 */
export async function updateSummerOffering(id, body = {}) {
  const offeringId = validId(id, 'summer course');
  const changes = {};
  if (body.maxStudents !== undefined) changes.maxStudents = readMaxStudents(body.maxStudents);
  if (body.instructors !== undefined) changes.instructors = await readInstructors(body.instructors);
  if (!Object.keys(changes).length) throw httpError(400, 'Nothing to change.');
  const before = await SummerOffering.findById(offeringId).lean();
  if (!before) throw httpError(404, 'Summer course not found.');
  // Checkouts the student walked away from are settled first, so they do not keep seats.
  if (changes.maxStudents < before.maxStudents) await settleDeposits(offeringId);
  let result;
  await mongoose.connection.transaction(async (session) => {
    const offering = await SummerOffering.findById(offeringId).session(session);
    if (offering.status === O.CANCELLED) throw httpError(409, 'This summer course is cancelled.');
    if (changes.instructors && offering.status !== O.OPEN) throw httpError(409, 'The course is confirmed: change its doctors and TAs in the course offering.');
    if (changes.instructors) assertStaff(changes.instructors);
    if (changes.maxStudents !== undefined) {
      const { least, paying } = (await seatsNeeded([offering], session)).get(offeringId);
      if (changes.maxStudents < least) {
        const people = [
          offering.registeredCount > 0 && `${offering.registeredCount} student${offering.registeredCount === 1 ? ' has' : 's have'} registered`,
          paying > 0 && `${paying} ${paying === 1 ? 'is' : 'are'} still paying the deposit`,
        ].filter(Boolean).join(' and ');
        throw httpError(409, `${people}, so the maximum cannot be lower than ${least}.`);
      }
    }
    offering.set(changes);
    await offering.save({ session });
    const term = await AcademicTerm.findById(offering.term).session(session).lean();
    result = offeringView(offering.toObject(), term);
  });
  return result;
}

/** POST /summer/admin/offerings/:id/registration { open }: close registration early, or open it again. */
export async function setRegistrationOpen(id, body = {}) {
  if (typeof body.open !== 'boolean') throw httpError(400, 'open must be true or false.');
  const offering = await SummerOffering.findById(validId(id, 'summer course')).populate('term').lean();
  if (!offering) throw httpError(404, 'Summer course not found.');
  if (offering.status !== O.OPEN) throw httpError(409, `This summer course is already ${offering.status}.`);
  if (body.open && roundView(offering.term, offering.round).deadlinePassed) {
    throw httpError(409, `${roundName(offering.round)} registration has closed. Move its deadline to open the course again.`);
  }
  const updated = await SummerOffering.findOneAndUpdate(
    { _id: offering._id, status: O.OPEN },
    { $set: { registrationClosedAt: body.open ? null : new Date() } },
    { returnDocument: 'after' },
  ).lean();
  if (!updated) throw httpError(409, 'The course has already been decided.');
  return offeringView(updated, offering.term);
}

/** POST /summer/admin/offerings/:id/remind: remind the students who still owe the second half (once a day). */
export async function remindUnpaid(id) {
  const offering = await SummerOffering.findById(validId(id, 'summer course')).populate('term', 'name academicYear').lean();
  if (!offering) throw httpError(404, 'Summer course not found.');
  if (offering.status !== O.CONFIRMED) throw httpError(409, 'Nothing is due until the course is confirmed.');
  const owing = await SummerRegistration.find({ summerOffering: offering._id, status: S.BALANCE_DUE }).lean();
  if (!owing.length) throw httpError(409, 'Every student has paid in full.');
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const claimed = await SummerOffering.updateOne(
    { _id: offering._id, $or: [{ balanceReminderAt: null }, { balanceReminderAt: { $lt: dayAgo } }] },
    { $set: { balanceReminderAt: new Date() } },
  );
  if (!claimed.modifiedCount) throw httpError(409, 'The students were already reminded in the last 24 hours.');
  const key = `reminder-${Date.now()}`;
  await Promise.all(owing.map((reg) => notifyStudent(reg.student, {
    type: E.NOTIFICATION_TYPES.SUMMER_BALANCE_REMINDER, registrationId: reg._id, key,
    title: `Pay the rest of ${offering.courseCode}`,
    message: `${money(reg.balance, reg.currency)} is still due for ${offering.courseCode} (${summerName(offering.term)}, ${roundName(offering.round)}). You get your classes once it is paid.`,
  })));
  return { reminded: owing.length, courseCode: offering.courseCode };
}

/** GET /summer/admin/offerings/:id: the course and who registered (every registration, newest first). */
export async function getSummerOffering(id) {
  const offering = await SummerOffering.findById(validId(id, 'summer course')).populate('term').lean();
  if (!offering) throw httpError(404, 'Summer course not found.');
  const registrations = await SummerRegistration.find({ summerOffering: offering._id, status: { $ne: S.FAILED } })
    .populate('student', 'fullName studentId email major currentSemester').populate(POPULATE_CLASSES).sort({ createdAt: -1 }).lean();
  const payingCount = registrations.filter((r) => r.status === S.PAYING).length;
  const made = offering.courseOffering ? await CourseOffering.findById(offering.courseOffering).select('status instructors').lean() : null;
  return {
    ...offeringView(offering, offering.term, made),
    academicYear: offering.term.academicYear,
    summerStarted: summerStarted(offering.term),
    summerEnded: offering.term.termEnd <= new Date(),
    upcoming: isUpcoming(offering.term, await currentAcademicYear()),
    ...roundView(offering.term, offering.round),
    payingCount,
    leastStudents: Math.max(1, offering.registeredCount + payingCount),
    offeringStatus: made?.status ?? null,
    registrations: registrations.map((r) => ({
      ...registrationView(r),
      student: r.student
        ? { id: idOf(r.student._id), fullName: r.student.fullName, studentId: r.student.studentId, email: r.student.email, major: r.student.major, semester: r.student.currentSemester }
        : { fullName: r.studentSnapshot?.fullName, studentId: r.studentSnapshot?.studentId },
    })),
  };
}

/**
 * Looks up the card payments of a course that are still open and settles them. `cancel` closes the unfinished ones:
 * used once a course is decided or full, when they cannot count any more (an authorized card is released, never
 * charged); `reason` is what the student is told.
 * The caller's change stands even if Stripe cannot be reached; the payment is then settled when the student next
 * opens the page.
 */
async function settleDeposits(offeringId, { cancel = false, reason } = {}) {
  const open = await SummerRegistration.find({ summerOffering: offeringId, 'payments.status': P.INITIATED }).select('student payments').lean();
  await Promise.all(open.flatMap((reg) => reg.payments.filter((p) => p.status === P.INITIATED)
    .map((p) => resolveCardPayment(reg.student, reg._id, p._id, { cancel, reason })
      .catch((error) => console.error(`Summer payment ${p.reference} could not be settled: ${error.message}`)))));
}

async function lockOffering(id, session, allowed) {
  const offering = await SummerOffering.findById(validId(id, 'summer course')).session(session);
  if (!offering) throw httpError(404, 'Summer course not found.');
  if (!allowed.includes(offering.status)) throw httpError(409, `This summer course is already ${offering.status}.`);
  return offering;
}

/**
 * POST /summer/admin/offerings/:id/confirm: the course runs. Paid registrations owe the second half; a draft
 * course offering is made (or reused) in the summer term for the Administrator to give slots and publish.
 */
export async function confirmSummerOffering(admin, id) {
  let result;
  await mongoose.connection.transaction(async (session) => {
    const offering = await lockOffering(id, session, [O.OPEN]);
    if (offering.registeredCount < 1) throw httpError(409, 'No student has registered yet: cancel the course instead.');
    const term = await AcademicTerm.findById(offering.term).session(session).lean();
    const regs = await SummerRegistration.find({ summerOffering: offering._id, status: S.REGISTERED }).session(session);
    const students = await Student.find({ _id: { $in: regs.map((r) => r.student) } }).select('major currentSemester').session(session).lean();
    // Eligible groups: the majors and semesters of the students who registered (the summer course is theirs).
    const groups = [...new Map(students.filter((s) => E.PLACEMENT_MAJORS.includes(s.major))
      .map((s) => [`${s.major}|${s.currentSemester}`, { major: s.major, semester: s.currentSemester }])).values()];
    let courseOffering = await CourseOffering.findOne({ term: offering.term, course: offering.course }).session(session);
    if (!courseOffering) {
      [courseOffering] = await CourseOffering.create([{
        term: offering.term, course: offering.course, courseCode: offering.courseCode,
        eligibleGroups: groups, instructors: offering.instructors, status: E.PUBLICATION_STATUS.DRAFT, createdBy: admin._id,
      }], { session });
    } else {
      // Already made (for example by the other round): add the groups and staff it does not have yet.
      const known = new Set(courseOffering.eligibleGroups.map((g) => `${g.major}|${g.semester}`));
      courseOffering.eligibleGroups.push(...groups.filter((g) => !known.has(`${g.major}|${g.semester}`)));
      const staff = new Set(courseOffering.instructors.map((i) => idOf(i.instructorId)));
      courseOffering.instructors.push(...offering.instructors.filter((i) => !staff.has(idOf(i.instructorId))));
      await courseOffering.save({ session });
    }
    const now = new Date();
    offering.set({ status: O.CONFIRMED, decidedBy: personSnapshot(admin), decidedAt: now, courseOffering: courseOffering._id });
    await offering.save({ session });
    for (const reg of regs) {
      reg.status = S.BALANCE_DUE;
      // eslint-disable-next-line no-await-in-loop
      await reg.save({ session });
      // eslint-disable-next-line no-await-in-loop
      await notifyStudent(reg.student, {
        type: E.NOTIFICATION_TYPES.SUMMER_COURSE_CONFIRMED, registrationId: reg._id, key: 'confirmed',
        title: `${offering.courseCode} will run this summer`,
        message: `${offering.courseCode} (${summerName(term)}, ${roundName(offering.round)}) is confirmed. Pay the remaining ${money(reg.balance, reg.currency)} to complete your registration.`,
      }, session);
    }
    result = offeringView(offering.toObject(), term);
  });
  await settleDeposits(result.id, { cancel: true });
  return result;
}

/**
 * Puts everything a student paid for a summer course back in their wallet, frees their classes and saves the
 * registration (the caller sets its new status). Returns the amount.
 */
async function refundToWallet(reg, note, now, session) {
  const paid = reg.payments.filter((p) => p.status === P.SUCCEEDED);
  const amount = paid.reduce((sum, p) => sum + p.amount, 0);
  const updated = await Student.findOneAndUpdate({ _id: reg.student }, { $inc: { walletBalance: amount } }, { returnDocument: 'after', session }).select('walletBalance').lean();
  const reference = newReference();
  await WalletTransaction.create([{
    student: reg.student, type: E.WALLET_TX_TYPES.CREDIT, reason: E.WALLET_TX_REASONS.REFUND, amount,
    balanceAfter: updated.walletBalance, summerRegistration: reg._id, reference, note,
  }], { session });
  const classes = sectionIds(reg);
  if (classes.length) await adjustSeats(addSeatDeltas(new Map(), classes, []), session);
  reg.set({ refundedAt: now, sections: {}, classesAssignedAt: undefined });
  paid.forEach((p) => p.set({ failureReason: `Refunded to the wallet (${reference}).` }));
  await reg.save({ session });
  return amount;
}

/**
 * POST /summer/admin/offerings/:id/cancel { reason }: the course does not run, before or after it was confirmed, but
 * only until the summer term starts. Each student gets back what they paid (the deposit, or both halves), a second
 * half still being paid is closed, and their classes are released. Unless the other round still
 * uses it, a draft course offering nobody has set up yet is removed and a published one goes back to draft; `note`
 * says why when it has to stay published (the rules of Req 27).
 */
export async function cancelSummerOffering(admin, id, body = {}) {
  const reason = String(body.reason || '').trim();
  if (!reason) throw httpError(400, 'Give a reason for cancelling the course.');
  if (reason.length > 1000) throw httpError(400, 'The reason is limited to 1000 characters.');
  let result;
  let unused = null; // the course offering no summer round uses any more
  await mongoose.connection.transaction(async (session) => {
    unused = null;
    const offering = await lockOffering(id, session, [O.OPEN, O.CONFIRMED]);
    const term = await AcademicTerm.findById(offering.term).session(session).lean();
    const now = new Date();
    if (summerStarted(term, now)) throw httpError(409, `${summerName(term)} has started, so ${offering.courseCode} can no longer be cancelled.`);
    const regs = await SummerRegistration.find({ summerOffering: offering._id, status: { $in: E.SUMMER_SEATED_REGISTRATIONS } }).session(session);
    for (const reg of regs) {
      const inFull = reg.status === S.PAID;
      reg.status = S.REFUNDED;
      // eslint-disable-next-line no-await-in-loop
      const amount = await refundToWallet(reg, `Refund: ${offering.courseCode} summer course cancelled`, now, session);
      // eslint-disable-next-line no-await-in-loop
      await notifyStudent(reg.student, {
        type: E.NOTIFICATION_TYPES.SUMMER_COURSE_CANCELLED, registrationId: reg._id, key: 'cancelled',
        title: `${offering.courseCode} summer course cancelled`,
        message: `${offering.courseCode} (${summerName(term)}, ${roundName(offering.round)}) will not run: ${sentence(reason)} ${inFull ? 'The full' : 'Your deposit of'} ${money(amount, reg.currency)} was refunded to your wallet.`,
      }, session);
    }
    if (offering.courseOffering) {
      const sections = await Section.exists({ offering: offering.courseOffering }).session(session);
      const otherRound = await SummerOffering.exists({ courseOffering: offering.courseOffering, status: O.CONFIRMED, _id: { $ne: offering._id } }).session(session);
      if (!sections && !otherRound) {
        const { deletedCount } = await CourseOffering.deleteOne({ _id: offering.courseOffering, status: E.PUBLICATION_STATUS.DRAFT }, { session });
        if (deletedCount) offering.courseOffering = null;
      }
      if (!otherRound) unused = offering.courseOffering;
    }
    offering.set({ status: O.CANCELLED, decidedBy: personSnapshot(admin), decidedAt: now, cancelReason: reason, registeredCount: 0 });
    await offering.save({ session });
    result = { ...offeringView(offering.toObject(), term), refunded: regs.length };
  });
  await settleDeposits(result.id, { cancel: true, reason: `${result.courseCode} was cancelled. Nothing was charged.` });
  if (unused && await CourseOffering.exists({ _id: unused, status: E.PUBLICATION_STATUS.PUBLISHED })) {
    try {
      await setPublished(unused, false, admin);
      result.note = 'Its course offering is back to draft.';
    } catch (err) {
      if (!err.status) throw err;
      result.note = `Its course offering stays published: ${sentence(err.message)}`;
    }
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* Student                                                             */
/* ------------------------------------------------------------------ */

/**
 * GET /summer/mine: the summer of the academic year the student is in, with the open courses they are eligible for,
 * grouped by round with the hour cap, and their registrations.
 */
export async function studentSummary(user) {
  const student = await loadStudent(user._id);
  const now = new Date();
  const year = await currentAcademicYear();
  const terms = await AcademicTerm.find({ season: E.SEASONS.SUMMER, academicYear: year, termEnd: { $gt: now } }).lean(); // one at most
  const termIds = terms.map((t) => t._id);
  const [offerings, registrations, passed, cap] = await Promise.all([
    SummerOffering.find({ term: { $in: termIds }, status: { $in: [O.OPEN, O.CONFIRMED] } }).lean(),
    SummerRegistration.find({ student: student._id }).populate(POPULATE_CLASSES).sort({ createdAt: -1 }).lean(),
    passedCourseIds(student._id),
    summerHourCap(student),
  ]);
  const courses = await Course.find({ _id: { $in: offerings.map((o) => o.course) } }).lean();
  const courseById = new Map(courses.map((c) => [idOf(c._id), c]));
  const myLive = new Map(registrations.filter((r) => E.SUMMER_LIVE_REGISTRATIONS.includes(r.status)).map((r) => [idOf(r.summerOffering), r]));

  // Courses the student holds in a summer: not offered again in its other round.
  const held = new Set(registrations.filter((r) => E.SUMMER_SEATED_REGISTRATIONS.includes(r.status)).map((r) => `${idOf(r.term)}|${r.courseCode}`));

  const rounds = terms.flatMap((term) => E.SUMMER_ROUNDS.map((round) => {
    const used = registrations
      .filter((r) => idOf(r.term) === idOf(term._id) && r.round === round && E.SUMMER_SEATED_REGISTRATIONS.includes(r.status))
      .reduce((sum, r) => sum + r.creditHours, 0);
    const items = offerings
      .filter((o) => idOf(o.term) === idOf(term._id) && o.round === round)
      // Only the courses this student can take (and any they already hold a place in).
      .filter((o) => myLive.has(idOf(o._id)) || (!registrationClosedReason(o, term) && courseById.has(idOf(o.course)) && !held.has(`${idOf(term._id)}|${o.courseCode}`)
        && !summerIneligibility(courseById.get(idOf(o.course)), student, passed)))
      .sort((a, b) => a.courseCode.localeCompare(b.courseCode))
      .map((o) => ({ ...offeringView(o, term), myRegistration: myLive.has(idOf(o._id)) ? registrationView(myLive.get(idOf(o._id))) : null }));
    return { termId: idOf(term._id), termName: summerName(term), ...roundView(term, round), cap, used, offerings: items };
  }));

  return {
    summer: year ? `Summer ${summerYear(year)}` : null,
    rounds,
    registrations: await Promise.all(latestPerCourse(registrations).map(async (r) => {
      const o = await SummerOffering.findById(r.summerOffering).populate('term').lean();
      return {
        ...registrationView(r), courseName: o?.courseName ?? null, termName: summerName(o?.term) ?? null, offeringStatus: o?.status ?? null,
        // Only until the course is confirmed and while the round's registration is open.
        canWithdraw: r.status === S.REGISTERED && Boolean(o?.term) && !roundView(o.term, r.round).deadlinePassed,
      };
    })),
    // Decides whether paying from the wallet is offered.
    walletBalance: student.walletBalance || 0,
    cardPayments: gatewayConfigured(),
  };
}

/**
 * One row per course and summer: a student who withdrew and registered again sees only their latest attempt.
 * `registrations` are newest first. Each attempt stays its own record (its payments and refund belong to it).
 */
function latestPerCourse(registrations) {
  const seen = new Set();
  return registrations.filter((r) => {
    const key = `${idOf(r.term)}|${r.courseCode}`;
    if (r.status === S.FAILED || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const limitReached = (code) => `Course limit reached: ${code} is full.`;

/** Once the last seat is taken, students who have not paid yet can no longer pay: their card checkouts are closed. */
async function closePaymentsIfFull(offeringId) {
  const full = await SummerOffering.findOne({ _id: offeringId, status: O.OPEN, $expr: { $gte: ['$registeredCount', '$maxStudents'] } }).select('courseCode').lean();
  if (full) await settleDeposits(offeringId, { cancel: true, reason: `${limitReached(full.courseCode)} Nothing was charged.` });
}

/** Takes the seat (conditional $inc) and tells the Administrator when the course becomes full. */
async function takeSeat(offering, term, session) {
  const updated = await SummerOffering.findOneAndUpdate(
    { _id: offering._id, status: O.OPEN, $expr: { $lt: ['$registeredCount', '$maxStudents'] } },
    { $inc: { registeredCount: 1 } },
    { new: true, session },
  );
  if (!updated) throw httpError(409, limitReached(offering.courseCode));
  if (updated.registeredCount === updated.maxStudents) await notifyCourseFull(updated, term, session);
  return updated;
}

/** Debits the wallet (conditional $inc, never negative) and records the WalletTransaction. */
async function debitWallet(studentId, amount, registrationId, note, session) {
  const updated = await Student.findOneAndUpdate(
    { _id: studentId, walletBalance: { $gte: amount } },
    { $inc: { walletBalance: -amount } },
    { new: true, session },
  ).select('walletBalance').lean();
  if (!updated) throw httpError(402, 'Your wallet balance is not enough. Pay by card instead.');
  const reference = newReference();
  const [tx] = await WalletTransaction.create([{
    student: studentId, type: E.WALLET_TX_TYPES.DEBIT, reason: E.WALLET_TX_REASONS.PAYMENT, amount,
    balanceAfter: updated.walletBalance, summerRegistration: registrationId, reference, note,
  }], { session });
  return { tx, reference };
}

async function loadOfferingContext(offeringId, session = null) {
  const offering = await SummerOffering.findById(validId(offeringId, 'summer course')).session(session).lean();
  if (!offering) throw httpError(404, 'Summer course not found.');
  const [term, course] = await Promise.all([
    AcademicTerm.findById(offering.term).session(session).lean(),
    Course.findById(offering.course).session(session).lean(),
  ]);
  return { offering, term, course };
}

/** Marks a deposit as paid inside `session`: seat, status, notification. Re-checks every rule first. */
async function applyDeposit({ registration, payment, studentId, session, alreadyPaidNote }) {
  // Write to the student first: two deposits of one student then run one after the other, so both cannot pass
  // the hour cap (or the one-round-per-course rule) from the same old reading.
  await Student.updateOne({ _id: studentId }, { $currentDate: { updatedAt: true } }, { session });
  const { offering, term, course } = await loadOfferingContext(registration.summerOffering, session);
  const student = await loadStudent(studentId, session);
  await assertCanTake({
    offering, student, course, term, registrationId: registration._id, startedAt: registration.createdAt, session,
  });
  await takeSeat(offering, term, session);
  const now = new Date();
  payment.set({ status: P.SUCCEEDED, paidAt: now });
  registration.set({ status: S.REGISTERED, registeredAt: now });
  await registration.save({ session });
  await notifyStudent(studentId, {
    type: E.NOTIFICATION_TYPES.SUMMER_REGISTERED, registrationId: registration._id, key: 'registered',
    title: `Registered for ${offering.courseCode} this summer`,
    message: `You are registered for ${offering.courseCode} (${summerName(term)}, ${roundName(offering.round)}). Deposit paid: ${money(registration.deposit, registration.currency)}${alreadyPaidNote || ''}. The remaining ${money(registration.balance, registration.currency)} is due if the course is confirmed.`,
  }, session);
}

/** Marks the second half as paid inside `session`. */
async function applyBalance({ registration, payment, studentId, session }) {
  if (registration.status !== S.BALANCE_DUE) throw httpError(409, 'Nothing is due on this registration.');
  const offering = await SummerOffering.findById(registration.summerOffering).populate('term', 'name academicYear').session(session).lean();
  if (offering.status !== O.CONFIRMED) throw httpError(409, 'The course is no longer confirmed.');
  const now = new Date();
  payment.set({ status: P.SUCCEEDED, paidAt: now });
  registration.set({ status: S.PAID, paidAt: now });
  await registration.save({ session });
  await notifyStudent(studentId, {
    type: E.NOTIFICATION_TYPES.SUMMER_REGISTERED, registrationId: registration._id, key: 'paid',
    title: `${offering.courseCode} fully paid`,
    message: `Your place in ${offering.courseCode} (${summerName(offering.term)}, ${roundName(offering.round)}) is fully paid.`,
  }, session);
}

/** Opens a Stripe checkout for one payment of a registration and returns its URL. */
async function openCheckout(registration, payment, student, description) {
  const returnUrl = (outcome) => `${clientUrl()}/student/summer?checkout=${outcome}&registration=${registration._id}`;
  let checkout;
  try {
    checkout = await createCheckout({
      recordId: idOf(payment._id), requestId: idOf(registration._id), studentId: idOf(student._id),
      amount: payment.amount, currency: registration.currency, description: `${description} (${payment.reference})`,
      customerEmail: student.email, successUrl: returnUrl('return'), cancelUrl: returnUrl('cancel'),
    });
  } catch (error) {
    await settleUnsuccessful(registration._id, payment._id, P.FAILED, `The payment page could not be opened: ${error.message}`);
    throw error;
  }
  await SummerRegistration.updateOne({ _id: registration._id, 'payments._id': payment._id }, { $set: { 'payments.$.gatewaySessionId': checkout.id } });
  return checkout.url;
}

/** A card attempt that did not succeed: the payment is Failed / Cancelled; a deposit attempt fails the registration. */
async function settleUnsuccessful(registrationId, paymentId, status, reason) {
  await mongoose.connection.transaction(async (session) => {
    const reg = await SummerRegistration.findById(registrationId).session(session);
    const payment = reg?.payments.id(paymentId);
    if (!payment || payment.status !== P.INITIATED) return;
    payment.set({ status, failureReason: reason || (status === P.FAILED ? 'The card payment was declined.' : 'The card payment was cancelled.') });
    if (payment.kind === E.SUMMER_PAYMENT_KINDS.DEPOSIT && reg.status === S.PAYING) reg.status = S.FAILED;
    await reg.save({ session });
  });
}

/**
 * Reads a card attempt's real state from Stripe and settles it: authorized -> apply in a transaction and capture;
 * declined / cancelled -> settle unsuccessful; still open -> { pending: true } (or closed first when `cancel`).
 */
async function resolveCardPayment(userId, registrationId, paymentId, { cancel = false, reason } = {}) {
  const reg = await SummerRegistration.findOne({ _id: registrationId, student: userId }).lean();
  const payment = reg?.payments.find((p) => idOf(p._id) === idOf(paymentId));
  if (!payment) throw httpError(404, 'Payment attempt not found.');
  if (payment.status !== P.INITIATED) return { registration: registrationView(reg) };
  if (!payment.gatewaySessionId) {
    await settleUnsuccessful(reg._id, payment._id, P.FAILED, 'The payment page could not be opened.');
    return { registration: registrationView(await SummerRegistration.findById(reg._id).lean()) };
  }
  let checkout = await readCheckout(payment.gatewaySessionId);
  if (checkout.state === 'open' && cancel) {
    await expireCheckout(payment.gatewaySessionId);
    checkout = await readCheckout(payment.gatewaySessionId);
  }
  if (checkout.state === 'open') return { registration: registrationView(reg), pending: true };
  if (checkout.state !== 'authorized') {
    const declined = checkout.state === 'declined';
    await settleUnsuccessful(reg._id, payment._id, declined ? P.FAILED : P.CANCELLED,
      declined && checkout.declineMessage ? `The card payment was declined: ${checkout.declineMessage}` : reason);
    return { registration: registrationView(await SummerRegistration.findById(reg._id).lean()) };
  }
  try {
    await mongoose.connection.transaction(async (session) => {
      const registration = await SummerRegistration.findById(reg._id).session(session);
      const pay = registration.payments.id(payment._id);
      if (pay.status !== P.INITIATED) return;
      if (checkout.amount !== toMinorUnits(pay.amount)) throw httpError(409, 'The amount authorized on the payment page does not match.');
      pay.set({ paymentIntentId: checkout.paymentIntentId });
      if (pay.kind === E.SUMMER_PAYMENT_KINDS.DEPOSIT) await applyDeposit({ registration, payment: pay, studentId: userId, session });
      else await applyBalance({ registration, payment: pay, studentId: userId, session });
      // Last step before commit: take the money. A failure here rolls the registration back.
      if (!checkout.captured) await capturePayment(checkout.paymentIntentId, idOf(pay._id));
    });
  } catch (error) {
    if (error.status && error.status < 500) {
      await releasePayment(checkout.paymentIntentId);
      await settleUnsuccessful(reg._id, payment._id, P.FAILED, `${error.message} Your card was not charged.`);
      return { registration: registrationView(await SummerRegistration.findById(reg._id).lean()), error: `${error.message} Your card was not charged.` };
    }
    throw error;
  }
  if (payment.kind === E.SUMMER_PAYMENT_KINDS.DEPOSIT) await closePaymentsIfFull(reg.summerOffering);
  return { registration: registrationView(await SummerRegistration.findById(reg._id).lean()) };
}

/** An unfinished card checkout for the same summer course is settled before a new attempt starts. */
async function settleEarlierAttempts(userId, offeringId) {
  const open = await SummerRegistration.find({ student: userId, summerOffering: offeringId, status: S.PAYING }).lean();
  for (const reg of open) {
    for (const pay of reg.payments.filter((p) => p.status === P.INITIATED)) {
      // eslint-disable-next-line no-await-in-loop
      await resolveCardPayment(userId, reg._id, pay._id, { cancel: true });
    }
  }
}

function paymentMethod(body) {
  const method = body?.method;
  if (![E.PAYMENT_METHODS.WALLET, E.PAYMENT_METHODS.GATEWAY].includes(method)) throw httpError(400, 'method must be "wallet" or "gateway".');
  if (method === E.PAYMENT_METHODS.GATEWAY && !gatewayConfigured()) {
    throw httpError(503, 'Card payments are not available: the Stripe test gateway is not configured on the server.');
  }
  return method;
}

/**
 * POST /summer/registrations { summerOfferingId, method: 'wallet' | 'gateway' }: register by paying the deposit.
 * Wallet: done at once. Card: returns { checkoutUrl }; the student is registered once Stripe confirms.
 */
export async function register(user, body = {}) {
  const method = paymentMethod(body);
  const { offering, term, course } = await loadOfferingContext(body.summerOfferingId);
  const student = await loadStudent(user._id);
  await settleEarlierAttempts(student._id, offering._id);
  // Fail early with a clear reason (everything is checked again when the deposit is applied).
  await assertCanTake({ offering, student, course, term });
  if (offering.registeredCount >= offering.maxStudents) throw httpError(409, limitReached(offering.courseCode));

  const base = {
    summerOffering: offering._id, term: offering.term, round: offering.round, student: student._id,
    studentSnapshot: personSnapshot(student), courseCode: offering.courseCode, creditHours: offering.creditHours,
    deposit: offering.deposit, balance: offering.price - offering.deposit, currency: offering.currency,
  };
  const reference = newReference();
  if (method === E.PAYMENT_METHODS.WALLET) {
    let result;
    try {
      await mongoose.connection.transaction(async (session) => {
        const [registration] = await SummerRegistration.create([{ ...base, status: S.PAYING }], { session });
        const { tx } = await debitWallet(student._id, offering.deposit, registration._id, `Deposit: ${offering.courseCode} summer course`, session);
        registration.payments.push({ kind: E.SUMMER_PAYMENT_KINDS.DEPOSIT, method, amount: offering.deposit, reference: tx.reference, walletTransaction: tx._id });
        await applyDeposit({ registration, payment: registration.payments.at(-1), studentId: student._id, session, alreadyPaidNote: ' from your wallet' });
        result = { registration: registrationView(registration.toObject()) };
      });
      await closePaymentsIfFull(offering._id);
    } catch (error) {
      if (error.code === 11000) throw httpError(409, `You already have a registration for ${offering.courseCode}.`);
      throw error;
    }
    return result;
  }

  let registration;
  try {
    registration = await SummerRegistration.create({
      ...base, status: S.PAYING,
      payments: [{ kind: E.SUMMER_PAYMENT_KINDS.DEPOSIT, method, amount: offering.deposit, reference }],
    });
  } catch (error) {
    if (error.code === 11000) throw httpError(409, `You already have a registration for ${offering.courseCode}.`);
    throw error;
  }
  const checkoutUrl = await openCheckout(registration, registration.payments[0], student, `Summer deposit: ${offering.courseCode}`);
  return { registration: registrationView(registration.toObject()), checkoutUrl };
}

/** POST /summer/registrations/:id/pay { method }: pay the second half once the course is confirmed. */
export async function payBalance(user, id, body = {}) {
  const method = paymentMethod(body);
  const regId = validId(id, 'registration');
  const existing = await SummerRegistration.findOne({ _id: regId, student: user._id }).lean();
  if (!existing) throw httpError(404, 'Registration not found.');
  for (const pay of existing.payments.filter((p) => p.kind === E.SUMMER_PAYMENT_KINDS.BALANCE && p.status === P.INITIATED)) {
    // eslint-disable-next-line no-await-in-loop
    const settled = await resolveCardPayment(user._id, regId, pay._id, { cancel: true });
    if (settled.registration.status === S.PAID) return settled;
  }
  const student = await loadStudent(user._id);
  if (method === E.PAYMENT_METHODS.WALLET) {
    let result;
    await mongoose.connection.transaction(async (session) => {
      const registration = await SummerRegistration.findOne({ _id: regId, student: user._id }).session(session);
      if (registration?.status !== S.BALANCE_DUE) throw httpError(409, 'Nothing is due on this registration.');
      const { tx } = await debitWallet(student._id, registration.balance, registration._id, `Balance: ${registration.courseCode} summer course`, session);
      registration.payments.push({ kind: E.SUMMER_PAYMENT_KINDS.BALANCE, method, amount: registration.balance, reference: tx.reference, walletTransaction: tx._id });
      await applyBalance({ registration, payment: registration.payments.at(-1), studentId: student._id, session });
      result = { registration: registrationView(registration.toObject()) };
    });
    return result;
  }
  // Card: one attempt at a time (the update only matches while no balance attempt is open).
  const reference = newReference();
  const updated = await SummerRegistration.findOneAndUpdate(
    { _id: regId, student: user._id, status: S.BALANCE_DUE, payments: { $not: { $elemMatch: { kind: E.SUMMER_PAYMENT_KINDS.BALANCE, status: P.INITIATED } } } },
    { $push: { payments: { kind: E.SUMMER_PAYMENT_KINDS.BALANCE, method, amount: existing.balance, reference } } },
    { new: true },
  );
  if (!updated) throw httpError(409, 'Nothing is due on this registration, or a card payment is already in progress.');
  const checkoutUrl = await openCheckout(updated, updated.payments.at(-1), student, `Summer balance: ${updated.courseCode}`);
  return { registration: registrationView(updated.toObject()), checkoutUrl };
}

/** POST /summer/registrations/:id/confirm-payment { cancelled? }: the student is back from Stripe; read the real outcome. */
export async function confirmCardPayment(user, id, body = {}) {
  const regId = validId(id, 'registration');
  const reg = await SummerRegistration.findOne({ _id: regId, student: user._id }).lean();
  if (!reg) throw httpError(404, 'Registration not found.');
  const open = reg.payments.filter((p) => p.method === E.PAYMENT_METHODS.GATEWAY && p.status === P.INITIATED).at(-1);
  if (!open) {
    // Settled while the student was on Stripe's page (the course filled up or was cancelled); say why.
    const last = reg.payments.filter((p) => p.method === E.PAYMENT_METHODS.GATEWAY).at(-1);
    const unpaid = last && last.status !== P.SUCCEEDED && last.failureReason;
    return { registration: registrationView(reg), ...(unpaid ? { error: last.failureReason } : {}) };
  }
  return resolveCardPayment(user._id, regId, open._id, { cancel: body.cancelled === true });
}

/**
 * POST /summer/registrations/:id/withdraw: the student gives up their place while the course is not confirmed yet
 * and the round's registration is still open.
 * Their seat is freed and the deposit goes back to their wallet. Once confirmed they stay in (the second half is due).
 */
export async function withdraw(user, id) {
  const regId = validId(id, 'registration');
  const existing = await SummerRegistration.findOne({ _id: regId, student: user._id }).lean();
  if (!existing) throw httpError(404, 'Registration not found.');
  let result;
  await mongoose.connection.transaction(async (session) => {
    const registration = await SummerRegistration.findById(regId).session(session);
    // Once the Administrator confirms the course the student is in for good: no withdrawing (the second half is due).
    if ([S.BALANCE_DUE, S.PAID].includes(registration.status)) throw httpError(409, `${registration.courseCode} is confirmed, so you can no longer withdraw.`);
    if (registration.status !== S.REGISTERED) throw httpError(409, 'You no longer hold a place in this course.');
    const now = new Date();
    const term = await AcademicTerm.findById(registration.term).session(session).lean();
    if (roundView(term, registration.round).deadlinePassed) throw httpError(409, `${roundName(registration.round)} registration has closed, so you can no longer withdraw.`);
    await SummerOffering.updateOne({ _id: registration.summerOffering, registeredCount: { $gt: 0 } }, { $inc: { registeredCount: -1 } }, { session });
    registration.set({ status: S.WITHDRAWN, withdrawnAt: now });
    const refunded = await refundToWallet(registration, `Refund: withdrew from ${registration.courseCode} summer course`, now, session);
    result = {
      message: `You withdrew from ${registration.courseCode}. ${money(refunded, registration.currency)} is back in your wallet.`,
      refunded, registration: registrationView(registration.toObject()),
    };
  });
  return result;
}
