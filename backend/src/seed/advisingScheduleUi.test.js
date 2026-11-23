import test from 'node:test';
import assert from 'node:assert/strict';
import { assertFixtureTarget, buildAdvisingScheduleUiFixtures, fixtureId, main, validateAdvisingScheduleUiFixtures } from './advisingScheduleUi.js';
import { isUnresolvedSettlement } from '../services/extraHoursSettlementRules.js';

test('fixtures meet model, validation, capacity and payment expectations offline', async () => {
  const now = new Date('2026-11-23T12:00:00Z');
  const fixtures = buildAdvisingScheduleUiFixtures({ passwordHash: 'fixture-hash', now });
  assert.ok(await validateAdvisingScheduleUiFixtures(fixtures) > 100);
  assert.equal(fixtures.term.advisingDeadline.toISOString(), '2026-11-30T12:00:00.000Z');
  assert.equal(new Set([...fixtures.staff, ...fixtures.students].map((user) => user.email)).size, 18);
  const ready = fixtures.schedules.find((schedule) => schedule._id.equals(fixtureId('schedule:staleprocess')));
  assert.equal(ready.state, 'ready_for_review');
  assert.equal(ready.validation.isComplete, true);
  assert.equal(ready.items[0].sections.lab, null);
  const full = fixtures.sections.find((section) => section._id.equals(fixtureId('section:709:lecture:1')));
  assert.deepEqual([full.assignedCount, full.capacity], [1, 1]);
  for (const request of fixtures.requests) {
    assert.ok(isUnresolvedSettlement(request));
    const record = fixtures.financial.find((attempt) => attempt.extraHoursRequest.equals(request._id));
    assert.equal(record.status, request.settlement.status);
    assert.equal(record.amount, request.totalCost);
    assert.equal(record.student.toString(), request.student.toString());
  }
});

test('unsafe DB targets and conflicting CLI actions are rejected before any connection', async () => {
  const valid = 'mongodb://host1:27017,host2:27017/usms_advising_schedule_ui_qa1?replicaSet=local';
  assert.equal(assertFixtureTarget(valid, 'development'), 'usms_advising_schedule_ui_qa1');
  assert.throws(() => assertFixtureTarget(valid, 'production'), /forbidden in production/);
  for (const name of ['dev', 'usms_advising_schedule_ui_backup_1', 'usms_notification_ui', '']) {
    assert.throws(() => assertFixtureTarget(`mongodb://localhost/${name}`, 'test'), /dedicated/);
  }
  await assert.rejects(main(['--reset', '--cleanup']), /one documented action/);
  await assert.rejects(main(['--unknown']), /one documented action/);
});
