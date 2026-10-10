import test from 'node:test';
import assert from 'node:assert/strict';
import { getDeadlineStatus } from './schedule.js';

const now = new Date('2026-10-08T12:00:00.000Z').getTime();

test('deadline status fails closed when the deadline is missing or invalid', () => {
  assert.deepEqual(getDeadlineStatus(null, now), {
    isKnown: false,
    isPassed: false,
    timestamp: null,
  });
  assert.deepEqual(getDeadlineStatus('not-a-date', now), {
    isKnown: false,
    isPassed: false,
    timestamp: null,
  });
});

test('deadline status distinguishes future and expired deadlines', () => {
  assert.equal(getDeadlineStatus('2026-10-08T12:00:01.000Z', now).isPassed, false);
  assert.equal(getDeadlineStatus('2026-10-08T12:00:00.000Z', now).isPassed, true);
  assert.equal(getDeadlineStatus('2026-10-08T11:59:59.000Z', now).isPassed, true);
});
