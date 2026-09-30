/**
 * Seeds MongoDB with mock data (see ./data.js).
 *
 *   npm run seed         WIPES every app collection, then inserts the mock data
 *   npm run seed:check   builds + validates every document, touches no database
 *
 * All seeded accounts share one password: SEED_PASSWORD from .env, or "Password123!".
 */
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import models, {
  AcademicTerm, Course, CourseAttempt, Program, Setting, Staff, Student, TermStanding,
  DEFAULT_SETTINGS, syncAllIndexes,
} from '../models/index.js';
import * as E from '../constants/index.js';
import * as data from './data.js';
import { buildHistory } from './history.js';

const DRY_RUN = process.argv.includes('--dry-run');
const PASSWORD = process.env.SEED_PASSWORD || 'Password123!';

async function buildDocuments() {
  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const now = new Date();

  const settings = DEFAULT_SETTINGS.map((s) => new Setting(s));
  const programs = data.programs.map((p) => new Program(p));
  const term = new AcademicTerm(data.currentTerm);

  // Courses: create first so every course has an _id, then resolve prerequisite codes.
  const courses = data.courses.map(({ prerequisiteCodes, ...c }) => new Course(c));
  const idByCode = new Map(courses.map((c) => [c.code.toUpperCase(), c._id]));
  data.courses.forEach(({ code, prerequisiteCodes }, i) => {
    courses[i].prerequisites = prerequisiteCodes.map((p) => {
      const id = idByCode.get(p.toUpperCase());
      if (!id) throw new Error(`${code}: unknown prerequisite "${p}"`);
      return id;
    });
  });

  const staffDoc = (person, role, isAdvisingMember = false) => new Staff({
    ...person,
    role,
    passwordHash,
    advising: {
      isMember: isAdvisingMember,
      history: isAdvisingMember ? [{ action: 'added', at: now }] : [],
    },
  });
  const coordinator = staffDoc(data.coordinator, E.ROLES.COORDINATOR);
  const administrator = staffDoc(data.administrator, E.ROLES.ADMINISTRATOR);
  const advisors = data.advisors.map((a) => {
    const advisor = staffDoc(a, E.ROLES.ADVISOR, true);
    advisor.advising.history[0].by = coordinator._id;
    return advisor;
  });

  const probationThreshold = DEFAULT_SETTINGS.find((s) => s.key === 'gpa.probationThreshold').value;
  const attempts = [];
  const standings = [];
  const students = data.advisingStudents.map((spec) => {
    const { advisor, fullName, targetGpa, ...s } = spec;
    const advisorId = advisor == null ? null : advisors[advisor]._id;
    const [first, last] = fullName.toLowerCase().split(' ');
    const student = new Student({
      ...s,
      fullName,
      email: `${first}.${last}@student.guc.edu.eg`,
      passwordHash,
      studentType: E.STUDENT_TYPES.ADVISING,
      faculty: E.FACULTIES.MET,
      assignedAdvisor: advisorId,
      advisorHistory: advisorId ? [{ advisor: advisorId, assignedAt: now, assignedBy: coordinator._id }] : [],
      transfer: s.transfer && { ...s.transfer, transferredAt: now },
      workflow: {
        term: term._id,
        status: E.WORKFLOW_STATUS.NOT_STARTED,
        blockingStep: E.BLOCKING_STEPS.BUILD_DRAFT,
        pendingRequestTypes: [],
        updatedAt: now,
      },
    });

    // GPA, completed hours and standing come from the generated transcript, and the
    // 'probation' advising reason follows the calculated standing.
    const history = buildHistory({ spec, student, courses, current: data.currentTerm, probationThreshold });
    attempts.push(...history.attempts.map((a) => new CourseAttempt(a)));
    standings.push(...history.standings.map((t) => new TermStanding(t)));
    student.set(history.summary);
    const otherReasons = s.advisingReasons.filter((r) => r !== E.ADVISING_REASONS.PROBATION);
    student.advisingReasons = history.summary.academicStanding === E.ACADEMIC_STANDING.PROBATION
      ? [E.ADVISING_REASONS.PROBATION, ...otherReasons]
      : otherReasons;
    return student;
  });

  return {
    Setting: settings,
    Program: programs,
    AcademicTerm: [term],
    Course: courses,
    User: [coordinator, administrator, ...advisors, ...students],
    CourseAttempt: attempts,
    TermStanding: standings,
  };
}

async function validateAll(groups) {
  const errors = [];
  await Promise.all(Object.values(groups).flat().map((doc) => doc.validate().catch((err) => {
    errors.push(`${doc.constructor.modelName} ${doc.code || doc.email || doc.key || doc._id}: ${err.message}`);
  })));
  if (errors.length) throw new Error(`Invalid seed data:\n  ${errors.join('\n  ')}`);
}

async function wipeDatabase() {
  // One call per collection; Student/Staff live in the `users` collection with User.
  const bases = [...new Set(Object.values(models).map((m) => m.baseModelName || m.modelName))];
  for (const name of bases) {
    // Native driver call: a full reset must skip model guards such as "section has
    // assigned students" or the append-only ScheduleActivity rule.
    // eslint-disable-next-line no-await-in-loop
    await models[name].collection.deleteMany({});
  }
}

async function main() {
  const groups = await buildDocuments();
  await validateAll(groups);

  const counts = Object.entries(groups).map(([name, docs]) => `${name}: ${docs.length}`).join(', ');
  if (DRY_RUN) {
    console.log(`Dry run OK. All documents are valid (${counts}). Database not touched.`);
    return;
  }

  const conn = await connectDB();
  console.log(`Connected to database "${conn.name}". Wiping app collections...`);
  await wipeDatabase();
  await syncAllIndexes();
  for (const [name, docs] of Object.entries(groups)) {
    // eslint-disable-next-line no-await-in-loop
    await models[name].insertMany(docs);
  }
  console.log(`Seeded ${counts}.`);
  console.log(`Log in as coordinator@guc.edu.eg, admin@guc.edu.eg, any advisor or student. Password: ${PASSWORD}`);
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
