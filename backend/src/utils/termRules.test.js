// Run from backend/: node --test src/utils/termRules.test.js   (no database needed)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { termDateProblems, summerGapProblem, summerGapNeighbour } from './termRules.js';

const d = (s) => new Date(s);
const winter = {
  academicYear: '2026/2027',
  season: 'winter',
  termStart: d('2026-09-19'),
  termEnd: d('2027-01-31'),
  teachingStart: d('2026-10-17'),
  teachingEnd: d('2027-01-07'),
  advisingDeadline: d('2026-10-24T21:59:59Z'),
  swapDeadline: d('2026-10-24T21:59:59Z'),
};
const fields = (term) => termDateProblems(term).map((p) => p.field).sort();

test('a valid winter, spring and summer term have no problems', () => {
  assert.deepEqual(termDateProblems(winter), []);
  assert.deepEqual(termDateProblems({
    academicYear: '2026/2027', season: 'spring', termStart: d('2027-02-06'), termEnd: d('2027-06-30'),
    teachingStart: d('2027-02-13'), teachingEnd: d('2027-05-27'), advisingDeadline: d('2027-02-20T21:59:59Z'), swapDeadline: d('2027-02-19T21:59:59Z'),
  }), []);
  assert.deepEqual(termDateProblems({
    academicYear: '2026/2027', season: 'summer', termStart: d('2027-08-01'), termEnd: d('2027-08-29'),
    teachingStart: d('2027-08-01'), teachingEnd: d('2027-08-27'), advisingDeadline: d('2027-07-15T12:00:00Z'), swapDeadline: d('2027-08-05T12:00:00Z'),
  }), []);
});

test('the screenshot case: wrong year and months for the season', () => {
  const problems = termDateProblems({
    academicYear: '2027/2028', season: 'spring', termStart: d('2026-10-15'), termEnd: d('2026-10-23'),
    teachingStart: d('2026-10-16'), teachingEnd: d('2026-10-16'), advisingDeadline: d('2026-10-09T19:20:00Z'), swapDeadline: d('2026-10-22T19:20:00Z'),
  });
  const byField = Object.fromEntries(problems.map((p) => [p.field, p.message]));
  assert.match(byField.termStart, /Spring 2027\/2028 must start in February 2028/);
  assert.match(byField.termEnd, /must end in June 2028/);
  assert.match(byField.teachingEnd, /must end after it starts/);
  assert.equal(problems.length, 3); // 22 Oct is inside the first week after the stated 16 Oct teaching start
});

test('season windows', () => {
  assert.deepEqual(fields({ ...winter, termStart: d('2026-08-30') }), ['termStart']);
  assert.deepEqual(fields({ ...winter, termEnd: d('2027-02-01') }), ['termEnd']);
  // Summer: starts in July or August, lasts exactly 4 weeks (may end in the next month)
  const summer = { academicYear: '2026/2027', season: 'summer', termStart: d('2027-07-15'), termEnd: d('2027-08-12') };
  assert.deepEqual(termDateProblems(summer), []);
  assert.match(termDateProblems({ ...summer, termEnd: d('2027-08-15') })[0].message, /exactly 4 weeks, so it must end on 12 Aug 2027/);
  assert.match(termDateProblems({ ...summer, termStart: d('2027-06-28'), termEnd: d('2027-07-26') })[0].message, /must start in July or August 2027/);
  assert.deepEqual(termDateProblems({ ...summer, termStart: d('2027-08-20'), termEnd: d('2027-09-17') }), []);
});

test('date order', () => {
  assert.ok(fields({ ...winter, teachingStart: d('2026-09-01') }).includes('teachingStart'));
  assert.ok(fields({ ...winter, teachingEnd: d('2027-01-31T00:00:01Z') }).includes('teachingEnd'));
});

test('deadline windows', () => {
  // swap: from teaching start to the end of the 7th day after it
  assert.deepEqual(fields({ ...winter, swapDeadline: d('2026-10-16T12:00:00Z') }), ['swapDeadline']);
  assert.deepEqual(fields({ ...winter, swapDeadline: d('2026-10-25T00:00:00Z') }), ['swapDeadline']);
  assert.deepEqual(fields({ ...winter, swapDeadline: d('2026-10-17T00:00:00Z') }), []);
  // advising: from 8 weeks before the term starts (25 Jul 2026)
  assert.deepEqual(fields({ ...winter, advisingDeadline: d('2026-07-26T00:00:00Z') }), []);
  assert.deepEqual(fields({ ...winter, advisingDeadline: d('2026-07-24T00:00:00Z') }), ['advisingDeadline']);
  assert.deepEqual(fields({ ...winter, advisingDeadline: d('2026-11-01T00:00:00Z') }), ['advisingDeadline']);
});

test('installment', () => {
  assert.deepEqual(fields({ ...winter, installment: { label: 'Spring', dueDate: d('2027-02-01') } }), []);
  assert.deepEqual(fields({ ...winter, installment: { dueDate: d('2027-02-01') } }), ['installment.label']);
  assert.deepEqual(fields({ ...winter, installment: { label: 'x', dueDate: d('2026-09-01') } }), ['installment.dueDate']);
});

test('summer ends at least 2 weeks before the next winter', () => {
  assert.deepEqual(summerGapNeighbour('2026/2027', 'summer'), { academicYear: '2027/2028', season: 'winter' });
  assert.deepEqual(summerGapNeighbour('2027/2028', 'winter'), { academicYear: '2026/2027', season: 'summer' });
  assert.equal(summerGapNeighbour('2026/2027', 'spring'), null);
  const summer = { name: 'Summer 2026/2027', season: 'summer', termStart: d('2027-08-20'), termEnd: d('2027-09-17') };
  const winter = { name: 'Winter 2027/2028', season: 'winter', termStart: d('2027-09-25'), termEnd: d('2028-01-31') };
  assert.match(summerGapProblem(summer, winter).message, /must end by 11 Sept? 2027/);
  assert.match(summerGapProblem(winter, summer).message, /must start on or after 1 Oct 2027/);
  assert.equal(summerGapProblem(winter, { ...summer, termEnd: d('2027-09-11') }), null);
  assert.equal(summerGapProblem(summer, null), null);
});
