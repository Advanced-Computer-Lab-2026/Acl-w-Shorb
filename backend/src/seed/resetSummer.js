/**
 * npm run seed:summer: puts only the summer courses back to their seeded state, ready for the next demo, without
 * wiping the database. Removes the summer courses and registrations of the coming summer term, what they caused
 * (wallet movements, notifications, the course offerings made by confirming, changed deadlines) and adds the seeded
 * ones again. Only runs on a personal usms_<name> database.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  AcademicTerm, Course, CourseAttempt, CourseOffering, Notification, Section, Staff, Student, SummerOffering,
  SummerRegistration, WalletTransaction,
} from '../models/index.js';
import { getSetting } from '../services/settingsService.js';
import { summerDemoStudents } from './data.js';
import { buildSummerSeed } from './summer.js';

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
  await AcademicTerm.updateOne({ _id: term._id }, { $unset: { summerDeadlines: 1 } }, { session });
}

async function main() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set. Run from backend/ with backend/.env configured.');
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  const { name } = mongoose.connection;
  if (!name.startsWith('usms_')) throw new Error(`Refusing to reset "${name}": use your own usms_<name> database.`);

  const term = await AcademicTerm.findOne({ season: E.SEASONS.SUMMER, termEnd: { $gt: new Date() } }).sort({ termStart: 1 });
  if (!term) throw new Error('No coming summer term. Run `npm run seed` first.');
  const [courses, students, passed, courseOfferings, administrator, pricePerHour] = await Promise.all([
    Course.find().lean(),
    Student.find().sort({ _id: 1 }).lean(),
    CourseAttempt.find({ result: E.ATTEMPT_RESULTS.PASSED }).select('student course').lean(),
    CourseOffering.find({ term: { $ne: term._id } }).sort({ _id: 1 }).select('course instructors').lean(),
    Staff.findOne({ role: E.ROLES.ADMINISTRATOR, accountStatus: E.ACCOUNT_STATUS.ACTIVE }).lean(),
    getSetting('pricing.summerPerHour'),
  ]);
  const passedBy = new Map();
  passed.forEach((a) => {
    if (!passedBy.has(String(a.student))) passedBy.set(String(a.student), new Set());
    passedBy.get(String(a.student)).add(String(a.course));
  });
  const { offerings, registrations, problems } = buildSummerSeed({
    term, courses, students, passedBy, courseOfferings, administrator, pricePerHour: Number(pricePerHour),
  });
  if (problems.length) throw new Error(`Nothing was changed:\n  ${problems.join('\n  ')}`);
  await Promise.all([...offerings, ...registrations].map((doc) => doc.validate()));

  await mongoose.connection.transaction(async (session) => {
    await removeSummer(term, session);
    await SummerOffering.insertMany(offerings, { session });
    await SummerRegistration.insertMany(registrations, { session });
  });

  console.log(`Summer courses of ${term.name} reset in "${name}":`);
  offerings.forEach((o) => console.log(`  ${o.courseCode}  Round ${o.round}  ${o.registeredCount} of ${o.maxStudents} registered`));
  console.log('Log in as:');
  summerDemoStudents.forEach(({ studentId, studentType }) => {
    const student = students.find((s) => s.studentId === studentId);
    console.log(`  ${studentType.padEnd(8)}  ${student.fullName}  ${student.email}`);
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
