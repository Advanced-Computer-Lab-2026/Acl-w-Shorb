/**
 * Summer course registration (Sprint 3 extra feature).
 *
 *   Administrator  opens a summer course (term, Round 1 or 2, course, maximum students), sees who registered,
 *                  then confirms it (the other half becomes due; a draft course offering is made for the summer
 *                  term) or cancels it (every deposit goes back to the student's wallet).
 *   Student        sees only the summer courses they are eligible for (offered in summer, prerequisites passed,
 *                  not already passed, their major) and registers by paying the deposit, half the price.
 *                  Paying: the wallet when its balance is enough, otherwise the card (Stripe test checkout, R91).
 *                  A student may withdraw a registration, but the deposit is not refunded.
 *   Hour cap       per round: 10 hours, 12 in the student's last summer (semester 8), 8 on probation (settings).
 *   Price          credit hours x pricing.summerPerHour (EGP 3,000); deposit = half, balance = the other half.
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
  AcademicTerm, Course, CourseAttempt, CourseOffering, Staff, Student, SummerOffering, SummerRegistration, WalletTransaction,
} from '../models/index.js';
import httpError from '../utils/httpError.js';
import personSnapshot from '../utils/personSnapshot.js';
import { getSetting } from './settingsService.js';
import { createNotification } from './notificationService.js';
import {
  capturePayment, createCheckout, expireCheckout, gatewayConfigured, readCheckout, releasePayment, toMinorUnits,
} from './paymentGatewayService.js';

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

async function passedCourseIds(studentId, session = null) {
  const ids = await CourseAttempt.distinct('course', { student: studentId, result: E.ATTEMPT_RESULTS.PASSED }).session(session);
  return new Set(ids.map(String));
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
  if (new Date() > term.termEnd) throw httpError(409, `${term.name} has already ended.`);
}

/** Everything that must still hold when a deposit is applied (checked again inside the transaction). */
async function assertCanTake({ offering, student, course, term, registrationId = null, session = null }) {
  assertCanRegister(student);
  assertTermOpen(term);
  if (offering.status !== O.OPEN) throw httpError(409, `${offering.courseCode} is no longer open for registration.`);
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
      message: `${offering.courseCode} (${term.name}, ${roundName(offering.round)}) is full: ${offering.registeredCount} of ${offering.maxStudents} students registered.`,
      entity: { kind: 'SummerOffering', id: offering._id }, link: `/admin/summer/${offering._id}`,
      dedupeKey: `summer-full:${offering._id}:${admin._id}`,
    }, { session });
  }
}

/* ------------------------------------------------------------------ */
/* Views                                                               */
/* ------------------------------------------------------------------ */

const offeringView = (o, term) => ({
  id: idOf(o._id),
  term: term ? { id: idOf(term._id), name: term.name } : idOf(o.term),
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
  payments: (r.payments || []).map((p) => ({
    id: idOf(p._id), kind: p.kind, method: p.method, amount: p.amount, status: p.status, reference: p.reference ?? null,
    paidAt: p.paidAt ?? null, failureReason: p.failureReason ?? null,
  })),
});

/* ------------------------------------------------------------------ */
/* Administrator                                                       */
/* ------------------------------------------------------------------ */

/** GET /summer/admin/options: summer terms that have not ended, and the courses offered in summer. */
export async function adminOptions() {
  const now = new Date();
  const [terms, courses] = await Promise.all([
    AcademicTerm.find({ season: E.SEASONS.SUMMER, termEnd: { $gt: now } }).sort({ termStart: 1 }).select('name academicYear season').lean(),
    Course.find({ offeringSeasons: E.SEASONS.SUMMER, isArchived: { $ne: true } }).sort({ code: 1 }).select('code name creditHours').lean(),
  ]);
  const pricePerHour = Number(await getSetting('pricing.summerPerHour'));
  return {
    terms: terms.map((t) => ({ id: idOf(t._id), name: t.name })),
    courses: courses.map((c) => ({ id: idOf(c._id), code: c.code, name: c.name, creditHours: c.creditHours })),
    rounds: E.SUMMER_ROUNDS,
    pricePerHour,
  };
}

/** POST /summer/admin/offerings { termId, round, courseId, maxStudents } */
export async function createSummerOffering(admin, body = {}) {
  const termId = validId(body.termId, 'term');
  const courseId = validId(body.courseId, 'course');
  const round = Number(body.round);
  if (!E.SUMMER_ROUNDS.includes(round)) throw httpError(400, 'Round must be 1 or 2.');
  const maxStudents = Number(body.maxStudents);
  if (!Number.isInteger(maxStudents) || maxStudents < 1 || maxStudents > 1000) throw httpError(400, 'The maximum number of students must be a whole number from 1 to 1000.');
  const [term, course] = await Promise.all([AcademicTerm.findById(termId).lean(), Course.findById(courseId).lean()]);
  if (!term) throw httpError(404, 'Term not found.');
  assertTermOpen(term);
  if (!course || course.isArchived) throw httpError(404, 'Course not found.');
  if (!(course.offeringSeasons || []).includes(E.SEASONS.SUMMER)) throw httpError(409, `${course.code} is not offered in summer.`);
  const pricePerHour = Number(await getSetting('pricing.summerPerHour'));
  const price = course.creditHours * pricePerHour;
  try {
    const offering = await SummerOffering.create({
      term: term._id, round, course: course._id, courseCode: course.code, courseName: course.name, creditHours: course.creditHours,
      maxStudents, pricePerHour, price, deposit: price / 2, createdBy: personSnapshot(admin),
    });
    return offeringView(offering.toObject(), term);
  } catch (error) {
    if (error.code === 11000) throw httpError(409, `${course.code} is already open in ${term.name}, ${roundName(round)}.`);
    throw error;
  }
}

/** GET /summer/admin/offerings: every summer course with its registrations count; open ones (to decide) first. */
export async function listSummerOfferings() {
  const offerings = await SummerOffering.find({}).populate('term', 'name').sort({ round: 1, courseCode: 1 }).lean();
  const order = [O.OPEN, O.CONFIRMED, O.CANCELLED];
  offerings.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status)); // stable: keeps round and code
  return offerings.map((o) => offeringView(o, o.term));
}

/** GET /summer/admin/offerings/:id: the course and who registered (every registration, newest first). */
export async function getSummerOffering(id) {
  const offering = await SummerOffering.findById(validId(id, 'summer course')).populate('term', 'name').lean();
  if (!offering) throw httpError(404, 'Summer course not found.');
  const registrations = await SummerRegistration.find({ summerOffering: offering._id, status: { $ne: S.FAILED } })
    .populate('student', 'fullName studentId email major currentSemester').sort({ createdAt: -1 }).lean();
  return {
    ...offeringView(offering, offering.term),
    registrations: registrations.map((r) => ({
      ...registrationView(r),
      student: r.student
        ? { id: idOf(r.student._id), fullName: r.student.fullName, studentId: r.student.studentId, email: r.student.email, major: r.student.major, semester: r.student.currentSemester }
        : { fullName: r.studentSnapshot?.fullName, studentId: r.studentSnapshot?.studentId },
    })),
  };
}

/**
 * Once a course is decided, deposits still on the card page cannot count any more: each checkout is closed (an
 * authorized card is released, never charged). The decision stands even if Stripe cannot be reached; the attempt
 * is then settled when the student next opens the page.
 */
async function closeUnfinishedDeposits(offeringId) {
  const paying = await SummerRegistration.find({ summerOffering: offeringId, status: S.PAYING }).select('student payments').lean();
  await Promise.all(paying.flatMap((reg) => reg.payments.filter((p) => p.status === P.INITIATED)
    .map((p) => resolveCardPayment(reg.student, reg._id, p._id, { cancel: true })
      .catch((error) => console.error(`Summer deposit ${p.reference} could not be closed: ${error.message}`)))));
}

async function lockOpenOffering(id, session) {
  const offering = await SummerOffering.findById(validId(id, 'summer course')).session(session);
  if (!offering) throw httpError(404, 'Summer course not found.');
  if (offering.status !== O.OPEN) throw httpError(409, `This summer course is already ${offering.status}.`);
  return offering;
}

/**
 * POST /summer/admin/offerings/:id/confirm: the course runs. Paid registrations owe the second half; a draft
 * course offering is made (or reused) in the summer term for the Administrator to give slots and publish.
 */
export async function confirmSummerOffering(admin, id) {
  let result;
  await mongoose.connection.transaction(async (session) => {
    const offering = await lockOpenOffering(id, session);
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
        eligibleGroups: groups, status: E.PUBLICATION_STATUS.DRAFT, createdBy: admin._id,
      }], { session });
    } else {
      // Already made (for example by the other round): add the groups it does not have yet.
      const known = new Set(courseOffering.eligibleGroups.map((g) => `${g.major}|${g.semester}`));
      const missing = groups.filter((g) => !known.has(`${g.major}|${g.semester}`));
      if (missing.length) {
        courseOffering.eligibleGroups.push(...missing);
        await courseOffering.save({ session });
      }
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
        message: `${offering.courseCode} (${term.name}, ${roundName(offering.round)}) is confirmed. Pay the remaining ${money(reg.balance, reg.currency)} to complete your registration.`,
      }, session);
    }
    result = offeringView(offering.toObject(), term);
  });
  await closeUnfinishedDeposits(result.id);
  return result;
}

/** POST /summer/admin/offerings/:id/cancel { reason }: the course does not run; every deposit goes back to the wallet. */
export async function cancelSummerOffering(admin, id, body = {}) {
  const reason = String(body.reason || '').trim();
  if (!reason) throw httpError(400, 'Give a reason for cancelling the course.');
  if (reason.length > 1000) throw httpError(400, 'The reason is limited to 1000 characters.');
  let result;
  await mongoose.connection.transaction(async (session) => {
    const offering = await lockOpenOffering(id, session);
    const term = await AcademicTerm.findById(offering.term).session(session).lean();
    const now = new Date();
    const regs = await SummerRegistration.find({ summerOffering: offering._id, status: S.REGISTERED }).session(session);
    for (const reg of regs) {
      // eslint-disable-next-line no-await-in-loop
      const updated = await Student.findOneAndUpdate({ _id: reg.student }, { $inc: { walletBalance: reg.deposit } }, { new: true, session }).select('walletBalance').lean();
      const reference = newReference();
      // eslint-disable-next-line no-await-in-loop
      await WalletTransaction.create([{
        student: reg.student, type: E.WALLET_TX_TYPES.CREDIT, reason: E.WALLET_TX_REASONS.REFUND, amount: reg.deposit,
        balanceAfter: updated.walletBalance, summerRegistration: reg._id, reference,
        note: `Deposit refund: ${offering.courseCode} summer course cancelled`,
      }], { session });
      reg.set({ status: S.REFUNDED, refundedAt: now });
      const deposit = reg.payments.find((p) => p.kind === E.SUMMER_PAYMENT_KINDS.DEPOSIT && p.status === P.SUCCEEDED);
      if (deposit) deposit.set({ failureReason: `Refunded to the wallet (${reference}).` });
      // eslint-disable-next-line no-await-in-loop
      await reg.save({ session });
      // eslint-disable-next-line no-await-in-loop
      await notifyStudent(reg.student, {
        type: E.NOTIFICATION_TYPES.SUMMER_COURSE_CANCELLED, registrationId: reg._id, key: 'cancelled',
        title: `${offering.courseCode} summer course cancelled`,
        message: `${offering.courseCode} (${term.name}, ${roundName(offering.round)}) will not run: ${sentence(reason)} Your deposit of ${money(reg.deposit, reg.currency)} was refunded to your wallet.`,
      }, session);
    }
    offering.set({ status: O.CANCELLED, decidedBy: personSnapshot(admin), decidedAt: now, cancelReason: reason, registeredCount: 0 });
    await offering.save({ session });
    result = { ...offeringView(offering.toObject(), term), refunded: regs.length };
  });
  await closeUnfinishedDeposits(result.id);
  return result;
}

/* ------------------------------------------------------------------ */
/* Student                                                             */
/* ------------------------------------------------------------------ */

/**
 * GET /summer/mine: the open summer courses the student is eligible for, grouped by round with the hour cap,
 * their registrations, and their wallet (balance and history) once they have a registration.
 */
export async function studentSummary(user) {
  const student = await loadStudent(user._id);
  const now = new Date();
  const terms = await AcademicTerm.find({ season: E.SEASONS.SUMMER, termEnd: { $gt: now } }).sort({ termStart: 1 }).lean();
  const termIds = terms.map((t) => t._id);
  const [offerings, registrations, passed, cap] = await Promise.all([
    SummerOffering.find({ term: { $in: termIds }, status: { $in: [O.OPEN, O.CONFIRMED] } }).lean(),
    SummerRegistration.find({ student: student._id }).sort({ createdAt: -1 }).lean(),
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
      .filter((o) => myLive.has(idOf(o._id)) || (o.status === O.OPEN && courseById.has(idOf(o.course)) && !held.has(`${idOf(term._id)}|${o.courseCode}`)
        && !summerIneligibility(courseById.get(idOf(o.course)), student, passed)))
      .sort((a, b) => a.courseCode.localeCompare(b.courseCode))
      .map((o) => ({ ...offeringView(o, term), myRegistration: myLive.has(idOf(o._id)) ? registrationView(myLive.get(idOf(o._id))) : null }));
    return { termId: idOf(term._id), termName: term.name, round, cap, used, offerings: items };
  }));

  const hasRegistration = registrations.some((r) => r.status !== S.FAILED);
  const wallet = hasRegistration ? {
    balance: student.walletBalance || 0,
    transactions: (await WalletTransaction.find({ student: student._id }).sort({ createdAt: -1 }).limit(50).lean()).map((t) => ({
      id: idOf(t._id), type: t.type, reason: t.reason, amount: t.amount, balanceAfter: t.balanceAfter, reference: t.reference ?? null,
      note: t.note ?? null, createdAt: t.createdAt,
    })),
  } : null;

  return {
    rounds,
    registrations: await Promise.all(registrations.filter((r) => r.status !== S.FAILED).map(async (r) => {
      const o = await SummerOffering.findById(r.summerOffering).populate('term', 'name').lean();
      return { ...registrationView(r), courseName: o?.courseName ?? null, termName: o?.term?.name ?? null, offeringStatus: o?.status ?? null };
    })),
    wallet,
    // The balance decides whether paying from the wallet is offered, even before the wallet itself is shown.
    walletBalance: student.walletBalance || 0,
    cardPayments: gatewayConfigured(),
  };
}

/** Takes the seat (conditional $inc) and tells the Administrator when the course becomes full. */
async function takeSeat(offering, term, session) {
  const updated = await SummerOffering.findOneAndUpdate(
    { _id: offering._id, status: O.OPEN, $expr: { $lt: ['$registeredCount', '$maxStudents'] } },
    { $inc: { registeredCount: 1 } },
    { new: true, session },
  );
  if (!updated) throw httpError(409, `${offering.courseCode} is full.`);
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
  await assertCanTake({ offering, student, course, term, registrationId: registration._id, session });
  await takeSeat(offering, term, session);
  const now = new Date();
  payment.set({ status: P.SUCCEEDED, paidAt: now });
  registration.set({ status: S.REGISTERED, registeredAt: now });
  await registration.save({ session });
  await notifyStudent(studentId, {
    type: E.NOTIFICATION_TYPES.SUMMER_REGISTERED, registrationId: registration._id, key: 'registered',
    title: `Registered for ${offering.courseCode} this summer`,
    message: `You are registered for ${offering.courseCode} (${term.name}, ${roundName(offering.round)}). Deposit paid: ${money(registration.deposit, registration.currency)}${alreadyPaidNote || ''}. The remaining ${money(registration.balance, registration.currency)} is due if the course is confirmed.`,
  }, session);
}

/** Marks the second half as paid inside `session`. */
async function applyBalance({ registration, payment, studentId, session }) {
  const offering = await SummerOffering.findById(registration.summerOffering).populate('term', 'name').session(session).lean();
  if (offering.status !== O.CONFIRMED) throw httpError(409, 'The course is no longer confirmed.');
  const now = new Date();
  payment.set({ status: P.SUCCEEDED, paidAt: now });
  registration.set({ status: S.PAID, paidAt: now });
  await registration.save({ session });
  await notifyStudent(studentId, {
    type: E.NOTIFICATION_TYPES.SUMMER_REGISTERED, registrationId: registration._id, key: 'paid',
    title: `${offering.courseCode} fully paid`,
    message: `Your place in ${offering.courseCode} (${offering.term?.name}, ${roundName(offering.round)}) is fully paid.`,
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
async function resolveCardPayment(userId, registrationId, paymentId, { cancel = false } = {}) {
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
      declined && checkout.declineMessage ? `The card payment was declined: ${checkout.declineMessage}` : undefined);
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
  if (offering.registeredCount >= offering.maxStudents) throw httpError(409, `${offering.courseCode} is full.`);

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
      if (registration.status !== S.BALANCE_DUE) throw httpError(409, 'Nothing is due on this registration.');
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
  if (!open) return { registration: registrationView(reg) };
  return resolveCardPayment(user._id, regId, open._id, { cancel: body.cancelled === true });
}

/**
 * POST /summer/registrations/:id/withdraw: the student gives up their place while the course is still open.
 * The seat is freed; the deposit is NOT refunded (refunds happen only when the Administrator cancels the course).
 */
export async function withdraw(user, id) {
  const regId = validId(id, 'registration');
  let result;
  await mongoose.connection.transaction(async (session) => {
    const registration = await SummerRegistration.findOne({ _id: regId, student: user._id }).session(session);
    if (!registration) throw httpError(404, 'Registration not found.');
    if (registration.status !== S.REGISTERED) throw httpError(409, 'Only a registration waiting for the course decision can be withdrawn.');
    const freed = await SummerOffering.updateOne(
      { _id: registration.summerOffering, status: O.OPEN, registeredCount: { $gt: 0 } },
      { $inc: { registeredCount: -1 } },
      { session },
    );
    if (freed.modifiedCount !== 1) throw httpError(409, 'The course has already been decided.');
    registration.set({ status: S.WITHDRAWN, withdrawnAt: new Date() });
    await registration.save({ session });
    result = { registration: registrationView(registration.toObject()) };
  });
  return result;
}
