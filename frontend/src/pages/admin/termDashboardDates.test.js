import assert from 'node:assert/strict';
import test from 'node:test';
import { termDashboardDates } from './termDashboardDates.js';

const term = {
  timezone: 'Africa/Cairo',
  termStart: '2026-09-19',
  teachingStart: '2026-10-01',
  teachingEnd: '2027-01-15',
  termEnd: '2027-01-31',
  advisingDeadline: '2026-10-14T22:30:00Z',
  swapDeadline: '2026-10-16T19:00:00Z',
  installment: { dueDate: '2027-02-01' },
};

test('the advisor calendar shows the effective advising cutoff in the term time zone', () => {
  const advisingClosesAt = '2027-01-30T22:00:00Z';
  const dates = termDashboardDates({ ...term, advisingClosesAt }, new Date('2026-11-01'), { advisingOnly: true });

  assert.equal(dates.advisingDeadline.instant.toISOString(), '2027-01-30T22:00:00.000Z');
  assert.equal(dates.advisingDeadline.day, '2027-01-31');
  assert.deepEqual(dates.byDay.get('2027-01-31').map(({ label }) => label), ['Term ends', 'Advising deadline']);
  assert.equal(dates.byDay.has('2026-10-16'), false);
  assert.equal(dates.byDay.has('2027-02-01'), false);
});

test('a closed advising deadline stays visible and staff calendars keep the other configured dates', () => {
  const now = new Date('2026-11-01');
  const advisorDates = termDashboardDates(term, now, { advisingOnly: true });
  const staffDates = termDashboardDates(term, now);

  assert.equal(advisorDates.nextDeadline, undefined);
  assert.equal(advisorDates.advisingDeadline.label, 'Advising deadline');
  assert.equal(staffDates.byDay.get('2026-10-16')[0].label, 'Swap deadline');
  assert.equal(staffDates.nextDeadline.label, 'Installment due');
});
