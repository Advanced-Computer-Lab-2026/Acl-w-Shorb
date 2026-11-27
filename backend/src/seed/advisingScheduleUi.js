/** Isolated R79–R82 manual browser fixtures. See advisingScheduleUi/README.md. */
import 'dotenv/config';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import { notificationEmailAllowlist, notificationEmailMode } from '../config/notificationEmail.js';
import * as M from '../models/index.js';
import { assertEligible, quoteExtraHours } from '../services/extraHoursRules.js';
import { collectScheduleValidationIssues, completenessProblems } from '../services/scheduleValidationService.js';
import { deriveWorkflow } from '../services/workflowService.js';
import { passwordProblems } from '../utils/password.js';
import personSnapshot from '../utils/personSnapshot.js';

const DAY = 86400000;
const MARKER = 'fixtures.advisingScheduleUi.v1';
const DATABASE = /^usms_advising_schedule_ui(?:_[a-z0-9]+)?$/;
const COMPONENTS = ['lecture', 'tutorial', 'lab'];
const STAFF = {
  advisor: 'advisor', coordinator: 'coordinator', admin: 'administrator', nonmember: 'advisor',
};
const STUDENTS = {
  advisor: 'Advisor lifecycle',
  coordinator: 'Coordinator lifecycle',
  issues: 'Eight validation issues',
  incomplete: 'Missing lecture',
  empty: 'Empty draft',
  stale: 'Offering changed after load and full seat',
  unavailable: 'Absent unpublished mandatory course',
  staleprocess: 'Ready with stale passing validation',
  removal: 'Mandatory removal decision',
  wallet: 'Extra-hours approval and synthetic wallet payment',
  defer: 'Extra-hours installment deferral',
  failed: 'Failed payment recovery',
  cancelled: 'Cancelled payment recovery',
  normal: 'Processed standard schedule',
};
const FINANCE = ['wallet', 'defer', 'failed', 'cancelled'];
const COURSE_SPECS = [
  // code, title, credits, meetings by component and group (day, start, end)
  [701, 'Lifecycle studio', 3, {
    lecture: [['SUN', 495, 600], ['MON', 495, 585]],
    tutorial: [['SUN', 600, 690], ['MON', 600, 690]],
    lab: [['TUE', 495, 585], ['WED', 495, 585]],
  }],
  [702, 'Mandatory retake', 3, { lecture: [['THU', 495, 585]] }],
  [703, 'Validation baseline', 24, {
    lecture: [['SAT', 495, 585], ['TUE', 600, 690]],
    tutorial: [['WED', 600, 690]],
    lab: [['THU', 600, 690]],
  }],
  [704, 'Clashing elective', 3, { lecture: [['SAT', 495, 585], ['MON', 705, 795]] }],
  [705, 'Unpublished dependent course', 3, { lecture: [['MON', 495, 585]] }],
  [706, 'Missing prerequisite', 3, {}],
  [707, 'Finance baseline', 24, { lecture: [['SAT', 600, 690], ['SUN', 600, 690]] }],
  [708, 'Finance extra course', 3, { lecture: [['THU', 705, 795]] }],
  [709, 'Publication and capacity boundary', 3, { lecture: [['THU', 600, 690]] }],
  [710, 'Standard schedule course', 3, { lecture: [['TUE', 705, 795]], tutorial: [['WED', 705, 795]] }],
  [711, 'Unavailable mandatory retake', 3, { lecture: [['SUN', 705, 795]] }],
];

export const fixtureId = (key) => new mongoose.Types.ObjectId(createHash('sha256')
  .update(`advising-schedule-ui-v1:${key}`).digest('hex').slice(0, 24));
const studentId = (key) => fixtureId(`student:${key}`);
const courseId = (code) => fixtureId(`course:${code}`);
const offeringId = (code) => fixtureId(`offering:${code}`);
const sectionId = (code, type, group) => fixtureId(`section:${code}:${type}:${group}`);
const scheduleId = (key) => fixtureId(`schedule:${key}`);
const termId = fixtureId('term');
const markerId = fixtureId('marker');
const pastPaymentStatuses = ['failed', 'cancelled'];

export function buildAdvisingScheduleUiFixtures({ passwordHash, now = new Date() }) {
  const month = now.getUTCMonth();
  const year = now.getUTCFullYear() - (month < 8 ? 1 : 0);
  const season = month >= 8 || month < 2 ? 'winter' : month < 6 ? 'spring' : 'summer';
  const date = (days) => new Date(now.getTime() + days * DAY);
  const term = new M.AcademicTerm({
    _id: termId, academicYear: `${year}/${year + 1}`, season, isCurrent: true,
    name: `${season[0].toUpperCase()}${season.slice(1)} ${year}/${year + 1}`,
    termStart: date(-14), teachingStart: date(-3), teachingEnd: date(90), termEnd: date(100),
    advisingDeadline: date(7), swapDeadline: date(7),
    installment: { label: 'ASV test installment', dueDate: date(110) },
  });
  const staff = Object.entries(STAFF).map(([key, role]) => new M.Staff({
    _id: fixtureId(`staff:${key}`), role, fullName: `ASV Staff ${key}`,
    email: `asv.${key}@guc.edu.eg`, passwordHash, advising: { isMember: key === 'advisor' },
  }));
  const [advisor, coordinator] = staff;
  const students = Object.keys(STUDENTS).map((key, index) => new M.Student({
    _id: studentId(key), studentId: `98-${97001 + index}`, fullName: `ASV Student ${key}`,
    email: `asv.${key}@student.guc.edu.eg`, passwordHash,
    studentType: key === 'normal' ? 'normal' : 'advising', major: 'CS', currentSemester: key === 'normal' ? 7 : 8,
    academicStanding: 'good', gpa: 2, walletBalance: ['wallet', 'failed'].includes(key) ? 10000 : 0,
    ...(key === 'normal' ? {} : { advisingReasons: ['transfer'], assignedAdvisor: advisor._id,
      advisorHistory: [{ advisor: advisor._id, assignedBy: coordinator._id, assignedAt: date(-2) }] }),
  }));
  const student = (key) => students.find((doc) => doc._id.equals(studentId(key)));
  const courses = COURSE_SPECS.map(([code, name, creditHours, components]) => new M.Course({
    _id: courseId(code), code: `ASV ${code}`, name, creditHours, courseType: 'core',
    contactHours: Object.fromEntries(Object.keys(components).map((type) => [type, 2])),
    placements: [{ major: 'CS', semester: code === 710 ? 7 : 8 }],
    offeringSeasons: ['winter', 'spring', 'summer'],
    prerequisites: code === 705 ? [courseId(706)] : [],
  }));
  const course = (code) => courses.find((doc) => doc._id.equals(courseId(code)));
  const instructors = [];
  const offerings = [];
  const sections = [];
  for (const [code, , , components] of COURSE_SPECS) {
    if (code === 706) continue; // Catalogue-only prerequisite.
    const instructorByType = {};
    for (const type of Object.keys(components)) {
      const kind = type === 'lecture' ? 'doctor' : 'ta';
      const instructor = new M.Instructor({
        _id: fixtureId(`instructor:${code}:${type}`), kind, fullName: `ASV ${code} ${type} instructor`,
        email: `asv.${code}.${type}@guc.edu.eg`,
      });
      instructors.push(instructor);
      instructorByType[type] = { instructorId: instructor._id, kind, fullName: instructor.fullName, email: instructor.email };
    }
    const published = code !== 705 && code !== 711;
    offerings.push(new M.CourseOffering({
      _id: offeringId(code), course: courseId(code), courseCode: course(code).code, term: termId,
      instructors: Object.values(instructorByType), eligibleGroups: course(code).placements,
      status: published ? 'published' : 'draft', ...(published ? { publishedAt: date(-2), publishedBy: coordinator._id } : {}),
    }));
    for (const [type, meetings] of Object.entries(components)) {
      meetings.forEach(([day, startMinute, endMinute], index) => {
        const groupNumber = index + 1;
        sections.push(new M.Section({
          _id: sectionId(code, type, groupNumber), course: courseId(code), term: termId, offering: offeringId(code),
          type, groupNumber, label: `${type} ${groupNumber}`, capacity: code === 709 ? 1 : 30,
          instructor: instructorByType[type], ...(code === 710 ? { major: 'CS', semester: 7, studyGroup: 1 } : {}),
          meetings: [{ _id: fixtureId(`meeting:${code}:${type}:${groupNumber}`), day, startMinute, endMinute,
            room: `ASV-${code}-${type}-${groupNumber}` }],
        }));
      });
    }
  }
  const sectionById = new Map(sections.map((section) => [String(section._id), section]));
  const sectionRefs = (code, groups) => Object.fromEntries(COMPONENTS.map((type) => {
    const id = sectionId(code, type, groups[type] ?? 1);
    return [type, groups[type] !== null && sectionById.has(String(id)) ? id : null];
  }));
  const item = (key, code, groups = {}, extra = {}) => ({
    _id: fixtureId(`item:${key}:${code}`), course: courseId(code), courseCode: course(code).code,
    creditHours: course(code).creditHours, offering: offeringId(code), sections: sectionRefs(code, groups), source: 'eligible', ...extra,
  });
  const groups = [new M.ScheduleGroup({
    _id: fixtureId('standard-group'), term: termId, major: 'CS', semester: 7, groupNumber: 1, label: 'ASV Standard Group',
    status: 'published', publishedAt: date(-2), entries: [{
      course: courseId(710), courseCode: 'ASV 710', offering: offeringId(710), tutorialNumber: 1, sections: sectionRefs(710, {}),
    }],
  })];
  const schedules = [];
  function addSchedule(key, items, state = 'draft') {
    const standard = key === 'normal';
    const actor = key === 'coordinator' ? coordinator : advisor;
    const schedule = new M.Schedule({
      _id: scheduleId(key), term: termId, student: studentId(key), studentId: student(key).studentId,
      kind: standard ? 'standard' : 'advising', state, items, credit: { standardAllowance: standard ? 28 : 24 },
      createdBy: personSnapshot(actor),
      ...(standard ? { standardGroup: groups[0]._id, standardTutorial: 1 } : {}),
      ...(state === 'processed' ? { processedAt: date(-1), processedBy: personSnapshot(coordinator) } : {}),
      ...(state === 'ready_for_review' ? { readyForReviewAt: date(-1), readyForReviewBy: personSnapshot(actor),
        validation: { checkedAt: date(-1), isComplete: true, issues: [] } } : {}),
    });
    schedules.push(schedule);
    student(key).workflow = deriveWorkflow(student(key), termId, { schedule }, now);
  }
  for (const key of ['advisor', 'coordinator', 'unavailable']) addSchedule(key, [item(key, 701)]);
  addSchedule('issues', [item('issues', 703, { tutorial: null, lab: null }), item('issues', 704), item('issues', 705)]);
  addSchedule('incomplete', [item('incomplete', 701, { lecture: null })]);
  addSchedule('empty', []);
  addSchedule('stale', [item('stale', 709)]);
  addSchedule('staleprocess', [item('staleprocess', 701, { lab: null })], 'ready_for_review');
  addSchedule('removal', [item('removal', 701), item('removal', 702, {}, { source: 'mandatory', isMandatory: true, isRepeated: true })]);
  for (const key of FINANCE) addSchedule(key, [item(key, 707)], pastPaymentStatuses.includes(key) ? 'ready_for_review' : 'draft');
  addSchedule('normal', [item('normal', 710, {}, { source: 'template' })], 'processed');

  const attempts = [['issues', 702], ['removal', 702], ['unavailable', 711]].map(([key, code]) => new M.CourseAttempt({
    _id: fixtureId(`attempt:${key}:${code}`), student: studentId(key), course: courseId(code), courseCode: course(code).code,
    courseName: course(code).name, creditHours: course(code).creditHours, academicYear: `${year - 1}/${year}`,
    season: 'spring', semesterNumber: 6, attemptType: 'regular', result: 'failed', grade: { numeric: 5 },
  }));
  for (const schedule of schedules) {
    for (const scheduleItem of schedule.items) {
      for (const id of Object.values(scheduleItem.sections.toObject())) {
        if (id) sectionById.get(String(id)).assignedCount += 1;
      }
    }
  }
  const overbooked = sectionById.get(String(sectionId(703, 'lecture', 1)));
  overbooked.capacity = 0; // All records retain correct seat counts. This one is a legacy 1/0 assignment.

  const settings = M.DEFAULT_SETTINGS.map((setting) => new M.Setting({ _id: fixtureId(`setting:${setting.key}`), ...setting }));
  const policy = Object.fromEntries(M.DEFAULT_SETTINGS.map(({ key, value }) => [key, value]));
  const requests = pastPaymentStatuses.map((key) => new M.ExtraHoursRequest({
    _id: fixtureId(`request:${key}`), student: studentId(key), term: termId, schedule: scheduleId(key),
    studentSnapshot: personSnapshot(student(key)), requestedBy: personSnapshot(advisor),
    ...quoteExtraHours({ student: student(key), schedule: schedules.find((s) => s._id.equals(scheduleId(key))), courses: [course(708)], policy }),
    decision: { status: 'approved', decidedAt: date(-2), decidedBy: personSnapshot(coordinator), note: 'Fixture approval.' },
    settlement: { option: 'pay_now', status: key, chosenAt: date(-1) },
    history: [{ to: 'approved', by: personSnapshot(coordinator), at: date(-2), note: 'Fixture approval.' }],
  }));
  const financial = pastPaymentStatuses.map((key) => new M.FinancialRecord({
    _id: fixtureId(`financial:${key}`), reference: `ASV-${key.toUpperCase()}`, student: studentId(key),
    studentSnapshot: personSnapshot(student(key)), term: termId, extraHoursRequest: fixtureId(`request:${key}`),
    kind: 'payment', status: key, amount: 2400, createdAt: date(-1),
    payment: { method: 'gateway', attempt: 1, gatewayProvider: 'stripe_sandbox', failureReason: `Fixture attempt ${key}.` },
  }));
  settings.push(new M.Setting({ _id: markerId, key: MARKER, value: { version: 1, seededAt: now } }));
  return { term, overbooked, staff, students, courses, offerings, sections, instructors, groups, schedules, attempts, requests, financial, settings };
}

function fixtureValidation(data, schedule) {
  const courses = new Map(data.courses.map((doc) => [String(doc._id), doc.toObject()]));
  const offerings = new Map(data.offerings.map((doc) => [String(doc._id), doc.toObject()]));
  const sections = new Map(data.sections.map((doc) => [String(doc._id), doc.toObject()]));
  const populated = schedule.toObject();
  for (const item of populated.items) {
    const course = courses.get(String(item.course));
    assert.ok(course && offerings.has(String(item.offering)));
    item.course = { ...course, prerequisites: course.prerequisites.map((id) => courses.get(String(id))) };
    item.offering = offerings.get(String(item.offering));
    for (const [type, id] of Object.entries(item.sections)) {
      if (!id) continue;
      item.sections[type] = sections.get(String(id));
      assert.equal(item.sections[type]?.type, type);
      assert.equal(String(item.sections[type].offering), String(item.offering._id));
    }
  }
  const issues = collectScheduleValidationIssues({
    schedule: populated, attempts: data.attempts.filter((attempt) => attempt.student.equals(schedule.student)),
    publishedMandatoryCourseIds: data.offerings.filter((offering) => offering.status === 'published').map((offering) => offering.course),
  });
  return issues.map((entry) => entry.code).sort();
}

export async function validateAdvisingScheduleUiFixtures(data) {
  const { term, overbooked, ...batches } = data;
  assert.ok(term.termStart < term.teachingStart && term.teachingStart < term.advisingDeadline
    && term.advisingDeadline < term.teachingEnd && term.teachingEnd < term.termEnd);
  assert.equal(overbooked.assignedCount, 1);
  assert.equal(overbooked.capacity, 0);
  // Validate the overbooked section's shape at capacity, while keeping the intentional 1/0 record intact.
  await new M.Section({ ...overbooked.toObject(), capacity: overbooked.assignedCount }).validate();
  const documents = Object.values(batches).flat();
  for (const doc of documents) {
    if (doc !== overbooked) await doc.validate();
  }
  assert.equal(new Set([term, ...documents].map((doc) => String(doc._id))).size, documents.length + 1);
  const seats = new Map(data.sections.map((section) => [String(section._id), 0]));
  for (const schedule of data.schedules) for (const item of schedule.items) {
    for (const section of Object.values(item.sections.toObject()).filter(Boolean)) {
      seats.set(String(section), seats.get(String(section)) + 1);
    }
  }
  for (const section of data.sections) assert.equal(section.assignedCount, seats.get(String(section._id)));
  const expectedIssues = {
    issues: ['capacity_exceeded', 'credit_hours_exceeded', 'missing_mandatory_course',
      'missing_required_slot', 'missing_required_slot', 'prerequisite_not_met', 'timetable_clash', 'unpublished_offering'],
    incomplete: ['missing_required_slot'],
    staleprocess: ['missing_required_slot'],
    empty: ['empty_schedule'], // Req 79: a draft with no courses fails validation
  };
  for (const key of Object.keys(STUDENTS)) {
    const schedule = data.schedules.find((doc) => doc._id.equals(scheduleId(key)));
    assert.equal(String(schedule.student), String(studentId(key)));
    assert.deepEqual(fixtureValidation(data, schedule), expectedIssues[key] ?? [], key);
  }
  const empty = data.schedules.find((doc) => doc._id.equals(scheduleId('empty')));
  assert.deepEqual(completenessProblems(empty, { issues: [] }, { emptyMessage: 'empty' }), ['empty']);
  const policy = Object.fromEntries(M.DEFAULT_SETTINGS.map(({ key, value }) => [key, value]));
  for (const key of FINANCE) {
    const student = data.students.find((doc) => doc._id.equals(studentId(key)));
    const schedule = data.schedules.find((doc) => doc._id.equals(scheduleId(key)));
    const extra = data.courses.find((doc) => doc._id.equals(courseId(708)));
    const quote = quoteExtraHours({ student, schedule, courses: [extra], policy });
    assertEligible(quote);
    assert.equal(schedule.credit.selectedHours, 24);
    assert.equal(quote.eligibility.resultingTotalHours, 27);
    assert.equal(quote.totalCost, 2400);
    const settled = new M.Schedule(schedule.toObject());
    settled.credit.approvedExtraHours = 3;
    settled.items.push({
      course: extra._id, creditHours: extra.creditHours, offering: offeringId(708),
      sections: { lecture: sectionId(708, 'lecture', 1) }, courseCode: extra.code, source: 'extra_hours',
    });
    assert.deepEqual(fixtureValidation(data, settled), []);
    settled.credit.approvedExtraHours = 2;
    assert.deepEqual(fixtureValidation(data, settled), ['credit_hours_exceeded']);
  }
  return documents.length + 1;
}

export function assertFixtureTarget(uri, environment) {
  if (environment === 'production') throw new Error('Advising schedule UI fixtures are forbidden in production.');
  const name = /^mongodb(?:\+srv)?:\/\/[^/]+\/([^/?#]+)(?:\?|$)/.exec(uri || '')?.[1];
  if (!DATABASE.test(name || '')) {
    throw new Error('MONGO_URI must name a dedicated usms_advising_schedule_ui or usms_advising_schedule_ui_<suffix> database.');
  }
  return name;
}

function ownershipFilters(data) {
  const USERS = data.staff.concat(data.students).map((user) => user._id);
  const STUDENT_IDS = data.students.map((student) => student._id);
  const owned = new Map();
  const byIds = (model, ids) => owned.set(model.collection.name, { _id: { $in: ids } });
  byIds(M.User, USERS);
  byIds(M.AcademicTerm, [termId]);
  byIds(M.Course, data.courses.map((course) => course._id));
  byIds(M.Instructor, data.instructors.map((instructor) => instructor._id));
  byIds(M.CourseOffering, data.offerings.map((offering) => offering._id));
  byIds(M.Section, data.sections.map((section) => section._id));
  byIds(M.ScheduleGroup, data.groups.map((group) => group._id));
  byIds(M.Setting, data.settings.map((setting) => setting._id));
  for (const model of [M.Schedule, M.ScheduleActivity, M.SlotChangeRequest, M.MandatoryCourseRemovalRequest, M.ExtraHoursRequest, M.FinancialRecord]) {
    owned.set(model.collection.name, { student: { $in: STUDENT_IDS }, term: termId });
  }
  for (const model of [M.CourseAttempt, M.WalletTransaction]) owned.set(model.collection.name, { student: { $in: STUDENT_IDS } });
  owned.set(M.Notification.collection.name, { recipient: { $in: USERS } });
  return owned;
}

async function assertIsolated(db, collections, owned, seeded, session) {
  for (const name of collections) {
    const filter = seeded && owned.has(name) ? { $nor: [owned.get(name)] } : {};
    if (await db.collection(name).findOne(filter, { projection: { _id: 1 }, session })) {
      throw new Error(seeded ? `Unrelated data exists in ${name}.` : `First seed requires an empty database. Records exist in ${name}.`);
    }
  }
}

async function insertFixtures(data, session) {
  const { term, overbooked, ...batches } = data;
  for (const docs of Object.values(batches)) {
    if (!docs.length) continue;
    await docs[0].constructor.insertMany(docs.filter((doc) => doc !== overbooked), { session, ordered: true });
  }
  // Bypass only the production calendar and over-capacity guards these fixtures deliberately exercise.
  for (const doc of [term, overbooked]) {
    const now = new Date();
    await doc.constructor.collection.insertOne({ ...doc.toObject({ virtuals: false }), createdAt: now, updatedAt: now, __v: 0 }, { session });
  }
}

export async function main(args = process.argv.slice(2)) {
  if (args.length > 1 || (args.length && !['--help', '--dry-run', '--reset', '--cleanup'].includes(args[0]))) {
    throw new Error('Use one documented action at a time. See --help.');
  }
  const [action] = args;
  if (action === '--help') {
    console.log('npm run seed:advising-schedule-ui -- [--dry-run | --reset | --cleanup]\nSee src/seed/advisingScheduleUi/README.md.');
    return;
  }
  const dryRun = action === '--dry-run';
  const name = dryRun ? null : assertFixtureTarget(process.env.MONGO_URI, process.env.NODE_ENV);
  const password = process.env.ADVISING_SCHEDULE_UI_PASSWORD || process.env.SEED_PASSWORD || 'Password123!';
  if (action !== '--cleanup' && passwordProblems(password).length) throw new Error('Choose a valid fixture password.');
  const data = buildAdvisingScheduleUiFixtures({ passwordHash: await bcrypt.hash(password, 10) });
  const count = await validateAdvisingScheduleUiFixtures(data);
  if (dryRun) {
    console.log(`Validated ${count} fixture records, validation cases, and payment eligibility offline.`);
    return;
  }
  if (action !== '--cleanup' && notificationEmailMode() !== 'off'
    && (notificationEmailMode() !== 'allowlist' || notificationEmailAllowlist().size)) {
    throw new Error('Set NOTIFICATION_EMAIL_MODE=off or use an empty notification email allowlist.');
  }
  // Delay automatic collection and index creation until the target has passed the ownership checks.
  mongoose.set('autoCreate', false);
  mongoose.set('autoIndex', false);
  const connection = await connectDB();
  if (connection.name !== name) throw new Error('Connected database differs from the validated fixture target.');
  const db = connection.db;
  const marker = await M.Setting.collection.findOne({ _id: markerId, key: MARKER, 'value.version': 1 });
  if ((action === '--reset' || action === '--cleanup') && !marker) throw new Error('No advising schedule UI fixture marker found.');
  const owned = ownershipFilters(data);
  const collectionNames = async () => (await db.listCollections({ type: 'collection' }, { nameOnly: true }).toArray())
    .map(({ name: collection }) => collection).filter((collection) => !collection.startsWith('system.'));
  await assertIsolated(db, await collectionNames(), owned, !!marker);
  if (marker && action === undefined) {
    console.log('Fixtures already exist. UI progress preserved.');
    return;
  }
  if (action !== '--cleanup') {
    const models = [...new Map(Object.values(M).filter((model) => model?.collection && owned.has(model.collection.name))
      .map((model) => [model.collection.name, model.baseModelName ? M[model.baseModelName] : model])).values()];
    for (const model of models) {
      await model.createCollection();
      await model.createIndexes();
    }
  }
  const collections = await collectionNames();
  await connection.transaction(async (session) => {
    await assertIsolated(db, collections, owned, !!marker, session);
    if (marker) {
      const currentMarker = await M.Setting.collection.findOne({ _id: markerId, key: MARKER, 'value.version': 1 }, { session });
      if (!currentMarker) throw new Error('Fixture marker changed. Run the command again.');
      for (const [collection, filter] of owned) {
        if (collections.includes(collection)) await db.collection(collection).deleteMany(filter, { session });
      }
    }
    if (action !== '--cleanup') await insertFixtures(data, session);
  });
  if (action === '--cleanup') {
    console.log('Fixture records removed.');
    return;
  }
  console.log(`Fixtures ready in ${name}. Advising closes at ${data.term.advisingDeadline.toISOString()}.`);
  console.table([...data.staff, ...data.students].map((user) => ({
    email: user.email, studentId: user.studentId || '', scenario: user.studentId ? STUDENTS[user.email.split('@')[0].slice(4)] : user.role,
  })));
  console.log('See src/seed/advisingScheduleUi/README.md.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main();
  } catch (error) {
    console.error(`Advising schedule UI fixture failed: ${error.message.replace(/mongodb(?:\+srv)?:\/\/\S+/g, '[MongoDB URI redacted]')}`);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
