import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingAdvisorProblem, parseTime, slotTimeProblem } from './appointmentRules.js';

test('parseTime reads 24-hour HH:MM and rejects anything else', () => {
  assert.equal(parseTime('00:00'), 0);
  assert.equal(parseTime('09:30'), 570);
  assert.equal(parseTime('23:59'), 1439);
  for (const bad of ['24:00', '9:30', '09:60', '', null, undefined, 930, '09:30:00']) {
    assert.equal(parseTime(bad), null, String(bad));
  }
});

test('slotTimeProblem enforces order and the 30 minute to 4 hour length', () => {
  assert.equal(slotTimeProblem(540, 600), null);
  assert.equal(slotTimeProblem(540, 570), null); // exactly 30 minutes
  assert.equal(slotTimeProblem(540, 780), null); // exactly 4 hours
  assert.match(slotTimeProblem(null, 600), /HH:MM/);
  assert.match(slotTimeProblem(600, 600), /before/);
  assert.match(slotTimeProblem(600, 540), /before/);
  assert.match(slotTimeProblem(540, 569), /at least 30/);
  assert.match(slotTimeProblem(540, 781), /4 hours/);
});

test('bookingAdvisorProblem: only the student\'s assigned advisor', () => {
  const mine = '64b000000000000000000001';
  const other = '64b000000000000000000002';
  assert.equal(bookingAdvisorProblem({ assignedAdvisor: mine }, { advisor: mine }), null);
  // populated documents on either side
  assert.equal(bookingAdvisorProblem({ assignedAdvisor: { _id: mine } }, { advisor: { _id: mine } }), null);
  assert.match(bookingAdvisorProblem({ assignedAdvisor: mine }, { advisor: other }), /assigned advisor/);
  assert.match(bookingAdvisorProblem({ assignedAdvisor: null }, { advisor: mine }), /no assigned advisor/);
  assert.match(bookingAdvisorProblem({}, { advisor: mine }), /no assigned advisor/);
});
