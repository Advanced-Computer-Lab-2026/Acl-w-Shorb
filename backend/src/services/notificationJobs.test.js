import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Notification, Student, Staff, TermStanding, AcademicTerm, Schedule } from '../models/index.js';
import { probationWarningTerm, generateDeadlineReminders, generateProbationWarnings, deliverNotificationEmails } from './notificationJobs.js';
import { notificationEmailAllowed, notificationEmailDelivery } from './notificationEmailPolicy.js';

const query = (value) => ({ lean() { return this; }, populate() { return this; },
  then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
  async *cursor() { yield* value; } });
const standing = (season, academicYear = '2026/2027', state = 'probation') => ({ season, academicYear, standing: state });
const now = new Date('2026-11-16T10:00:00Z');
const email = 'test@student.guc.edu.eg';
function allowEmail(t, value = email) {
  const previous = process.env.NOTIFICATION_EMAIL_ALLOWLIST;
  process.env.NOTIFICATION_EMAIL_ALLOWLIST = value;
  t.after(() => {
    if (previous === undefined) delete process.env.NOTIFICATION_EMAIL_ALLOWLIST;
    else process.env.NOTIFICATION_EMAIL_ALLOWLIST = previous;
  });
}

test('probation requires two adjacent regular semesters and ignores Summer', () => {
  const second = standing('spring');
  assert.equal(probationWarningTerm([standing('winter'), second]), second);
  const winter = standing('winter', '2027/2028');
  assert.equal(probationWarningTerm([second, standing('summer'), winter]), winter);
  assert.equal(probationWarningTerm([standing('winter')]), null);
  assert.equal(probationWarningTerm([standing('winter', '2025/2026'), second]), null);
  assert.equal(probationWarningTerm([standing('winter', '2026/2027', 'good'), second]), null);
  assert.equal(probationWarningTerm([standing('winter'), second, winter]), null, 'do not repeat at semester three');
  const newSecond = standing('spring', '2028/2029');
  assert.equal(probationWarningTerm([standing('spring', '2027/2028', 'good'), standing('winter', '2028/2029'), newSecond]), newSecond);
});

test('probation job uses completed standings, current advising students and a stable second-term key', async (t) => {
  allowEmail(t);
  t.mock.method(AcademicTerm, 'findOne', () => query({ academicYear: '2026/2027', season: 'summer' }));
  t.mock.method(Student, 'find', (filter) => {
    assert.equal(filter.studentType, 'advising'); assert.equal(filter.accountStatus, 'active');
    return query([{ _id: 'student', email }, { _id: 'unlisted', email: 'fake@student.guc.edu.eg' }]);
  });
  t.mock.method(TermStanding, 'find', () => query([{ ...standing('winter'), _id: 'first' }, { ...standing('spring'), _id: 'second' }]));
  const writes = t.mock.method(Notification, 'updateOne', async (filter, update) => {
    const allowed = update.$setOnInsert.recipient === 'student';
    assert.equal(filter.dedupeKey, `probation-warning:${allowed ? 'student' : 'unlisted'}:second`);
    assert.deepEqual(update.$setOnInsert.email, { requested: allowed, status: allowed ? 'pending' : 'skipped' });
    assert.match(update.$setOnInsert.message, /following semester.*termination/);
  });
  await generateProbationWarnings(now);
  assert.equal(writes.mock.callCount(), 2);
});

test('deadline reminders are grouped per eligible staff member and skipped for empty workloads', async (t) => {
  allowEmail(t);
  const deadline = new Date(now.getTime() + 48 * 3600000);
  t.mock.method(AcademicTerm, 'find', (filter) => {
    assert.deepEqual(filter.advisingDeadline, { $gt: now, $lte: deadline });
    return query([{ _id: 'term', advisingDeadline: deadline, timezone: 'Africa/Cairo', name: 'Winter' }]);
  });
  t.mock.method(Staff, 'find', (filter) => {
    assert.equal(filter.accountStatus, 'active');
    return query([{ _id: 'advisor', role: 'advisor', email }, { _id: 'unlisted', role: 'advisor', email: 'fake@guc.edu.eg' }, { _id: 'coordinator', role: 'coordinator' }]);
  });
  t.mock.method(Student, 'distinct', async (field, filter) => filter.assignedAdvisor ? ['assigned'] : ['all']);
  t.mock.method(Schedule, 'aggregate', async (pipeline) => {
    assert.equal(pipeline[0].$match.kind, 'advising');
    return pipeline[0].$match.student.$in[0] === 'assigned' ? [{ count: 7 }] : [];
  });
  const writes = t.mock.method(Notification, 'updateOne', async (filter, update) => {
    assert.match(filter.dedupeKey, /:48h:(advisor|unlisted)$/);
    assert.match(update.$setOnInsert.message, /7 open advising schedules/);
    assert.equal(update.$setOnInsert.link, `/students?studentType=advising&advisor=${update.$setOnInsert.recipient}`);
    const allowed = update.$setOnInsert.recipient === 'advisor';
    assert.deepEqual(update.$setOnInsert.email, { requested: allowed, status: allowed ? 'pending' : 'skipped' });
  });
  await generateDeadlineReminders(now);
  assert.equal(writes.mock.callCount(), 2);
});

function queuedMail(t, overrides = {}) {
  allowEmail(t);
  const note = { _id: 'notification', recipient: 'student', type: 'probation_warning', title: 'Probation warning', message: 'Warning', entity: { id: 'standing' }, email: { attempts: 0 }, ...overrides };
  let claimed = false;
  t.mock.method(Notification, 'findOneAndUpdate', (filter, update) => {
    assert.equal(filter['email.status'], 'pending');
    assert.equal(filter['email.requested'], true);
    assert.ok(update.$set['email.claimToken']);
    const result = claimed ? null : note; claimed = true; return query(result);
  });
  t.mock.method(Student, 'findById', () => query({ _id: 'student', studentType: 'advising', accountStatus: 'active', email: 'test@student.guc.edu.eg' }));
  const writes = [];
  t.mock.method(Notification, 'updateOne', async (filter, update) => { assert.ok(filter['email.claimToken']); writes.push(update); });
  const marker = t.mock.method(TermStanding, 'updateOne', async () => {});
  return { writes, marker };
}

test('notification email requires an exact normalized address and defaults to disabled', (t) => {
  allowEmail(t, '');
  assert.deepEqual(notificationEmailDelivery(email), { requested: false, status: 'skipped' });
  delete process.env.NOTIFICATION_EMAIL_ALLOWLIST;
  assert.equal(notificationEmailAllowed(email), false);
  process.env.NOTIFICATION_EMAIL_ALLOWLIST = ' Other@guc.edu.eg, TEST@student.guc.edu.eg , *@guc.edu.eg, guc.edu.eg ';
  assert.equal(notificationEmailAllowed(`  ${email.toUpperCase()}  `), true);
  assert.equal(notificationEmailAllowed('other@guc.edu.eg'), true);
  for (const address of ['fake@guc.edu.eg', 'test@student.guc.edu.eg.fake', '*@guc.edu.eg', '', undefined]) {
    assert.equal(notificationEmailAllowed(address), false);
  }
});

test('removing an allowlisted address blocks pending email without stamping probation delivery', async (t) => {
  const { writes, marker } = queuedMail(t);
  process.env.NOTIFICATION_EMAIL_ALLOWLIST = '';
  await deliverNotificationEmails(now, async () => assert.fail('unlisted mail must never reach SMTP'));
  assert.equal(writes[0].$set['email.status'], 'skipped');
  assert.equal(marker.mock.callCount(), 0);
});

test('delivery rechecks the current account address', async (t) => {
  const { writes, marker } = queuedMail(t);
  t.mock.method(Student, 'findById', () => query({ studentType: 'advising', accountStatus: 'active', email: 'changed@student.guc.edu.eg' }));
  await deliverNotificationEmails(now, async () => assert.fail('changed address must never reach SMTP'));
  assert.equal(writes[0].$set['email.status'], 'skipped');
  assert.equal(marker.mock.callCount(), 0);
});

test('successful email uses GUC address and stamps the standing only after delivery', async (t) => {
  const { writes, marker } = queuedMail(t);
  await deliverNotificationEmails(now, async (mail) => {
    assert.equal(mail.to, 'test@student.guc.edu.eg');
    assert.equal(marker.mock.callCount(), 0);
    return { delivered: true };
  });
  assert.equal(writes[0].$set['email.status'], 'sent');
  assert.equal(marker.mock.callCount(), 1);
});

test('development console output does not count as sent or consume delivery attempts', async (t) => {
  const { writes, marker } = queuedMail(t);
  await deliverNotificationEmails(now, async () => ({ delivered: false }));
  assert.equal(writes[0].$set['email.status'], undefined);
  assert.ok(writes[0].$set['email.nextAttemptAt'] > now);
  assert.equal(writes[0].$inc, undefined);
  assert.equal(marker.mock.callCount(), 0);
});

test('SMTP failures back off and eventually stop retrying', async (t) => {
  const { writes, marker } = queuedMail(t, { email: { attempts: 4 } });
  t.mock.method(console, 'error', () => {});
  await deliverNotificationEmails(now, async () => { throw new Error('SMTP unavailable'); });
  assert.equal(writes[0].$set['email.status'], 'failed');
  assert.equal(writes[0].$inc['email.attempts'], 1);
  assert.equal(marker.mock.callCount(), 0);
});

test('queued reminders are cancelled if the deadline changed or no open schedules remain', async (t) => {
  const { writes } = queuedMail(t, { type: 'advising_deadline_reminder', dedupeKey: 'old-deadline' });
  t.mock.method(Staff, 'findById', () => query({ role: 'coordinator', accountStatus: 'active', email }));
  t.mock.method(AcademicTerm, 'findById', () => query({ advisingDeadline: new Date(now.getTime() + 3600000) }));
  await deliverNotificationEmails(now, async () => { assert.fail('stale reminder must not send'); });
  assert.equal(writes[0].$set['email.status'], 'skipped');
});

test('queued reminders recheck the workload immediately before email delivery', async (t) => {
  const deadline = new Date(now.getTime() + 3600000);
  const { writes } = queuedMail(t, { type: 'advising_deadline_reminder', dedupeKey: `deadline:${deadline.toISOString()}` });
  t.mock.method(Staff, 'findById', () => query({ role: 'advisor', advising: { isMember: true }, accountStatus: 'active', email }));
  t.mock.method(AcademicTerm, 'findById', () => query({ _id: 'term', advisingDeadline: deadline }));
  t.mock.method(Student, 'distinct', async () => []);
  t.mock.method(Schedule, 'aggregate', async () => []);
  await deliverNotificationEmails(now, async () => { assert.fail('empty workload must not receive email'); });
  assert.equal(writes[0].$set['email.status'], 'skipped');
});

test('allowlisted deadline reminders deliver the current workload without stamping probation', async (t) => {
  const deadline = new Date(now.getTime() + 3600000);
  const { writes, marker } = queuedMail(t, { type: 'advising_deadline_reminder', dedupeKey: `deadline:${deadline.toISOString()}` });
  t.mock.method(Staff, 'findById', () => query({ role: 'coordinator', accountStatus: 'active', email }));
  t.mock.method(AcademicTerm, 'findById', () => query({ _id: 'term', name: 'Winter', advisingDeadline: deadline }));
  t.mock.method(Student, 'distinct', async () => ['student']);
  t.mock.method(Schedule, 'aggregate', async () => [{ count: 2 }]);
  await deliverNotificationEmails(now, async (mail) => {
    assert.equal(mail.to, email);
    assert.match(mail.text, /2 open advising schedules/);
    return { delivered: true };
  });
  assert.equal(writes[0].$set['email.status'], 'sent');
  assert.equal(marker.mock.callCount(), 0);
});
