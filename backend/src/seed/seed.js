/**
 * Seeds MongoDB with mock data (see ./data.js).
 *
 *   npm run seed         WIPES every app collection, then inserts the mock data
 *   npm run seed:check   builds + validates every document, touches no database
 *
 * Seeded accounts share one password: SEED_PASSWORD from .env, or "Password123!".
 * A normal student in data.js may set its own `password` instead.
 */
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import models, {
  AcademicTerm, Course, CourseAttempt, CourseOffering, Instructor, Notification, Program, Section, Setting, Staff,
  Student, TermStanding,
  DEFAULT_SETTINGS, syncAllIndexes,
} from '../models/index.js';
import * as E from '../constants/index.js';
import * as data from './data.js';
import { buildHistory } from './history.js';
import { passwordProblems } from '../utils/password.js';

const DRY_RUN = process.argv.includes('--dry-run');
const PASSWORD = process.env.SEED_PASSWORD || 'Password123!';

// Seeded passwords must follow the same rules as a password reset.
function checkPassword(password, owner) {
  const problems = passwordProblems(password);
  if (problems.length) throw new Error(`Seed password for ${owner} must contain ${problems.join(', ')}`);
}

async function buildDocuments() {
  checkPassword(PASSWORD, 'all seeded accounts (SEED_PASSWORD)');
  data.normalStudents.forEach((s) => s.password && checkPassword(s.password, s.email));
  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const now = new Date();

  const settings = DEFAULT_SETTINGS.map((s) => new Setting(s));
  const programs = data.programs.map((p) => new Program(p));
  const term = new AcademicTerm(data.currentTerm);

  // ---- ADDED BY YAHIA (Req 16, 17): extra test terms, see the end of data.js.
  const testTerms = (data.testTerms || []).map((t) => new AcademicTerm(t));
  // ---- end ADDED BY YAHIA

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

  // Doctors and TAs (Req 22, 25): assignable to slots only, never able to log in.
  const instructors = [
    ...data.doctors.map((d) => new Instructor({ ...d, kind: E.INSTRUCTOR_KINDS.DOCTOR })),
    ...data.tas.map((t) => new Instructor({ ...t, kind: E.INSTRUCTOR_KINDS.TA })),
  ];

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

  // Normal students: no advisor. A transcript is generated only when targetGpa is given.
  // Workflow stays empty until a Coordinator assigns a schedule group (Req 30).
  // ADDED BY YAHIA: testNormalStudents (end of data.js) are seeded the same way.
  const normalSpecs = [...data.normalStudents, ...(data.testNormalStudents || [])];
  const normalStudents = await Promise.all(normalSpecs.map(async (spec) => {
    const { password, targetGpa, uniformGrades, ...s } = spec;
    const student = new Student({
      ...s,
      passwordHash: password ? await bcrypt.hash(password, 10) : passwordHash,
      studentType: E.STUDENT_TYPES.NORMAL,
      faculty: E.FACULTIES.MET,
    });
    if (targetGpa != null) {
      const history = buildHistory({ spec, student, courses, current: data.currentTerm, probationThreshold });
      attempts.push(...history.attempts.map((a) => new CourseAttempt(a)));
      standings.push(...history.standings.map((t) => new TermStanding(t)));
      student.set(history.summary);
    }
    return student;
  }));

  // Notifications: recipient is looked up by email among the seeded users.
  const users = [coordinator, administrator, ...advisors, ...students, ...normalStudents];
  const userByEmail = new Map(users.map((u) => [u.email, u]));
  const notifications = data.notifications.map(({ to, hoursAgo, read, emailRequested, ...n }) => {
    const recipient = userByEmail.get(to);
    if (!recipient) throw new Error(`Notification "${n.title}": unknown recipient "${to}"`);
    const createdAt = new Date(now.getTime() - hoursAgo * 60 * 60 * 1000);
    return new Notification({
      ...n,
      recipient: recipient._id,
      createdAt,
      readAt: read ? new Date(createdAt.getTime() + 30 * 60 * 1000) : null,
      email: emailRequested
        ? { requested: true, status: 'sent', sentAt: createdAt, attempts: 1 }
        : undefined,
    });
  });

  // ---- ADDED BY YAHIA (Req 28-30): published offerings + sections for the current term,
  // built from the plain data at the end of data.js (codes resolved to ids here).
  const timetable = data.buildTestTimetable ? data.buildTestTimetable() : { offerings: [], sections: [] };
  const offeringByCode = new Map();
  const testOfferings = timetable.offerings.map(({ courseCode, ...o }) => {
    const offering = new CourseOffering({
      ...o,
      term: term._id,
      course: idByCode.get(courseCode.toUpperCase()),
      courseCode,
      status: E.PUBLICATION_STATUS.PUBLISHED,
      publishedAt: now,
      publishedBy: administrator._id,
      createdBy: administrator._id,
    });
    offeringByCode.set(courseCode, offering);
    return offering;
  });
  const testSections = timetable.sections.map(({ courseCode, ...s }) => new Section({
    ...s,
    offering: offeringByCode.get(courseCode)._id,
    term: term._id,
    course: idByCode.get(courseCode.toUpperCase()),
  }));
  // ---- end ADDED BY YAHIA

  return {
    Setting: settings,
    Program: programs,
    AcademicTerm: [term, ...testTerms], // ADDED BY YAHIA: ...testTerms
    Course: courses,
    Instructor: instructors,
    User: users,
    CourseAttempt: attempts,
    TermStanding: standings,
    Notification: notifications,
    CourseOffering: testOfferings, // ADDED BY YAHIA
    Section: testSections, // ADDED BY YAHIA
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
