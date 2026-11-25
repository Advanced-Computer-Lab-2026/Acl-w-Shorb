import test from 'node:test';
import assert from 'node:assert/strict';
import { ScheduleActivity, Student } from '../models/index.js';
import { getScheduleActivityHistory } from './scheduleActivityService.js';

function query(value) {
  return {
    select() { return this; },
    sort() { return this; },
    async lean() { return value; },
  };
}

test('history combines action and staff search with an inclusive Cairo date range', async (t) => {
  t.mock.method(Student, 'find', () => query([{ _id: 'student' }]));
  const find = t.mock.method(ScheduleActivity, 'find', () => query([]));
  await getScheduleActivityHistory(null, { action: 'reopened', from: '2026-04-24', to: '2026-04-24', search: 'Dr. Name' });
  const filter = find.mock.calls[0].arguments[0];
  assert.equal(filter.action, 'reopened');
  assert.equal(filter.at.$gte.toISOString(), '2026-04-23T22:00:00.000Z');
  assert.equal(filter.at.$lt.toISOString(), '2026-04-24T21:00:00.000Z');
  assert.ok(filter.$or[1]['actor.fullName'].test('dr. name'));
  assert.ok(filter.$or[2]['actor.email'].test('dr. name'));
});

test('history rejects a date that rolls over into the next month', async (t) => {
  t.mock.method(Student, 'find', () => query([]));
  await assert.rejects(getScheduleActivityHistory(null, { from: '2026-02-30' }), /start date is invalid/);
});
