import 'dotenv/config';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import * as M from '../models/index.js';
import { cairoDayStart } from '../services/financialRecordService.js';
import { financialReversalKind } from '../services/financialReversalService.js';
import { assertEligible, quoteExtraHours } from '../services/extraHoursRules.js';
import { deriveWorkflow } from '../services/workflowService.js';
import { passwordProblems } from '../utils/password.js';
import personSnapshot from '../utils/personSnapshot.js';

const day = 86400000;
const databasePattern = /^usms_extra_hours_ui(?:_[a-z0-9]+)?$/;
const studentFixtures = [['wallet', 5000], ['defer', 1000], ['gateway', 0]];
const staffStudentFixtures = [
  ['refund', 600],
  ['void', 1100],
  ['processed', 100],
  ['settled', 1200],
  ['direct', 1300],
  ['attempts', 250, 'فاطمة "إبراهيم", اختبار'],
  ['directvoid', 1400],
];
const exportAttemptCount = 201;

function staffFinancialFixtures({ now, term, students, schedules, sections, coordinator, addRequest }) {
  const cairoToday = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Cairo' }).format(now);
  const filterDay = new Date(Date.parse(cairoToday) - 2 * day).toISOString().slice(0, 10);
  const followingDay = new Date(Date.parse(filterDay) + day).toISOString().slice(0, 10);
  const start = cairoDayStart(filterDay).getTime();
  const before = new Date(start - 1);
  const after = cairoDayStart(followingDay);
  const noon = new Date(start + 12 * 3600000);
  const approvedAt = new Date(start - 2 * day);
  const cancelledAt = new Date(after.getTime() + 3600000);
  const cancellationReason = 'Fixture cancellation before financial reversal.';
  const actor = personSnapshot(coordinator);
  const records = [];
  const walletTransactions = [];

  const addRecord = (request, { reference, status, createdAt, payment, deferral }) => {
    const issuedAt = payment?.paidAt || deferral?.confirmedAt;
    const record = new M.FinancialRecord({
      reference, status, createdAt, payment, deferral,
      kind: deferral ? 'deferred_charge' : 'payment',
      student: request.student, studentSnapshot: request.studentSnapshot,
      extraHoursRequest: request._id, term: term._id, amount: request.totalCost, currency: request.currency,
      ...(issuedAt ? { document: { number: `DOC-${reference}`, issuedAt } } : {}),
      history: [
        ...(!deferral && status !== 'initiated' ? [{ to: 'initiated', at: createdAt }] : []),
        ...(status === 'settled' ? [{ to: 'outstanding', at: deferral.confirmedAt }] : []),
        { to: status, at: status === 'settled' ? cancelledAt : issuedAt || createdAt, note: payment?.failureReason },
      ],
    });
    records.push(record);
    return record;
  };

  const settle = (request, record, schedule, { cancelled = true, processed = false, pendingAddition = false } = {}) => {
    const paid = record.kind === 'payment';
    const settledAt = paid ? record.payment.paidAt : record.deferral.confirmedAt;
    const status = paid ? 'paid' : 'deferred_to_next_installment';
    request.activatedAt = settledAt;
    request.settlement = {
      option: paid ? 'pay_now' : 'defer_to_installment', status: cancelled ? 'cancelled' : status,
      chosenAt: record.createdAt, settledAt, activeRecord: record._id,
    };
    request.history.push({ from: 'awaiting_payment_choice', to: status, at: settledAt });
    if (cancelled) {
      request.cancellation = { cancelledAt, cancelledBy: actor, reason: cancellationReason };
      request.history.push({ from: status, to: 'cancelled', at: cancelledAt, by: actor, note: cancellationReason });
    }
    schedule.credit.approvedExtraHours = request.requestedHours;
    schedule.readyForReviewAt = approvedAt;
    schedule.validation.checkedAt = approvedAt;
    for (const [offset, course] of request.courses.entries()) {
      const section = sections[offset + 1];
      // Exercise cleanup of an unapplied addition alongside an active item in the same unprocessed schedule.
      const pending = pendingAddition && offset === 1;
      if (!pending) section.assignedCount += 1;
      schedule.items.push({
        course: course.course, courseCode: course.courseCode, creditHours: course.creditHours,
        offering: section.offering, sections: { lecture: pending ? null : section._id },
        source: 'extra_hours', state: pending ? 'pending_settlement' : 'active',
        extraHoursRequest: request._id, addedAt: settledAt,
      });
    }
    if (processed) {
      schedule.state = 'processed';
      schedule.processedAt = new Date(settledAt.getTime() + 3600000);
      schedule.processedBy = actor;
    }
  };

  const first = studentFixtures.length;
  const [refund, voidRequest, processed, settled, direct, attempts, directVoid] = staffStudentFixtures.map((_, i) => (
    addRequest(first + i, [1, 2], approvedAt)
  ));
  const walletPayment = addRecord(refund, {
    reference: 'TXN-EH-REFUND', status: 'succeeded', createdAt: before,
    payment: { method: 'wallet', attempt: 1, paidAt: new Date(start) },
  });
  const debit = new M.WalletTransaction({
    student: refund.student, type: 'debit', reason: 'payment', amount: walletPayment.amount,
    balanceAfter: students[first].walletBalance, financialRecord: walletPayment._id,
    extraHoursRequest: refund._id, reference: walletPayment.reference, createdAt: walletPayment.payment.paidAt,
  });
  walletPayment.payment.walletTransaction = debit._id;
  walletTransactions.push(debit);
  settle(refund, walletPayment, schedules[first]);

  const installment = { installmentTerm: term._id, installmentLabel: term.installment.label, installmentDueDate: term.installment.dueDate };
  const outstandingCharge = addRecord(voidRequest, {
    reference: 'DEF-EH-VOID', status: 'outstanding', createdAt: before,
    deferral: { ...installment, confirmedAt: noon },
  });
  settle(voidRequest, outstandingCharge, schedules[first + 1], { pendingAddition: true });

  const gateway = { method: 'gateway', gatewayProvider: 'stripe_test' };
  addRecord(processed, {
    reference: 'TXN-EH-PREV-FAILED', status: 'failed', createdAt: before,
    payment: { ...gateway, attempt: 1, failureReason: 'Fixture card decline.' },
  });
  addRecord(processed, {
    reference: 'TXN-EH-PREV-CANCELLED', status: 'cancelled', createdAt: new Date(start),
    payment: { ...gateway, attempt: 2, failureReason: 'Fixture checkout cancelled.' },
  });
  const gatewayPayment = addRecord(processed, {
    reference: 'TXN-EH-PROCESSED', status: 'succeeded', createdAt: new Date(start + 3600000),
    payment: { ...gateway, attempt: 3, paidAt: noon, gatewayTransactionId: 'pi_eh_staff_processed' },
  });
  settle(processed, gatewayPayment, schedules[first + 2], { processed: true });

  const settledCharge = addRecord(settled, {
    reference: 'DEF-EH-SETTLED', status: 'settled', createdAt: before,
    deferral: { ...installment, confirmedAt: noon },
  });
  settle(settled, settledCharge, schedules[first + 3]);

  const directPayment = addRecord(direct, {
    reference: 'TXN-EH-DIRECT', status: 'succeeded', createdAt: before,
    payment: { ...gateway, attempt: 1, paidAt: noon },
  });
  settle(direct, directPayment, schedules[first + 4], { cancelled: false });

  const directCharge = addRecord(directVoid, {
    reference: 'DEF-EH-DIRECT', status: 'outstanding', createdAt: before,
    deferral: { ...installment, confirmedAt: noon },
  });
  settle(directVoid, directCharge, schedules[first + 6], { cancelled: false });

  const failedAttempt = (reference, attempt, createdAt) => addRecord(attempts, {
    reference, status: 'failed', createdAt,
    payment: { ...gateway, attempt, failureReason: 'Fixture card decline.' },
  });
  failedAttempt('TXN-EH-BEFORE', 1, before);
  for (let i = 1; i <= exportAttemptCount; i += 1) {
    failedAttempt(`TXN-EH-EXPORT-${String(i).padStart(3, '0')}`, i + 1, new Date(start + (i - 1) * 60000));
  }
  failedAttempt('TXN-EH-AFTER', exportAttemptCount + 2, after);
  addRecord(attempts, {
    reference: 'TXN-EH-INITIATED', status: 'initiated', createdAt: cancelledAt,
    payment: { ...gateway, attempt: exportAttemptCount + 3 },
  });
  attempts.settlement = { option: 'pay_now', status: 'failed', chosenAt: before };
  attempts.history.push({ from: 'awaiting_payment_choice', to: 'failed', at: before });

  const requestById = new Map([refund, voidRequest, processed, settled, direct, attempts, directVoid]
    .map((request) => [request.id, request]));
  const expectedReversals = new Map([
    [walletPayment.reference, 'refund_to_wallet'],
    [outstandingCharge.reference, 'cancel_deferred_charge'],
    [gatewayPayment.reference, 'refund_to_wallet'],
    [directPayment.reference, 'refund_to_wallet'],
    [directCharge.reference, 'cancel_deferred_charge'],
  ]);
  for (const record of records) {
    assert.equal(financialReversalKind(record, requestById.get(String(record.extraHoursRequest))), expectedReversals.get(record.reference) ?? null);
  }
  assert.equal(records.filter((record) => record.student.equals(attempts.student) && record.status === 'failed'
    && record.createdAt >= new Date(start) && record.createdAt < after).length, exportAttemptCount);
  return { records, walletTransactions, filterDay };
}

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
  const fixtures = term.installment?.dueDate ? [...studentFixtures, ...staffStudentFixtures] : studentFixtures;
  const students = fixtures.map(([label, walletBalance, name], index) => new M.Student({
    fullName: name || `Extra Hours ${label}`, email: `eh.${label}@student.guc.edu.eg`, studentId: `98-${98201 + index}`,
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
    return schedule;
  });
  const policy = Object.fromEntries(M.DEFAULT_SETTINGS.map(({ key, value }) => [key, value]));
  const requests = [];
  function addRequest(index, courseIndices, at = now) {
    const student = students[index];
    const schedule = schedules[index];
    const reservations = requests.filter((request) => request.student.equals(student._id));
    const quote = quoteExtraHours({ student, schedule, policy, reservations, courses: courseIndices.map((i) => courses[i]) });
    assertEligible(quote);
    const byAdvisor = personSnapshot(advisor);
    const byCoordinator = personSnapshot(coordinator);
    const note = 'Approved for the extra-hours manual test.';
    const request = new M.ExtraHoursRequest({
      ...quote, term: term._id, student: student._id, schedule: schedule._id,
      createdAt: at,
      studentSnapshot: personSnapshot(student), requestedBy: byAdvisor,
      decision: { status: 'approved', decidedAt: at, decidedBy: byCoordinator, note },
      settlement: { status: 'awaiting_payment_choice' },
      history: [
        { to: 'pending', by: byAdvisor, at },
        { from: 'pending', to: 'approved', by: byCoordinator, at, note },
        { from: 'not_applicable', to: 'awaiting_payment_choice', by: byCoordinator, at },
      ],
    });
    requests.push(request);
    return request;
  }
  for (const [index, courseIndices] of [[0, [1, 2]], [0, [3]], [1, [1, 2]], [2, [1, 2]]]) {
    addRequest(index, courseIndices);
  }
  const financial = term.installment?.dueDate
    ? staffFinancialFixtures({ now, term, students, schedules, sections, coordinator, addRequest })
    : null;
  students.forEach((student, index) => {
    student.workflow = deriveWorkflow(student, term._id, { schedule: schedules[index] }, now);
  });
  const groups = [[term], staff, students, courses, offerings, sections, schedules, requests];
  if (financial) groups.push(financial.records, financial.walletTransactions);
  await Promise.all(groups.flat().map((doc) => doc.validate()));
  assert.ok(term.termStart <= now && now <= term.termEnd);
  assert.deepEqual(requests.slice(0, 4).map((request) => request.totalCost), [2400, 800, 2400, 2400]);
  for (const section of sections) {
    const assigned = schedules.flatMap((schedule) => schedule.items).filter((item) => section._id.equals(item.sections?.lecture));
    assert.equal(section.assignedCount, assigned.length);
  }
  if (financial) {
    assert.equal(financial.records.length, 212);
    assert.ok(requests.slice(4).every((request) => request.totalCost === 2400));
    assert.deepEqual(schedules.slice(studentFixtures.length).map((schedule) => schedule.credit.approvedExtraHours), [3, 3, 3, 3, 3, 0, 3]);
  }
  if (dryRun) {
    console.log(`Validated extra-hours fixture models and scenario totals, including ${financial?.records.length ?? 0} staff financial records.`);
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
  if (financial) {
    console.log(`Staff financial records: /financial-records (${financial.records.length} records). Cairo filter date: ${financial.filterDay}.`);
    for (const record of financial.records.filter((entry) => !entry.reference.startsWith('TXN-EH-EXPORT-'))) {
      console.log(`${record.reference} ${record.studentSnapshot.studentId} /financial-records/${record._id}`);
    }
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
