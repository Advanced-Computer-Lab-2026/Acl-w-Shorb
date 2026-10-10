// Run from backend/: node --test src/utils/termRules.test.js   (no database needed)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { termDateProblems, neighbourGapProblems } from './termRules.js';

const d = (s) => new Date(s);
// The seed's current term.
const winter = {
  academicYear: '2026/2027',
  season: 'winter',
  termStart: d('2026-09-19'),
  termEnd: d('2027-01-31'),
  teachingStart: d('2026-09-30'),
  teachingEnd: d('2027-01-07'),
  advisingDeadline: d('2026-10-14T20:59:59Z'),
  swapDeadline: d('2026-10-14T20:59:59Z'),
};
const spring = {
  academicYear: '2026/2027', season: 'spring', termStart: d('2027-02-07'), termEnd: d('2027-06-30'),
  teachingStart: d('2027-02-13'), teachingEnd: d('2027-06-10'), advisingDeadline: d('2027-02-20T21:59:59Z'), swapDeadline: d('2027-02-19T21:59:59Z'),
};
const summer = {
  academicYear: '2026/2027', season: 'summer', termStart: d('2027-07-15'), termEnd: d('2027-08-26'),
  teachingStart: d('2027-07-22'), teachingEnd: d('2027-08-19'), advisingDeadline: d('2027-07-23T12:00:00Z'), swapDeadline: d('2027-07-23T12:00:00Z'),
};
const fields = (term) => termDateProblems(term).map((p) => p.field).sort();

test('valid winter, spring and summer terms have no problems', () => {
  assert.deepEqual(termDateProblems(winter), []);
  assert.deepEqual(termDateProblems(spring), []);
  assert.deepEqual(termDateProblems(summer), []);
});

test('teaching follows the season; the term may start before it', () => {
  assert.deepEqual(fields({ ...winter, termStart: d('2026-09-02') }), []); // term starts before September teaching: fine
  assert.match(termDateProblems({ ...winter, teachingStart: d('2026-10-01') })[0].message, /teaching must start in September 2026/);
  assert.ok(fields({ ...winter, teachingEnd: d('2027-02-02') }).includes('teachingEnd'));
  assert.match(termDateProblems({ ...spring, teachingEnd: d('2027-05-27') })[0].message, /teaching must end in June 2027/);
  // Summer teaching: July or August, exactly 4 weeks
  assert.match(termDateProblems({ ...summer, teachingEnd: d('2027-08-20') })[0].message, /exactly 4 weeks, so it must end on 19 Aug 2027/);
  assert.match(termDateProblems({ ...summer, teachingStart: d('2027-06-30'), teachingEnd: d('2027-07-28') })[0].message, /must start in July or August 2027/);
});

test('the screenshot term is refused', () => {
  const problems = termDateProblems({
    academicYear: '2027/2028', season: 'spring', termStart: d('2026-10-15'), termEnd: d('2026-10-23'),
    teachingStart: d('2026-10-16'), teachingEnd: d('2026-10-16'), advisingDeadline: d('2026-10-09T19:20:00Z'), swapDeadline: d('2026-10-22T19:20:00Z'),
  });
  const byField = Object.fromEntries(problems.map((p) => [p.field, p.message]));
  assert.match(byField.teachingStart, /Spring 2027\/2028 teaching must start in February 2028/);
  assert.match(byField.teachingEnd, /teaching must end in June 2028/);
  assert.match(byField.advisingDeadline, /\(the term start\)/);
});

test('the term wraps teaching by at most 4 weeks on each side', () => {
  assert.match(termDateProblems({ ...winter, termStart: d('2026-10-01') })[0].message, /cannot start after teaching starts/);
  assert.match(termDateProblems({ ...winter, termStart: d('2026-09-01') })[0].message, /at most 4 weeks before teaching: on or after 2 Sept? 2026/);
  assert.match(termDateProblems({ ...winter, termEnd: d('2027-01-06') })[0].message, /cannot end before teaching ends/);
  assert.match(termDateProblems({ ...winter, termEnd: d('2027-02-05') })[0].message, /at most 4 weeks after teaching: by 4 Feb 2027/);
});

test('deadlines close by the end of the 2nd week of teaching', () => {
  assert.deepEqual(fields({ ...winter, swapDeadline: d('2026-09-29T12:00:00Z') }), ['swapDeadline']); // before teaching
  assert.deepEqual(fields({ ...winter, swapDeadline: d('2026-10-15T00:00:00Z') }), ['swapDeadline']); // after 14 Oct
  assert.deepEqual(fields({ ...winter, swapDeadline: d('2026-09-30T00:00:00Z') }), []);
  assert.deepEqual(fields({ ...winter, advisingDeadline: d('2026-09-19T12:00:00Z') }), []); // from the term start
  assert.deepEqual(fields({ ...winter, advisingDeadline: d('2026-09-18T12:00:00Z') }), ['advisingDeadline']);
  assert.deepEqual(fields({ ...winter, advisingDeadline: d('2026-10-15T00:00:00Z') }), ['advisingDeadline']);
});

test('installment', () => {
  assert.deepEqual(fields({ ...winter, installment: { label: 'Spring', dueDate: d('2027-02-01') } }), []);
  assert.deepEqual(fields({ ...winter, installment: { dueDate: d('2027-02-01') } }), ['installment.label']);
  assert.deepEqual(fields({ ...winter, installment: { label: 'x', dueDate: d('2026-09-01') } }), ['installment.dueDate']);
});

test('consecutive terms are at least 1 week apart', () => {
  const named = (t, name) => ({ ...t, name });
  const W = named(winter, 'Winter 2026/2027');
  const S = named(spring, 'Spring 2026/2027');
  const U = named(summer, 'Summer 2026/2027');
  assert.deepEqual(neighbourGapProblems(S, [W, U]), []);
  // Spring 6 days after Winter ends
  assert.match(neighbourGapProblems({ ...S, termStart: d('2027-02-06') }, [W])[0].message, /must start on or after 7 Feb 2027 \(1 week later\)/);
  // Summer starting 6 days after Spring ends; 7 days is enough
  assert.match(neighbourGapProblems({ ...U, termStart: d('2027-07-06') }, [S])[0].message, /on or after 7 Jul 2027 \(1 week later\)/);
  assert.deepEqual(neighbourGapProblems({ ...U, termStart: d('2027-07-07') }, [S]), []);
  // A Winter overlapping the previous Summer, seen from both sides
  const nextWinter = named({ ...winter, academicYear: '2027/2028', termStart: d('2027-09-01'), termEnd: d('2028-01-31') }, 'Winter 2027/2028');
  assert.match(neighbourGapProblems(nextWinter, [U])[0].message, /Summer 2026\/2027 ends 26 Aug 2027, so this term must start on or after 2 Sept? 2027/);
  assert.match(neighbourGapProblems(U, [nextWinter])[0].message, /must end by 25 Aug 2027 \(1 week before it\)/);
});
