/** Isolated manual notification fixtures. See notificationsUi.md. Never runs application email jobs. */
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import connectDB from '../config/db.js';
import * as M from '../models/index.js';
import { STUDENT_EMAIL } from '../models/User.js';
import { passwordProblems } from '../utils/password.js';
import personSnapshot from '../utils/personSnapshot.js';
import { nextTerms } from '../services/graduationPlanService.js';
import { deriveWorkflow } from '../services/workflowService.js';
import { quoteExtraHours, assertEligible } from '../services/extraHoursRules.js';
import { notificationEmailAllowlist, notificationEmailMode } from '../config/notificationEmail.js';
import { confirmMyCardPayment, payMyExtraHoursRequest } from '../controllers/extraHoursRequestController.js';
import { setGatewayClientForTests } from '../services/paymentGatewayService.js';
import createStripeFake from '../services/stripeFakeTestUtils.js';
import { mongoDatabaseName } from './mongoUri.js';

const HOUR = 3600000;
const MARKER = 'fixtures.notificationsUi.v1';
export const fixtureId = (key) => new mongoose.Types.ObjectId(createHash('sha256').update(`notification-ui-v1:${key}`).digest('hex').slice(0, 24));
const ref = (key) => fixtureId(`student:${key}`);
const studentKeys = ['review', 'finance-approve', 'finance-reject', 'gateway', 'wallet', 'defer', 'refund', 'reverse-defer', 'pending-reversal',
  'plan', 'exit-approve', 'exit-reject', 'removal', 'probation', 'probation-one', 'probation-broken', 'probation-normal', 'normal-a', 'normal-b', 'normal-assign', 'inbox'];
const staffKeys = ['admin', 'coordinator', 'advisor', 'idle-advisor'];
const userIds = [...studentKeys.map(ref), ...staffKeys.map((key) => fixtureId(key))];
const scenarios = ['default', 'no-open', 'outside-window', 'expired'];

export function buildNotificationUiFixtures({ passwordHash, email = '', now = new Date(), scenario = 'default' }) {
  if (!scenarios.includes(scenario)) throw new Error('Unknown notification fixture scenario.');
  if (email && !STUDENT_EMAIL.test(email)) throw new Error('NOTIFICATION_TEST_EMAIL must be a real @student.guc.edu.eg address.');
  const month = now.getUTCMonth();
  const year = month < 8 ? now.getUTCFullYear() - 1 : now.getUTCFullYear();
  const season = month >= 8 || month < 2 ? 'winter' : month < 6 ? 'spring' : 'summer';
  const when = (hours) => new Date(now.getTime() + hours * HOUR);
  // Intentionally synthetic calendar, inserted natively only in the dedicated fixture DB.
  // This makes deadline tests possible all year without changing real terms or production validation.
  const term = new M.AcademicTerm({ _id: fixtureId('term'), academicYear: `${year}/${year + 1}`, season,
    name: `${season[0].toUpperCase()}${season.slice(1)} ${year}/${year + 1}`,
    termStart: when(-14 * 24), teachingStart: when(-7 * 24), teachingEnd: when(110 * 24), termEnd: when(120 * 24),
    advisingDeadline: when(scenario === 'outside-window' ? 72 : scenario === 'expired' ? -1 : 36),
    swapDeadline: when(36), timezone: 'Africa/Cairo', isCurrent: true,
    installment: { label: 'Notification UI test installment', dueDate: when(130 * 24) },
  });
  const staff = staffKeys.map((key) => new M.Staff({ _id: fixtureId(key),
    fullName: `Notify ${key}`, email: `notify.${key}@guc.edu.eg`, passwordHash,
    role: key === 'admin' ? 'administrator' : key.includes('advisor') ? 'advisor' : 'coordinator',
    advising: { isMember: key.includes('advisor') },
  }));
  const advisor = staff.find((s) => s.role === 'advisor');
  const coordinator = staff.find((s) => s.role === 'coordinator');
  const students = studentKeys.map((key, index) => new M.Student({ _id: ref(key),
    fullName: `Notify ${key}`, email: key === 'probation' && email ? email : `notify.${key}@student.guc.edu.eg`,
    studentId: `98-${String(96000 + index)}`, passwordHash,
    studentType: key.startsWith('normal-') || key === 'probation-normal' ? 'normal' : 'advising',
    major: 'CS', currentSemester: key.startsWith('normal-') ? 7 : 8,
    academicStanding: key.startsWith('probation') ? 'probation' : 'good',
    gpa: key.startsWith('probation') ? 4 : 2,
    advisingReasons: key.startsWith('probation') ? ['probation'] : ['transfer'],
    ...(key.startsWith('normal-') || key === 'probation-normal' ? {} : {
      assignedAdvisor: advisor._id, advisorHistory: [{ advisor: advisor._id, assignedBy: coordinator._id, assignedAt: when(-48) }],
    }),
    walletBalance: key === 'wallet' ? 10000 : 0,
  }));
  const student = (key) => students.find((s) => s._id.equals(ref(key)));
  const specs = [
    [901, 'Normal swap course', 3, { lecture: 2, tutorial: 2 }, 7],
    [902, 'Advising review course', 3, { lecture: 2, tutorial: 2 }, 8],
    [903, 'Finance baseline (24 credits)', 24, { lecture: 2 }, 8],
    [904, 'Extra-hours test course', 3, { lecture: 2 }, 8],
    [905, 'Mandatory removal course', 3, { tutorial: 2 }, 8],
    [906, 'Remaining graduation-plan course', 3, { lecture: 2 }, 8],
    [907, 'Remaining failed exit-exam course', 3, { lecture: 2 }, 8],
  ];
  const courses = specs.map(([number, name, creditHours, contactHours, semester]) => new M.Course({
    _id: fixtureId(`course:${number}`), code: `NTF ${number}`, name, creditHours, contactHours,
    courseType: 'core', placements: [{ major: 'CS', semester }], offeringSeasons: ['winter', 'spring', 'summer'], prerequisites: [],
  }));
  const course = (number) => courses.find((c) => c.code === `NTF ${number}`);
  const offerings = courses.map((c) => new M.CourseOffering({ _id: fixtureId(`offering:${c.code}`), course: c._id,
    courseCode: c.code, term: term._id, eligibleGroups: c.placements.map((p) => ({ major: p.major, semester: p.semester })),
    status: 'published', publishedAt: when(-24), publishedBy: coordinator._id,
  }));
  const offering = (number) => offerings.find((o) => o.course.equals(course(number)._id));
  const sections = courses.flatMap((c, index) => Object.entries(c.contactHours.toObject()).filter(([, hours]) => hours > 0)
    .flatMap(([type], component) => [1, 2].map((group) => new M.Section({
      _id: fixtureId(`section:${c.code}:${type}:${group}`), course: c._id, term: term._id,
      offering: offerings[index]._id, type, groupNumber: group, label: `${type} ${group}`, capacity: 100, assignedCount: 0,
      ...(c.code === 'NTF 901' ? { major: 'CS', semester: 7, studyGroup: group } : {}),
      meetings: [{ day: ['SUN', 'MON', 'TUE', 'WED', 'THU'][index % 5], startMinute: 495 + component * 120 + (group - 1) * 240,
        endMinute: 585 + component * 120 + (group - 1) * 240, room: `NTF-${index}-${component}-${group}` }],
    }))));
  const sectionIds = (number, group = 1) => Object.fromEntries(['lecture', 'tutorial', 'lab'].map((type) => [type,
    sections.find((s) => s.course.equals(course(number)._id) && s.type === type && s.groupNumber === group)?._id || null]));
  const item = (number, group = 1, extra = {}) => ({ _id: fixtureId(`item:${number}:${group}:${extra.extraHoursRequest || 'base'}`),
    course: course(number)._id, courseCode: course(number).code, creditHours: course(number).creditHours,
    offering: offering(number)._id, sections: sectionIds(number, group), source: 'eligible', ...extra });
  const groups = [1, 2].map((groupNumber) => new M.ScheduleGroup({ _id: fixtureId(`group:${groupNumber}`),
    term: term._id, major: 'CS', semester: 7, groupNumber, label: `Notify group ${groupNumber}`, status: 'published', publishedAt: when(-24),
    entries: [{ course: course(901)._id, courseCode: 'NTF 901', offering: offering(901)._id, tutorialNumber: groupNumber, sections: sectionIds(901, groupNumber) }],
  }));
  const schedules = [];
  function schedule(key, items, state = 'draft', extra = {}) {
    const s = student(key);
    const doc = new M.Schedule({ _id: fixtureId(`schedule:${key}`), term: term._id, student: s._id, studentId: s.studentId,
      kind: s.studentType === 'normal' ? 'standard' : 'advising', state: scenario === 'no-open' ? 'processed' : state,
      revision: 1, items, credit: { standardAllowance: 24, approvedExtraHours: 0 }, createdBy: personSnapshot(advisor), ...extra });
    if (doc.state === 'processed') { doc.processedAt = when(-24); doc.processedBy = personSnapshot(advisor); }
    if (doc.state === 'ready_for_review') doc.readyForReviewAt = when(-24);
    schedules.push(doc); return doc;
  }
  schedule('normal-a', [item(901)], 'processed', { standardGroup: groups[0]._id, standardTutorial: 1 });
  schedule('normal-b', [item(901, 2)], 'processed', { standardGroup: groups[1]._id, standardTutorial: 2 });
  schedule('review', [item(902)]);
  schedule('removal', [item(905, 1, { source: 'mandatory', isMandatory: true })]);
  for (const key of ['finance-approve', 'finance-reject', 'gateway', 'wallet', 'defer', 'refund', 'reverse-defer', 'pending-reversal']) schedule(key, [item(903)]);

  const attempts = [];
  for (const key of ['plan', 'exit-approve', 'exit-reject', 'removal']) {
    for (const c of courses) {
      if (key === 'plan' && c.code === 'NTF 906') continue;
      const failed = (key.startsWith('exit-') && c.code === 'NTF 907') || (key === 'removal' && c.code === 'NTF 905');
      attempts.push(new M.CourseAttempt({ _id: fixtureId(`attempt:${key}:${c.code}`), student: ref(key), course: c._id,
        courseCode: c.code, courseName: c.name, creditHours: c.creditHours, academicYear: `${year - 1}/${year}`, season: 'spring',
        semesterNumber: 6, attemptType: 'regular', result: failed ? 'failed' : 'passed', grade: { numeric: failed ? 5 : 2 } }));
    }
  }
  const standings = ['probation', 'probation-one', 'probation-broken', 'probation-normal'].flatMap((key) =>
    (key === 'probation-one' ? ['spring'] : ['winter', 'spring']).map((termSeason, index) => new M.TermStanding({
      _id: fixtureId(`standing:${key}:${termSeason}`), student: ref(key), academicYear: `${year - 2}/${year - 1}`, season: termSeason,
      semesterNumber: index + 1, standing: key === 'probation-broken' && index === 0 ? 'good' : 'probation', termGpa: 4, cumulativeGpa: 4,
    })));
  const plans = [new M.GraduationPlan({ _id: fixtureId('plan'), student: ref('plan'), studentSnapshot: personSnapshot(student('plan')),
    createdBy: personSnapshot(advisor), status: 'draft', terms: nextTerms(term).map((t, i) => ({ ...t, creditHourLimit: 24,
      courses: i === 0 ? [{ course: course(906)._id, courseCode: 'NTF 906', creditHours: 3 }] : [] })),
    history: [{ to: 'draft', by: personSnapshot(advisor) }],
  })];
  const requests = [];
  const financial = [];
  const wallet = [new M.WalletTransaction({ _id: fixtureId('wallet-opening'), student: ref('wallet'),
    type: 'credit', reason: 'refund', amount: 10000, balanceAfter: 10000, reference: 'NTF-WALLET-OPENING',
    note: 'Synthetic opening balance for notification UI testing.' })];
  for (const key of ['gateway', 'wallet', 'defer', 'refund', 'reverse-defer', 'pending-reversal']) {
    const active = ['refund', 'reverse-defer', 'pending-reversal'].includes(key);
    const deferred = ['reverse-defer', 'pending-reversal'].includes(key);
    const request = new M.ExtraHoursRequest({ _id: fixtureId(`extra:${key}`), student: ref(key), term: term._id,
      schedule: fixtureId(`schedule:${key}`), studentSnapshot: personSnapshot(student(key)), requestedBy: personSnapshot(advisor),
      courses: [{ course: course(904)._id, courseCode: 'NTF 904', courseName: course(904).name, creditHours: 3, pricePerHour: 800, isRepeated: false }],
      decision: { status: 'approved', note: 'Fixture approval for payment UI tests.', decidedAt: when(-24), decidedBy: personSnapshot(coordinator) },
      settlement: { status: key === 'pending-reversal' ? 'cancelled' : active ? deferred ? 'deferred_to_next_installment' : 'paid' : 'awaiting_payment_choice',
        option: active ? deferred ? 'defer_to_installment' : 'pay_now' : key === 'gateway' ? 'pay_now' : null,
        ...(active ? { activeRecord: fixtureId(`financial:${key}`), settledAt: when(-24) } : {}) },
      ...(active ? { activatedAt: when(-24) } : {}),
      ...(key === 'pending-reversal' ? { cancellation: { cancelledAt: when(-1), reason: 'Fixture cancellation awaiting staff action.' } } : {}),
      history: [{ to: 'approved', by: personSnapshot(coordinator), note: 'Fixture: approval occurred before UI testing.' }],
    });
    requests.push(request);
    if (!active) continue;
    const s = schedules.find((s) => s.student.equals(ref(key)));
    s.items.push(item(904, 1, { source: 'extra_hours', extraHoursRequest: request._id }));
    s.credit.approvedExtraHours = 3;
    financial.push(new M.FinancialRecord({ _id: fixtureId(`financial:${key}`), reference: `NTF-${key.toUpperCase()}`,
      student: ref(key), studentSnapshot: personSnapshot(student(key)), term: term._id, extraHoursRequest: request._id,
      kind: deferred ? 'deferred_charge' : 'payment', status: deferred ? 'outstanding' : 'succeeded', amount: 2400,
      ...(deferred ? { deferral: { confirmedAt: when(-24), installmentLabel: term.installment.label, installmentTerm: term._id } }
        : { payment: { method: 'gateway', paidAt: when(-24), attempt: 1, gatewayProvider: 'sandbox' } }),
    }));
  }
  const slotChanges = [new M.SlotChangeRequest({ _id: fixtureId('refund-slot-change'), student: ref('refund'), term: term._id,
    schedule: fixtureId('schedule:refund'), scheduleItem: schedules.find((s) => s.student.equals(ref('refund'))).items[1]._id,
    course: course(904)._id, courseCode: 'NTF 904', currentSection: sectionIds(904).lecture, componentType: 'lecture', status: 'pending',
    studentSnapshot: personSnapshot(student('refund')), advisor: advisor._id,
  })];
  for (const s of schedules) for (const i of s.items) for (const sectionId of Object.values(i.sections.toObject())) {
    if (sectionId) sections.find((section) => section._id.equals(sectionId)).assignedCount += 1;
  }
  for (const s of students) {
    const ownSchedule = schedules.find((schedule) => schedule.student.equals(s._id));
    s.workflow = deriveWorkflow(s, term._id, { schedule: ownSchedule || null,
      pendingSlotChange: slotChanges.some((r) => r.student.equals(s._id) && r.status === 'pending') }, now);
  }
  const notifications = Array.from({ length: 25 }, (_, i) => new M.Notification({ _id: fixtureId(`inbox:${i}`), recipient: ref('inbox'),
    type: 'system', title: `Fixture inbox history ${i + 1}`, message: 'Seeded pagination sample; this is not a generated workflow event.',
    readAt: i < 20 ? when(-24) : null, createdAt: new Date(now.getTime() - (25 - i) * 60000),
  }));
  const settings = M.DEFAULT_SETTINGS.map((setting) => new M.Setting({ _id: fixtureId(`setting:${setting.key}`), ...setting }));
  settings.push(new M.Setting({ _id: fixtureId('marker'), key: MARKER, value: { version: 1, scenario, seededAt: now } }));
  return { term, staff, students, courses, offerings, sections, groups, schedules, attempts, standings, plans, requests, financial, wallet, slotChanges, notifications, settings };
}

export async function validateNotificationUiFixtures(data) {
  const documents = Object.values(data).flat();
  for (const doc of documents) {
    if (doc instanceof M.AcademicTerm) continue; // See the documented synthetic calendar above.
    await doc.validate();
  }
  if (!(data.term.termStart < data.term.teachingStart && data.term.termEnd > data.term.teachingEnd
    && data.term.advisingDeadline > data.term.teachingStart && data.term.advisingDeadline < data.term.termEnd)) throw new Error('Fixture calendar is invalid.');
  const policy = Object.fromEntries(data.settings.map((s) => [s.key, s.value]));
  for (const key of ['finance-approve', 'finance-reject']) {
    const quote = quoteExtraHours({ student: data.students.find((s) => s._id.equals(ref(key))),
      schedule: data.schedules.find((s) => s.student.equals(ref(key))), courses: [data.courses.find((c) => c.code === 'NTF 904')], policy });
    assertEligible(quote);
  }
  return documents.length;
}

async function assertDatabase() {
  if (process.env.NODE_ENV === 'production') throw new Error('Notification UI fixtures are forbidden in production.');
  if (!/^usms_notification_ui(?:_[a-z0-9]+)?$/.test(mongoDatabaseName(process.env.MONGO_URI || ''))) throw new Error('MONGO_URI must name a dedicated usms_notification_ui (or usms_notification_ui_suffix) database.');
  await connectDB();
  if (!/^usms_notification_ui(?:_[a-z0-9]+)?$/.test(mongoose.connection.name)) throw new Error('Connected database is not a notification UI test database.');
}

async function assertIsolated(session) {
  const known = new Map([
    [M.User.collection.name, { _id: { $nin: userIds } }],
    [M.Course.collection.name, { code: { $not: /^NTF 90[1-7]$/ } }],
    [M.AcademicTerm.collection.name, { _id: { $ne: fixtureId('term') } }],
  ]);
  for (const [name, filter] of known) {
    if (await mongoose.connection.db.collection(name).findOne(filter, { session })) throw new Error(`Unrelated data exists in ${name}; use an empty dedicated database.`);
  }
}

async function cleanup(session) {
  await assertIsolated(session);
  for (const [Model, filter] of [
    [M.Notification, { recipient: { $in: userIds } }], [M.ScheduleActivity, { student: { $in: studentKeys.map(ref) } }],
    [M.SwapRequest, { requester: { $in: studentKeys.map(ref) } }], [M.SlotChangeRequest, { student: { $in: studentKeys.map(ref) } }],
    [M.FinancialRecord, { student: { $in: studentKeys.map(ref) } }], [M.WalletTransaction, { student: { $in: studentKeys.map(ref) } }],
    [M.ExtraHoursRequest, { student: { $in: studentKeys.map(ref) } }], [M.ExitExamRequest, { student: { $in: studentKeys.map(ref) } }],
    [M.GraduationPlan, { student: { $in: studentKeys.map(ref) } }], [M.MandatoryCourseRemovalRequest, { student: { $in: studentKeys.map(ref) } }],
    [M.CourseAttempt, { student: { $in: studentKeys.map(ref) } }], [M.TermStanding, { student: { $in: studentKeys.map(ref) } }],
    [M.Schedule, { student: { $in: studentKeys.map(ref) } }], [M.ScheduleGroup, { term: fixtureId('term') }],
    [M.Section, { term: fixtureId('term') }], [M.CourseOffering, { term: fixtureId('term') }],
    [M.Course, { _id: { $in: [901, 902, 903, 904, 905, 906, 907].map((n) => fixtureId(`course:${n}`)) } }],
    [M.AcademicTerm, { _id: fixtureId('term') }], [M.User, { _id: { $in: userIds } }],
    [M.Setting, { key: { $in: [MARKER, ...M.DEFAULT_SETTINGS.map((s) => s.key)] } }],
  ]) await Model.collection.deleteMany(filter, { session });
}

async function status(preview) {
  const notifications = await M.Notification.find({ recipient: { $in: userIds } }).sort({ createdAt: 1 }).lean();
  const users = await M.User.find({ _id: { $in: userIds } }).select('email').lean();
  const emailFor = new Map(users.map((u) => [String(u._id), u.email]));
  console.table(notifications.filter((n) => n.type !== 'system').map((n) => ({ to: emailFor.get(String(n.recipient)), type: n.type,
    read: Boolean(n.readAt), emailRequested: n.email?.requested, emailStatus: n.email?.status,
    emailAttempts: n.email?.attempts || 0, sentAt: n.email?.sentAt || '', nextAttemptAt: n.email?.nextAttemptAt || '' })));
  if (preview) for (const n of notifications.filter((n) => ['probation_warning', 'advising_deadline_reminder'].includes(n.type))) {
    console.log(`\nPREVIEW ONLY — NO EMAIL SENT\nTo: ${emailFor.get(String(n.recipient))}\nSubject: ${n.title}\n${n.message}\n\nSign in to the USMS system to view the details.`);
  }
}

export async function main(args = process.argv.slice(2)) {
  if (args.includes('--help')) { console.log('npm run seed:notifications-ui -- [--dry-run | --reset | --cleanup | --status | --preview-emails | --simulate-gateway=failed|cancelled|succeeded] [--scenario=default|no-open|outside-window|expired]\nSee src/seed/notificationsUi.md.'); return; }
  const actions = args.filter((a) => !a.startsWith('--scenario='));
  const allowed = ['--dry-run', '--reset', '--cleanup', '--status', '--preview-emails', '--simulate-gateway=failed', '--simulate-gateway=cancelled', '--simulate-gateway=succeeded'];
  if (actions.length > 1 || actions.some((a) => !allowed.includes(a)) || args.filter((a) => a.startsWith('--scenario=')).length > 1) throw new Error('Use one documented action at a time.');
  const scenario = args.find((a) => a.startsWith('--scenario='))?.split('=')[1] || 'default';
  if (!scenarios.includes(scenario)) throw new Error('Unknown scenario.');
  const readOnly = actions.includes('--status') || actions.includes('--preview-emails');
  const simulation = actions.find((a) => a.startsWith('--simulate-gateway='));
  if (!actions.includes('--dry-run')) await assertDatabase();
  if (readOnly) { await status(actions.includes('--preview-emails')); return; }
  if (simulation) {
    await assertIsolated();
    if (!await M.Setting.exists({ key: MARKER })) throw new Error('Seed the notification UI fixtures first.');
    const request = await M.ExtraHoursRequest.findById(fixtureId('extra:gateway'));
    if (!request || !['awaiting_payment_choice', 'failed', 'cancelled'].includes(request.settlement.status)) throw new Error('Gateway fixture is already paid or missing. Reset fixtures before replaying.');
    if (await M.FinancialRecord.exists({ extraHoursRequest: request._id, status: 'initiated' })) {
      throw new Error('Finish the open checkout before simulating another gateway attempt.');
    }
    const user = await M.Student.findById(ref('gateway'));
    const params = { id: String(request._id) };
    const outcome = simulation.split('=')[1];
    const stripe = createStripeFake();
    const res = { set() {}, json(body) { this.body = body; } };
    setGatewayClientForTests(stripe);
    try {
      await payMyExtraHoursRequest({ user, params, body: { method: 'gateway' } }, res);
      const { id: sessionId } = stripe.lastSession();
      const { recordId } = res.body.payment;
      if (outcome === 'failed') stripe.decline(sessionId);
      if (outcome === 'succeeded') stripe.pay(sessionId);
      await confirmMyCardPayment({ user, params, body: { recordId, cancelled: outcome !== 'succeeded' } }, res);
    } finally {
      setGatewayClientForTests(null);
    }
    console.log(`Simulated Stripe checkout: ${outcome}. Inspect the notify.gateway inbox and transaction history.`);
    return;
  }
  if (actions.includes('--cleanup')) {
    if (!await M.Setting.exists({ key: MARKER })) throw new Error('No notification UI fixture marker found; nothing was removed.');
    await mongoose.connection.transaction(cleanup);
    console.log('Notification UI fixtures removed. No database was dropped.'); return;
  }
  const email = (process.env.NOTIFICATION_TEST_EMAIL || '').trim().toLowerCase();
  if (notificationEmailMode() !== 'allowlist' || [...notificationEmailAllowlist()].some((address) => address !== email)) {
    throw new Error('Use NOTIFICATION_EMAIL_MODE=allowlist with only NOTIFICATION_TEST_EMAIL allowed (or an empty allowlist). Fake staff accounts must never be allowed.');
  }
  if (email && !notificationEmailAllowlist().has(email)) throw new Error('Add NOTIFICATION_TEST_EMAIL to NOTIFICATION_EMAIL_ALLOWLIST before testing actual probation delivery.');
  const password = process.env.NOTIFICATION_TEST_PASSWORD || process.env.SEED_PASSWORD || 'Password123!';
  if (passwordProblems(password).length) throw new Error('Choose a valid NOTIFICATION_TEST_PASSWORD (uppercase, lowercase, number and symbol).');
  const data = buildNotificationUiFixtures({ passwordHash: await bcrypt.hash(password, 10), email, scenario });
  const count = await validateNotificationUiFixtures(data);
  if (actions.includes('--dry-run')) { console.log(`Validated ${count} documents and extra-hours eligibility. No DB connection, writes, jobs or email. Synthetic calendar validation is intentionally bypassed only for this isolated fixture.`); return; }
  const marker = await M.Setting.findOne({ key: MARKER }).lean();
  if (marker && !actions.includes('--reset')) { console.log('Fixtures already exist; all UI progress and delivery history preserved. Use --reset explicitly to replay.'); return; }
  await Promise.all([M.User, M.AcademicTerm, M.Course, M.CourseOffering, M.Section, M.ScheduleGroup, M.Schedule, M.ExtraHoursRequest,
    M.FinancialRecord, M.WalletTransaction, M.Notification, M.GraduationPlan, M.SlotChangeRequest, M.Setting, M.CourseAttempt, M.TermStanding].map((Model) => Model.init()));
  await mongoose.connection.transaction(async (session) => {
    await assertIsolated(session);
    if (marker) await cleanup(session);
    else {
      for (const { name } of await mongoose.connection.db.listCollections().toArray()) {
        if (await mongoose.connection.db.collection(name).findOne({}, { session })) throw new Error('First run requires an empty dedicated database. Existing records were not changed.');
      }
    }
    const rawTerm = data.term.toObject({ virtuals: false });
    await M.AcademicTerm.collection.insertOne(rawTerm, { session });
    for (const [key, docs] of Object.entries(data)) {
      if (key === 'term') continue;
      if (docs.length) await docs[0].constructor.insertMany(docs, { session, ordered: true });
    }
  });
  console.log(`Fixtures ready in ${mongoose.connection.name}; scenario ${scenario}. Start the backend only after seeding finishes.`);
  console.table([...data.staff, ...data.students].map((u) => ({ name: u.fullName, email: u.email, studentId: u.studentId || '', role: u.role })));
  console.log('See src/seed/notificationsUi.md for the UI workflow. Only the configured real student can receive notification email.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await main(); }
  catch (error) { console.error(`Notification UI fixture failed: ${error.message.replace(/mongodb(?:\+srv)?:\/\/\S+/g, '[MongoDB URI redacted]')}`); process.exitCode = 1; }
  finally { await mongoose.disconnect(); }
}
