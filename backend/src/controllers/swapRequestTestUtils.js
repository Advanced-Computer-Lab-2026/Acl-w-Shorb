// TEST-ONLY helpers for the swap-request suites (Reqs 36–39).
// Never imported by app code — only *.test.js files load this module.
// Run from the backend/ folder:  node --test src/controllers/<file>.test.js
// Fixtures are tracked by _id and deleted by cleanupFixtures(); collections are never wiped.
import 'dotenv/config';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import * as E from '../constants/index.js';
import {
  AcademicTerm, Course, CourseOffering, Schedule, ScheduleActivity, ScheduleGroup, Section, SlotChangeRequest,
  Staff, Student, SwapRequest, User,
} from '../models/index.js';

export const RUN = Math.random().toString(36).slice(2, 8);
const SID_BASE = (Date.now() + Math.floor(Math.random() * 1e6)) % 100000;
const studentIdFor = (i) => `99-${String((SID_BASE + i) % 100000).padStart(5, '0')}`;
const emailFor = (i) => `swap${RUN}${i}@student.guc.edu.eg`;

const created = {
  users: [], terms: [], courses: [], offerings: [], sections: [], groups: [], schedules: [], requests: [], slotChangeRequests: [],
};

let server;
let base;

/* ------------------------------------------------------------------ *
 * HTTP + auth
 * ------------------------------------------------------------------ */
export function tokenFor(user) {
  return jwt.sign(
    { id: user._id, role: user.role, kind: user.kind, tokenVersion: user.tokenVersion ?? 0 },
    process.env.JWT_SECRET,
    { expiresIn: '1h' },
  );
}

export async function api(path, { token, method = 'GET', json } = {}) {
  const headers = token ? { cookie: `token=${token}` } : {};
  if (json !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: json === undefined ? undefined : JSON.stringify(json),
  });
  const raw = await res.text();
  let body = null;
  try { body = JSON.parse(raw); } catch { /* non-JSON body */ }
  return { status: res.status, body, raw };
}

export const inHours = (h) => new Date(Date.now() + h * 60 * 60 * 1000);

export async function startTestServer(app) {
  server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  base = `http://127.0.0.1:${server.address().port}/api`;
  return server;
}

export async function stopTestServer() {
  if (server) await new Promise((resolve) => server.close(resolve));
}

/* ------------------------------------------------------------------ *
 * DB connect. Some networks block DNS TXT records; mongodb+srv:// needs
 * one (cluster metadata) and then hangs for ~50s before failing, while
 * A/SRV lookups still work. We probe TXT with a 4s budget and, when it
 * is blocked, connect through an equivalent direct URI instead: resolve
 * the same SRV record ourselves, set dbName explicitly, then reconnect
 * once with the replicaSet name read from hello so transactions work.
 * ------------------------------------------------------------------ */
async function txtReachable(host) {
  const { resolveTxt } = await import('node:dns');
  return new Promise((resolve) => {
    let settled = false;
    const done = (v) => { if (!settled) { settled = true; resolve(v); } };
    const timer = setTimeout(() => done(false), 4000);
    resolveTxt(`_mongodb-clusters.${host}`, (err) => { clearTimeout(timer); done(!err); });
  });
}

async function rawConnect() {
  const uri = process.env.MONGO_URI;
  const srvHost = uri.match(/^mongodb\+srv:\/\/[^@]+@([^/?]+)/)?.[1];
  if (!uri.startsWith('mongodb+srv://') || !srvHost || (await txtReachable(srvHost))) {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000, connectTimeoutMS: 15000 });
    return 'srv';
  }

  const m = uri.match(/^mongodb\+srv:\/\/([^:]+):([^@]+)@([^/?]+)(\/([^?]*))?(\?.*)?$/);
  if (!m) throw new Error('MONGO_URI has an unexpected shape');
  const [, user, pass, , rawDb] = m;
  const dbName = (rawDb || 'test').replace(/^\//, '');
  const { resolveSrv } = await import('node:dns');
  const hosts = await new Promise((resolve, reject) =>
    resolveSrv(`_mongodb._tcp.${srvHost}`, (err, addrs) =>
      (err ? reject(err) : resolve(addrs.map((a) => `${a.name}:${a.port}`).join(',')))));
  // Same query params as the original URI (retryWrites, w, appName) plus tls/auth.
  const direct = (extra = '') =>
    `mongodb://${user}:${pass}@${hosts}/${dbName}?ssl=true&authSource=admin${(m[6] || '').replace(/^\?/, '&')}${extra}`;

  await mongoose.connect(direct(), { dbName, serverSelectionTimeoutMS: 15000, connectTimeoutMS: 15000 });
  const { setName } = await mongoose.connection.db.admin().command({ hello: 1 });
  await mongoose.disconnect();
  await mongoose.connect(direct(`&replicaSet=${setName}`), {
    dbName, serverSelectionTimeoutMS: 15000, connectTimeoutMS: 15000,
  });
  return 'direct';
}

export async function connectDb() {
  const via = await rawConnect();
  console.log(`  (connected via ${via})`);
  return via;
}

export async function disconnectDb() {
  await mongoose.disconnect();
}

/** Deletes only the fixtures tracked by this process; never wipes a collection. */
export async function cleanupFixtures() {
  if (mongoose.connection.readyState !== 1) return; // never connected: nothing was created
  await SwapRequest.deleteMany({ _id: { $in: created.requests } });
  await SlotChangeRequest.deleteMany({ _id: { $in: created.slotChangeRequests } });
  await ScheduleActivity.deleteMany({ schedule: { $in: created.schedules } }).setOptions({ allowMutation: true });
  await Schedule.deleteMany({ _id: { $in: created.schedules } });
  await Section.deleteMany({ _id: { $in: created.sections } });
  await CourseOffering.deleteMany({ _id: { $in: created.offerings } });
  await ScheduleGroup.deleteMany({ _id: { $in: created.groups } });
  await Course.deleteMany({ _id: { $in: created.courses } });
  await User.deleteMany({ _id: { $in: created.users } });
  await AcademicTerm.deleteMany({ _id: { $in: created.terms } });
}

/* ------------------------------------------------------------------ *
 * Fixture builders
 * ------------------------------------------------------------------ */
export async function makeStudent(i, { studentType = E.STUDENT_TYPES.NORMAL } = {}) {
  const user = await Student.create({
    fullName: `Swap Tester ${RUN} ${i}`,
    email: emailFor(i),
    passwordHash: 'test-only-hash',
    role: E.ROLES.STUDENT,
    studentId: studentIdFor(i),
    studentType,
    major: E.MAJORS.CS,
    currentSemester: 4,
  });
  created.users.push(user._id);
  return user;
}

export async function makeStaff({ name, email, role }) {
  const user = await Staff.create({
    fullName: name,
    email,
    passwordHash: 'test-only-hash',
    role,
  });
  created.users.push(user._id);
  return user;
}

export async function makeTerm({
  academicYear, season, isCurrent, advisingDeadline, swapDeadline,
} = {}) {
  const year = Number(academicYear.slice(0, 4));
  // Test fixture: a far-away year (so it never collides with real terms) with deadlines near today.
  // That is not a valid real term (Req 16 date rules), so it is inserted directly, skipping the model's
  // validation; MongoDB's unique indexes (year + season, one current term) still apply.
  const { insertedId } = await AcademicTerm.collection.insertOne({
    academicYear,
    season,
    name: `${season[0].toUpperCase()}${season.slice(1)} ${academicYear}`,
    termStart: new Date(`${year}-01-01`),
    teachingStart: new Date(`${year}-01-05`),
    teachingEnd: new Date(`${year}-03-01`),
    termEnd: new Date(`${year}-03-10`),
    advisingDeadline: advisingDeadline ?? new Date(`${year}-03-10`),
    swapDeadline: swapDeadline ?? new Date(`${year}-03-10`),
    timezone: 'Africa/Cairo',
    isCurrent: Boolean(isCurrent),
  });
  created.terms.push(insertedId);
  return AcademicTerm.findById(insertedId);
}

/** Reuses the existing `isCurrent` term so the one-current-term index is never violated. */
export async function ensureCurrentTerm() {
  const existing = await AcademicTerm.findOne({ isCurrent: true });
  if (existing) return existing;
  const year = 2050 + (Date.now() % 400);
  try {
    return await makeTerm({ academicYear: `${year}/${year + 1}`, season: E.SEASONS.WINTER, isCurrent: true });
  } catch (err) {
    // Another test process created it first (files may run in parallel).
    if (err?.code === 11000) return AcademicTerm.findOne({ isCurrent: true });
    throw err;
  }
}

export async function makeCourse(code, n) {
  const doc = await Course.create({
    code,
    name: `Swap Course ${RUN} ${n}`,
    creditHours: 3,
    courseType: E.COURSE_TYPES.CORE,
    discipline: E.DISCIPLINES.CS,
    offeringSeasons: [E.SEASONS.WINTER],
  });
  created.courses.push(doc._id);
  return doc;
}

// groupNumber = 7000 + i*3 + rand(0..2): pass disjoint i ranges from parallel test files.
export async function makeGroup(term, i) {
  const doc = await ScheduleGroup.create({
    term: term._id,
    major: E.MAJORS.CS,
    semester: 1,
    groupNumber: 7000 + i * 3 + Math.floor(Math.random() * 3),
    label: `GRP ${RUN} ${i}`,
  });
  created.groups.push(doc._id);
  return doc;
}

export async function makeOffering(term, course) {
  const doc = await CourseOffering.create({ term: term._id, course: course._id, courseCode: course.code });
  created.offerings.push(doc._id);
  return doc;
}

export async function makeSection({
  offering, term, course, type = E.COMPONENT_TYPES.LECTURE, groupNumber = 1,
  day, startMinute, endMinute, room, capacity = 30,
}) {
  const doc = await Section.create({
    offering,
    term: term._id,
    course,
    type,
    groupNumber,
    meetings: [{ day, startMinute, endMinute, room }],
    capacity,
  });
  created.sections.push(doc._id);
  return doc;
}

export const itemFor = (course, offering, sections = {}) => ({
  course: course._id,
  courseCode: course.code,
  creditHours: course.creditHours,
  offering: offering._id,
  source: E.SCHEDULE_ITEM_SOURCES.TEMPLATE,
  sections,
});

export async function makeSchedule(student, term, {
  state, standardGroup, items, kind = E.SCHEDULE_KINDS.STANDARD,
} = {}) {
  const doc = await Schedule.create({
    student: student._id,
    studentId: student.studentId,
    term: term._id,
    kind,
    state,
    standardGroup: standardGroup?._id ?? standardGroup ?? null,
    items,
  });
  created.schedules.push(doc._id);
  return doc;
}

export async function makeRequest(over) {
  const doc = await SwapRequest.create(over);
  created.requests.push(doc._id);
  return doc;
}

export async function makeSlotChangeRequest(over) {
  const doc = await SlotChangeRequest.create(over);
  created.slotChangeRequests.push(doc._id);
  return doc;
}
