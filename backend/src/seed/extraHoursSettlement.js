import 'dotenv/config';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import * as M from '../models/index.js';
import { assertEligible, quoteExtraHours } from '../services/extraHoursRules.js';
import { deriveWorkflow } from '../services/workflowService.js';
import { passwordProblems } from '../utils/password.js';
import personSnapshot from '../utils/personSnapshot.js';

const day = 86400000;
const databasePattern = /^usms_extra_hours_ui(?:_[a-z0-9]+)?$/;

async function main() {
  const args = process.argv.slice(2);
  if (args.some((arg) => !['--dry-run', '--without-installment'].includes(arg))) {
    throw new Error('Usage: node src/seed/extraHoursSettlement.js [--dry-run] [--without-installment]');
  }
  const dryRun = args.includes('--dry-run');
  const uri = process.env.MONGO_URI;
  const name = dryRun ? null : uri?.match(/^mongodb(?:\+srv)?:\/\/[^/?]+\/([^/?]+)(?:\?|$)/)?.[1];
  if (!dryRun && (process.env.NODE_ENV === 'production' || !databasePattern.test(name ?? ''))) {
    throw new Error('Use a dedicated usms_extra_hours_ui or usms_extra_hours_ui_<suffix> database in development.');
  }

  const password = process.env.EXTRA_HOURS_UI_PASSWORD || process.env.SEED_PASSWORD || 'Password123!';
  if (passwordProblems(password).length) throw new Error('Set a valid EXTRA_HOURS_UI_PASSWORD.');
  const passwordHash = await bcrypt.hash(password, 10);
  const now = new Date();
  const month = now.getUTCMonth();
  const year = now.getUTCFullYear();
  const season = month === 0 || month >= 8 ? 'winter' : month <= 5 ? 'spring' : 'summer';
  const startYear = month >= 8 ? year : year - 1;
  const dates = {
    winter: [Date.UTC(startYear, 8, 1), Date.UTC(startYear + 1, 0, 31)],
    spring: [Date.UTC(year, 1, 1), Date.UTC(year, 5, 30)],
    summer: [Date.UTC(year, 6, 20), Date.UTC(year, 6, 20) + 28 * day],
  };
  const [teachingStart, teachingEnd] = dates[season];
  const term = new M.AcademicTerm({
    academicYear: `${startYear}/${startYear + 1}`, season, teachingStart, teachingEnd,
    termStart: teachingStart - 21 * day, termEnd: teachingEnd + 21 * day,
    advisingDeadline: teachingStart + 7 * day, swapDeadline: teachingStart + 7 * day, isCurrent: true,
    ...(args.includes('--without-installment') ? {} : {
      installment: { label: 'Extra Hours Test Installment', dueDate: teachingEnd + 28 * day },
    }),
  });
  const staff = ['advisor', 'coordinator', 'administrator'].map((role) => new M.Staff({
    role, fullName: `Extra Hours ${role}`, email: `eh.${role}@guc.edu.eg`, passwordHash,
    advising: { isMember: role === 'advisor' },
  }));
  const [advisor, coordinator] = staff;
  const students = [['wallet', 5000], ['defer', 1000], ['gateway', 0]].map(([label, walletBalance], index) => new M.Student({
    fullName: `Extra Hours ${label}`, email: `eh.${label}@student.guc.edu.eg`, studentId: `98-9820${index + 1}`,
    studentType: 'advising', major: 'CS', currentSemester: 5, assignedAdvisor: advisor._id, passwordHash,
    walletBalance, graduatingWithinOneYear: label === 'wallet',
  }));
  const courses = [30, 1, 2, 1].map((creditHours, index) => new M.Course({
    code: `EH ${900 + index}`, name: ['Baseline', 'Extra lecture A', 'Extra lecture B', 'Extra lecture C'][index],
    creditHours, courseType: 'core', contactHours: { lecture: 2 }, placements: [{ major: 'CS', semester: 5 }],
    offeringSeasons: [season],
  }));
  const offerings = courses.map((course) => new M.CourseOffering({
    course: course._id, courseCode: course.code, term: term._id, status: 'published',
    eligibleGroups: course.placements, publishedAt: now, publishedBy: coordinator._id,
  }));
  const sections = courses.map((course, index) => new M.Section({
    course: course._id, offering: offerings[index]._id, term: term._id, type: 'lecture', groupNumber: 1,
    capacity: 20, assignedCount: index === 0 ? students.length : 0,
    meetings: [{ day: ['SUN', 'MON', 'TUE', 'WED'][index], startMinute: 510, endMinute: 600, room: 'EH-101' }],
  }));
  const schedules = students.map((student) => {
    const schedule = new M.Schedule({
      student: student._id, studentId: student.studentId, term: term._id, kind: 'advising', state: 'ready_for_review',
      credit: { standardAllowance: 30 }, readyForReviewAt: now, readyForReviewBy: personSnapshot(advisor),
      validation: { checkedAt: now, isComplete: true, issues: [] },
      items: [{ course: courses[0]._id, courseCode: courses[0].code, creditHours: 30, offering: offerings[0]._id,
        source: 'eligible', state: 'active', sections: { lecture: sections[0]._id } }],
    });
    student.workflow = deriveWorkflow(student, term._id, { schedule }, now);
    return schedule;
  });
  const policy = Object.fromEntries(M.DEFAULT_SETTINGS.map(({ key, value }) => [key, value]));
  const requests = [];
  for (const [index, courseIndices] of [[0, [1, 2]], [0, [3]], [1, [1, 2]], [2, [1, 2]]]) {
    const student = students[index];
    const schedule = schedules[index];
    const reservations = requests.filter((request) => request.student.equals(student._id));
    const quote = quoteExtraHours({ student, schedule, policy, reservations, courses: courseIndices.map((i) => courses[i]) });
    assertEligible(quote);
    const byAdvisor = personSnapshot(advisor);
    const byCoordinator = personSnapshot(coordinator);
    const note = 'Approved for the extra-hours manual test.';
    requests.push(new M.ExtraHoursRequest({
      ...quote, term: term._id, student: student._id, schedule: schedule._id,
      studentSnapshot: personSnapshot(student), requestedBy: byAdvisor,
      decision: { status: 'approved', decidedAt: now, decidedBy: byCoordinator, note },
      settlement: { status: 'awaiting_payment_choice' },
      history: [
        { to: 'pending', by: byAdvisor, at: now },
        { from: 'pending', to: 'approved', by: byCoordinator, at: now, note },
        { from: 'not_applicable', to: 'awaiting_payment_choice', by: byCoordinator, at: now },
      ],
    }));
  }
  const groups = [[term], staff, students, courses, offerings, sections, schedules, requests];
  await Promise.all(groups.flat().map((doc) => doc.validate()));
  assert.ok(term.termStart <= now && now <= term.termEnd);
  assert.deepEqual(requests.map((request) => request.totalCost), [2400, 800, 2400, 2400]);
  assert.equal(sections[0].assignedCount, schedules.length);
  if (dryRun) {
    console.log('Validated extra-hours fixture models and scenario totals.');
    return;
  }

  const connection = await connectDB(uri);
  if (connection.name !== name) throw new Error('Connected database differs from the named fixture target.');
  const collections = await connection.db.listCollections({ type: 'collection' }).toArray();
  for (const collection of collections) {
    if (await connection.db.collection(collection.name).findOne({}, { projection: { _id: 1 } })) {
      throw new Error('Fixture database must be empty. Use a new suffixed database for a fresh run.');
    }
  }
  await Promise.all([...new Set(groups.map(([doc]) => doc.constructor))].map((model) => model.init()));
  await connection.transaction(async (session) => {
    for (const docs of groups) {
      // Single current term and unique synthetic logins prevent concurrent duplicate seeds.
      await docs[0].constructor.insertMany(docs, { session });
    }
  });
  console.log(`Seeded ${name}, term ${term.name}, installment ${term.installment?.label || 'unconfigured'}.`);
  for (const request of requests) {
    console.log(`${request.studentSnapshot.email} /extra-hours/${request._id} EGP ${request.totalCost}`);
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
