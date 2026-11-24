import test from 'node:test';
import assert from 'node:assert/strict';
import { buildNotificationUiFixtures, validateNotificationUiFixtures, fixtureId, main } from './notificationsUi.js';
import { collectScheduleValidationIssues } from '../services/scheduleValidationService.js';
import { probationWarningTerm } from '../services/notificationJobs.js';
import { financialReversalNeedsAction, financialReversalKind } from '../services/financialReversalService.js';
import { validatePlan, nextTerms } from '../services/graduationPlanService.js';

const now = new Date('2026-11-21T12:00:00Z');
const build = (extra = {}) => buildNotificationUiFixtures({ passwordHash: 'test-only-hash', now, ...extra });

test('all fixture models validate without a database and reference only fixture courses and students', async () => {
  const data = build();
  assert.ok(await validateNotificationUiFixtures(data) > 150);
  const courses = new Set(data.courses.map((c) => String(c._id)));
  const students = new Set(data.students.map((s) => String(s._id)));
  data.schedules.forEach((s) => {
    assert.ok(students.has(String(s.student)));
    s.items.forEach((item) => assert.ok(courses.has(String(item.course))));
  });
  assert.equal(data.notifications.length, 25);
  assert.ok(data.notifications.every((n) => n.type === 'system' && String(n.recipient) === String(fixtureId('student:inbox'))));
});

test('review schedule is complete; normal groups are swap-compatible and seat counts match schedules', async () => {
  const data = build();
  await validateNotificationUiFixtures(data);
  const source = data.schedules.find((s) => s._id.equals(fixtureId('schedule:review')));
  const schedule = { ...source.toObject(), items: source.items.map((item) => ({ ...item.toObject(),
    course: data.courses.find((c) => c._id.equals(item.course)), offering: data.offerings.find((o) => o._id.equals(item.offering)),
    sections: Object.fromEntries(Object.entries(item.sections.toObject()).map(([type, id]) => [type, id && data.sections.find((s) => s._id.equals(id))])),
  })) };
  assert.deepEqual(collectScheduleValidationIssues({ schedule }), []);
  assert.equal(data.groups[0].courseSignature, data.groups[1].courseSignature);
  assert.deepEqual(data.groups.map((g) => g.tutorialNumbers), [[1], [2]]);
  for (const section of data.sections) {
    const count = data.schedules.flatMap((s) => s.items).filter((item) => Object.values(item.sections.toObject()).some((id) => id && section._id.equals(id))).length;
    assert.equal(section.assignedCount, count);
  }
});

test('only the intended probation student qualifies; a real mailbox replaces just that account', () => {
  const email = 'real.person@student.guc.edu.eg';
  const data = build({ email });
  assert.equal(data.students.filter((s) => s.email === email).length, 1);
  for (const key of ['probation', 'probation-one', 'probation-broken']) {
    const qualifying = probationWarningTerm(data.standings.filter((r) => r.student.equals(fixtureId(`student:${key}`))));
    assert.equal(Boolean(qualifying), key === 'probation');
  }
  assert.equal(data.students.find((s) => s._id.equals(fixtureId('student:probation-normal'))).studentType, 'normal');
  assert.throws(() => build({ email: 'personal@gmail.com' }), /student.guc.edu.eg/);
});

test('independent pending-reversal and outcome fixtures do not rely on completing payment tests first', async () => {
  const data = build();
  await validateNotificationUiFixtures(data);
  for (const key of ['refund', 'reverse-defer', 'pending-reversal']) {
    const record = data.financial.find((r) => r._id.equals(fixtureId(`financial:${key}`)));
    const request = data.requests.find((r) => r._id.equals(fixtureId(`extra:${key}`)));
    assert.ok(financialReversalKind(record, request));
    assert.equal(financialReversalNeedsAction(record, request), key === 'pending-reversal');
    assert.equal(record.amount, 2400);
  }
});

test('graduation draft is ready to submit and exit students have exactly one failed course', async () => {
  const data = build();
  await validateNotificationUiFixtures(data);
  const student = data.students.find((s) => s._id.equals(fixtureId('student:plan')));
  const remainingCourse = data.courses.find((c) => c.code === 'NTF 906');
  const remaining = new Map([[String(remainingCourse._id), { id: String(remainingCourse._id), code: remainingCourse.code,
    creditHours: remainingCourse.creditHours, prerequisites: [], offeringSeasons: remainingCourse.offeringSeasons }]]);
  const settings = Object.fromEntries(data.settings.map((s) => [s.key, s.value]));
  const result = validatePlan({ student, terms: data.plans[0].terms.map((t) => ({ academicYear: t.academicYear, season: t.season,
    creditHourLimit: t.creditHourLimit, courseIds: t.courses.map((c) => String(c.course)) })),
  remaining, doneIds: new Set(), allowedTerms: nextTerms(data.term), policy: { bands: settings['creditHours.standardAllowance'],
    probationPercent: 25, maxTotal: 34, approvedHoursByTerm: {} } });
  assert.deepEqual(result.issues, []);
  for (const key of ['exit-approve', 'exit-reject']) {
    const failed = data.attempts.filter((a) => a.student.equals(fixtureId(`student:${key}`)) && a.result === 'failed');
    assert.equal(failed.length, 1); assert.equal(failed[0].courseCode, 'NTF 907');
  }
});

test('alternate scenarios cover reminder absence without changing production calendar rules', async () => {
  const closed = build({ scenario: 'no-open' });
  assert.ok(closed.schedules.every((s) => s.state === 'processed'));
  const outside = build({ scenario: 'outside-window' });
  assert.equal((outside.term.advisingDeadline - now) / 3600000, 72);
  const expired = build({ scenario: 'expired' });
  assert.ok(expired.term.advisingDeadline < now);
  for (const scenario of ['no-open', 'outside-window', 'expired']) await validateNotificationUiFixtures(build({ scenario }));
  assert.throws(() => build({ scenario: 'unknown' }), /Unknown/);
});

test('unsafe database targets and conflicting CLI actions fail before connecting', async (t) => {
  const previous = { uri: process.env.MONGO_URI, mode: process.env.NODE_ENV };
  process.env.MONGO_URI = 'mongodb://127.0.0.1/ordinary_application';
  process.env.NODE_ENV = 'development';
  t.after(() => {
    if (previous.uri === undefined) delete process.env.MONGO_URI; else process.env.MONGO_URI = previous.uri;
    if (previous.mode === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous.mode;
  });
  await assert.rejects(main(['--cleanup']), /dedicated/);
  await assert.rejects(main(['--cleanup', '--reset']), /one documented action/);
  await assert.rejects(main(['--scenario=unknown']), /Unknown scenario/);
  process.env.NODE_ENV = 'production';
  await assert.rejects(main(['--cleanup']), /forbidden in production/);
});
