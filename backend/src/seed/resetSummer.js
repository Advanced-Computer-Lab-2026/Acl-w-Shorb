/**
 * npm run seed:summer: puts only the summer courses back to their seeded state, ready for the next demo, without
 * wiping the database. Removes the courses and registrations of every summer term, what they caused (wallet movements,
 * notifications, the course offerings made by confirming, changed deadlines and prices) and adds the seeded ones
 * again. The students of the summer that just ended (data.js finishedSummer) also lose the group schedule they were
 * given, so it can be shown again. Only runs on a personal usms_<name> database.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  AcademicTerm, Course, CourseAttempt, CourseOffering, Notification, Schedule, ScheduleActivity, Section, Staff, Student,
  SummerOffering, SummerRegistration, SwapRequest, WalletTransaction,
} from '../models/index.js';
import { getSetting } from '../services/settingsService.js';
import { sectionIdsOf } from '../services/scheduleAssignmentService.js';
import { addSeatDeltas, adjustSeats } from '../services/seatService.js';
import { finishedSummer, summerDemoStudents, testTerms } from './data.js';
import { buildFinishedSummer, buildSummerSeed, openingWallets } from './summer.js';

const ENDED = { academicYear: finishedSummer.academicYear, season: E.SEASONS.SUMMER };
const finishedStudentIds = [...new Set(finishedSummer.courses.flatMap((c) => Object.keys(c.results)))];

/** Takes the finished summer off the transcripts of its students, with the group schedule they were assigned after it. */
async function removeResults(students, session) {
  const ids = students.map((s) => s._id);
  const graded = await CourseAttempt.find({ ...ENDED, student: { $in: ids } }).session(session).lean();
  const passedHours = new Map();
  graded.filter((r) => r.result === E.ATTEMPT_RESULTS.PASSED)
    .forEach((r) => passedHours.set(String(r.student), (passedHours.get(String(r.student)) || 0) + r.creditHours));
  for (const [studentId, hours] of passedHours) {
    // eslint-disable-next-line no-await-in-loop
    await Student.updateOne({ _id: studentId }, { $inc: { completedCreditHours: -hours } }, { session });
  }
  await CourseAttempt.deleteMany({ _id: { $in: graded.map((r) => r._id) } }, { session });
  const schedules = await Schedule.find({ student: { $in: ids }, kind: E.SCHEDULE_KINDS.STANDARD }).session(session).lean();
  const deltas = new Map();
  schedules.forEach((s) => addSeatDeltas(deltas, sectionIdsOf(s.items), []));
  await adjustSeats(deltas, session);
  const scheduleIds = schedules.map((s) => s._id);
  await ScheduleActivity.collection.deleteMany({ schedule: { $in: scheduleIds } }, { session }); // skips the append-only guard
  await SwapRequest.deleteMany({ requesterSchedule: { $in: scheduleIds } }, { session });
  await Notification.deleteMany({ 'entity.id': { $in: scheduleIds } }, { session });
  await Schedule.deleteMany({ _id: { $in: scheduleIds } }, { session });
  await Student.updateMany({ _id: { $in: ids } }, { $unset: { workflow: 1 } }, { session });
}

async function removeSummer(term, session) {
  const inTerm = { term: term._id };
  const old = await SummerOffering.find(inTerm).session(session).lean();
  const regs = await SummerRegistration.find(inTerm).distinct('_id').session(session);

  // Take the summer payments and refunds back out of the wallets.
  const movements = await WalletTransaction.find({ summerRegistration: { $in: regs } }).session(session).lean();
  const net = new Map();
  movements.forEach((m) => net.set(String(m.student), (net.get(String(m.student)) || 0) + (m.type === E.WALLET_TX_TYPES.CREDIT ? m.amount : -m.amount)));
  for (const [studentId, amount] of net) {
    // eslint-disable-next-line no-await-in-loop
    const student = await Student.findById(studentId).select('walletBalance').session(session).lean();
    // eslint-disable-next-line no-await-in-loop
    await Student.updateOne({ _id: studentId }, { $set: { walletBalance: Math.max(0, (student?.walletBalance || 0) - amount) } }, { session });
  }
  await WalletTransaction.collection.deleteMany({ _id: { $in: movements.map((m) => m._id) } }, { session });

  await Notification.deleteMany({ 'entity.id': { $in: [...regs, ...old.map((o) => o._id)] } }, { session });
  const made = old.map((o) => o.courseOffering).filter(Boolean);
  await Section.collection.deleteMany({ offering: { $in: made } }, { session }); // skips the assigned-students guard
  await CourseOffering.deleteMany({ _id: { $in: made } }, { session });
  await SummerRegistration.deleteMany(inTerm, { session });
  await SummerOffering.deleteMany(inTerm, { session });
  await AcademicTerm.updateOne({ _id: term._id }, { $unset: { summerDeadlines: 1, summerPricePerHour: 1 } }, { session });
}

async function main() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set. Run from backend/ with backend/.env configured.');
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  const { name } = mongoose.connection;
  if (!name.startsWith('usms_')) throw new Error(`Refusing to reset "${name}": use your own usms_<name> database.`);

  const term = await AcademicTerm.findOne({ season: E.SEASONS.SUMMER, termEnd: { $gt: new Date() } }).sort({ termStart: 1 });
  if (!term) throw new Error('No coming summer term. Run `npm run seed` first.');
  // Databases seeded before the finished summer existed get its term now.
  const ended = await AcademicTerm.findOne(ENDED)
    || await AcademicTerm.create(testTerms.find((t) => t.season === ENDED.season && t.academicYear === ENDED.academicYear));
  const [courses, students, passed, courseOfferings, administrator, pricePerHour] = await Promise.all([
    Course.find().lean(),
    Student.find().sort({ _id: 1 }).lean(),
    CourseAttempt.find({ result: E.ATTEMPT_RESULTS.PASSED }).select('student course academicYear season').lean(),
    CourseOffering.find({ term: { $ne: term._id } }).sort({ _id: 1 }).select('course instructors').lean(),
    Staff.findOne({ role: E.ROLES.ADMINISTRATOR, accountStatus: E.ACCOUNT_STATUS.ACTIVE }).lean(),
    getSetting('pricing.summerPerHour'),
  ]);
  const finishedStudents = students.filter((s) => finishedStudentIds.includes(s.studentId));
  // The finished summer's own results are removed below, so its students count as not having passed yet.
  const isOwnResult = (a) => a.season === ENDED.season && a.academicYear === ENDED.academicYear
    && finishedStudents.some((s) => String(s._id) === String(a.student));
  const passedBy = new Map();
  passed.filter((a) => !isOwnResult(a)).forEach((a) => {
    if (!passedBy.has(String(a.student))) passedBy.set(String(a.student), new Set());
    passedBy.get(String(a.student)).add(String(a.course));
  });
  const context = { courses, students, passedBy, courseOfferings, administrator, pricePerHour: Number(pricePerHour) };
  const open = buildSummerSeed({ ...context, term });
  const finished = buildFinishedSummer({ ...context, term: ended });
  const problems = [...open.problems, ...finished.problems];
  const offerings = [...finished.offerings, ...open.offerings];
  const registrations = [...finished.registrations, ...open.registrations];
  if (problems.length) throw new Error(`Nothing was changed:\n  ${problems.join('\n  ')}`);
  await Promise.all([...offerings, ...registrations, ...finished.attempts].map((doc) => doc.validate()));

  await mongoose.connection.transaction(async (session) => {
    const summers = await AcademicTerm.find({ season: E.SEASONS.SUMMER }).session(session).lean();
    // eslint-disable-next-line no-await-in-loop
    for (const summer of summers) await removeSummer(summer, session);
    await removeResults(finishedStudents, session);
    // Databases seeded before the demo wallets existed get them now.
    for (const { student, amount, transaction } of openingWallets(students)) {
      // eslint-disable-next-line no-await-in-loop
      if (await WalletTransaction.exists({ reference: transaction.reference }).session(session)) continue;
      // eslint-disable-next-line no-await-in-loop
      const updated = await Student.findByIdAndUpdate(student._id, { $inc: { walletBalance: amount } }, { returnDocument: 'after', session }).select('walletBalance').lean();
      transaction.balanceAfter = updated.walletBalance;
      // eslint-disable-next-line no-await-in-loop
      await transaction.save({ session });
    }
    await SummerOffering.insertMany(offerings, { session });
    await SummerRegistration.insertMany(registrations, { session });
    await CourseAttempt.insertMany(finished.attempts, { session });
    for (const [studentId, hours] of finished.hours) {
      // eslint-disable-next-line no-await-in-loop
      await Student.updateOne({ _id: studentId }, { $inc: { completedCreditHours: hours } }, { session });
    }
  });

  console.log(`Summer courses of ${term.name} reset in "${name}":`);
  open.offerings.forEach((o) => console.log(`  ${o.courseCode}  Round ${o.round}  ${o.registeredCount} of ${o.maxStudents} registered`));
  console.log('Log in as:');
  summerDemoStudents.forEach(({ studentId, studentType, wallet }) => {
    const student = students.find((s) => s.studentId === studentId);
    console.log(`  ${studentType.padEnd(8)}  ${student.fullName}  ${student.email}${wallet ? `  (wallet EGP ${wallet.toLocaleString('en-US')})` : ''}`);
  });
  console.log(`Finished summer (${ended.name}), assign to a CS 7 group as the Coordinator:`);
  finishedStudents.forEach((student) => {
    const mine = finished.registrations.filter((r) => String(r.student) === String(student._id));
    console.log(`  ${student.fullName}  ${student.email}  passed ${mine.map((r) => r.courseCode).join(', ')}`);
  });
}

try {
  await main();
} catch (error) {
  // Connection errors may contain credentials: never print the URI.
  console.error(`Summer reset failed: ${error.message.replace(/mongodb(?:\+srv)?:\/\/\S+/g, '[MongoDB URI hidden]')}`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
