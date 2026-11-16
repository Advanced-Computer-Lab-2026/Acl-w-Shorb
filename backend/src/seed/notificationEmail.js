import 'dotenv/config';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import connectDB from '../config/db.js';
import { AcademicTerm, Student, User, TermStanding } from '../models/index.js';
import { STUDENT_EMAIL } from '../models/User.js';
import { passwordProblems } from '../utils/password.js';
import { notificationEmailAllowed } from '../services/notificationEmailPolicy.js';

const idFor = (key) => new mongoose.Types.ObjectId(createHash('sha256').update(`notification-email-fixture-v1:${key}`).digest('hex').slice(0, 24));

export function buildNotificationEmailFixtures({ email, name = 'Notification Email Test', studentId = '98-94999', passwordHash, currentYear, now = new Date() }) {
  email = String(email || '').trim().toLowerCase();
  if (!STUDENT_EMAIL.test(email)) throw new Error('NOTIFICATION_TEST_EMAIL must be a valid @student.guc.edu.eg address.');
  // Historical headers need no new AcademicTerm documents. The warning job compares them
  // with the current term when their term reference is null.
  const year = Math.min(currentYear - 2, now.getUTCFullYear() - 2);
  const academicYear = `${year}/${year + 1}`;
  const student = new Student({
    _id: idFor(`student:${email}`), email, fullName: name, studentId, passwordHash,
    studentType: 'advising', major: 'CS', currentSemester: 3,
    academicStanding: 'probation', consecutiveProbationSemesters: 2,
    advisingReasons: ['probation'],
  });
  const standings = ['winter', 'spring'].map((season, index) => new TermStanding({
    _id: idFor(`standing:${email}:${academicYear}:${season}`), student: student._id,
    academicYear, season, semesterNumber: index + 1, standing: 'probation',
    termGpa: 4, cumulativeGpa: 4, consecutiveProbationCount: index + 1,
  }));
  return { student, standings };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help')) {
    console.log('npm run seed:notification-email -- [--dry-run]\nSee src/seed/notificationEmail.md.');
    return;
  }
  if (args.some((arg) => arg !== '--dry-run')) throw new Error('Only --dry-run and --help are supported.');
  const dryRun = args.includes('--dry-run');
  if (!dryRun && process.env.NODE_ENV === 'production') throw new Error('Test fixtures cannot run in production.');
  const email = (process.env.NOTIFICATION_TEST_EMAIL || '').trim().toLowerCase();
  if (!STUDENT_EMAIL.test(email)) throw new Error('Set NOTIFICATION_TEST_EMAIL to your @student.guc.edu.eg address.');
  if (!notificationEmailAllowed(email)) throw new Error('Enable the test email: use NOTIFICATION_EMAIL_MODE=allowlist and add NOTIFICATION_TEST_EMAIL to NOTIFICATION_EMAIL_ALLOWLIST, or use mode all.');
  const password = process.env.NOTIFICATION_TEST_PASSWORD || process.env.SEED_PASSWORD || 'Password123!';
  const problems = passwordProblems(password);
  if (problems.length) throw new Error(`Test password must contain ${problems.join(', ')}.`);
  let currentYear = new Date().getUTCFullYear();
  if (!dryRun) {
    await connectDB();
    const current = await AcademicTerm.findOne({ isCurrent: true }).lean();
    if (!current) throw new Error('Create a current academic term before seeding this fixture.');
    currentYear = Number(current.academicYear.slice(0, 4));
  }
  const { student, standings } = buildNotificationEmailFixtures({
    email, name: process.env.NOTIFICATION_TEST_NAME || undefined,
    studentId: process.env.NOTIFICATION_TEST_STUDENT_ID || undefined,
    passwordHash: await bcrypt.hash(password, 10), currentYear,
  });
  for (const document of [student, ...standings]) await document.validate();
  if (dryRun) {
    console.log('Validated advising student and two probation standings; no database connection or email delivery.');
    return;
  }
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const existing = await User.findOne({ $or: [{ email }, { studentId: student.studentId }, { _id: student._id }] }).session(session).lean();
      if (existing) {
        if (!student._id.equals(existing._id) || existing.email !== email || existing.studentId !== student.studentId) {
          throw new Error('Email or student ID already belongs to another account. Choose an unused address/ID; existing accounts are never modified.');
        }
        console.log('Fixture already exists; account, password and delivery history were preserved. No email is replayed.');
        return;
      }
      await student.save({ session });
      for (const record of standings) await record.save({ session });
    });
  } finally { await session.endSession(); }
  console.log(`Fixture ready in database "${mongoose.connection.name}". Login email: ${email}`);
  console.log('Start/restart the backend to run its probation check immediately. See src/seed/notificationEmail.md.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await main(); }
  catch (error) {
    console.error(`Notification fixture failed: ${error.message.replace(/mongodb(?:\+srv)?:\/\/\S+/g, '[MongoDB URI redacted]')}`);
    process.exitCode = 1;
  } finally { await mongoose.disconnect(); }
}
