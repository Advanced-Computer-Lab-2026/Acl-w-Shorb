// Run from frontend/: node --test src/components/terms/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toFormValues, validateTerm, toTermBody } from './termForm.js';

const valid = {
  ...toFormValues(null),
  academicYear: '2027/2028',
  season: 'winter',
  termStart: '2027-09-18',
  termEnd: '2028-01-30',
  teachingStart: '2027-09-25',
  teachingEnd: '2028-01-06',
  advisingDeadline: '2027-10-01T23:59',
  swapDeadline: '2027-09-30T23:59',
};

test('a complete term has no errors', () => {
  assert.deepEqual(validateTerm(valid), {});
});

test('missing and badly formatted fields are reported', () => {
  const errors = validateTerm(toFormValues(null));
  assert.ok(errors.academicYear && errors.season && errors.termStart && errors.swapDeadline);
  assert.match(validateTerm({ ...valid, academicYear: '2027/2029' }).academicYear, /consecutive/);
  assert.match(validateTerm({ ...valid, academicYear: '27/28' }).academicYear, /look like/);
});

test('season windows, order and deadline windows match the backend rules', () => {
  assert.match(validateTerm({ ...valid, termStart: '2027-08-30' }).termStart, /Winter 2027\/2028 must start in September 2027/);
  assert.match(validateTerm({ ...valid, termEnd: '2028-02-01' }).termEnd, /must end in January 2028/);
  assert.match(validateTerm({ ...valid, season: 'spring' }).termStart, /must start in February 2028/);
  assert.match(validateTerm({ ...valid, teachingEnd: valid.teachingStart }).teachingEnd, /must end after it starts/);
  assert.match(validateTerm({ ...valid, swapDeadline: '2027-10-15T23:59' }).swapDeadline, /first week of teaching/);
  assert.match(validateTerm({ ...valid, advisingDeadline: '2027-07-01T23:59' }).advisingDeadline, /8 weeks before the term starts/);
  assert.match(validateTerm({ ...valid, installmentDueDate: '2028-02-01' }).installmentLabel, /Name the installment/);
});

test('the screenshot term is refused', () => {
  const errors = validateTerm({
    ...valid, academicYear: '2027/2028', season: 'spring', termStart: '2026-10-15', termEnd: '2026-10-23',
    teachingStart: '2026-10-16', teachingEnd: '2026-10-16', advisingDeadline: '2026-10-09T22:20', swapDeadline: '2026-10-22T22:20',
  });
  assert.deepEqual(Object.keys(errors).sort(), ['teachingEnd', 'termEnd', 'termStart']);
});

test('editing sends only the changed fields', () => {
  const term = { ...valid };
  const initial = { ...term };
  assert.deepEqual(toTermBody(initial, initial), {});
  const body = toTermBody({ ...initial, swapDeadline: '2027-09-29T12:00' }, initial);
  assert.deepEqual(Object.keys(body), ['swapDeadline']);
  assert.equal(body.swapDeadline, new Date('2027-09-29T12:00').toISOString());
  assert.deepEqual(toTermBody({ ...initial, isCurrent: true }, initial), { isCurrent: true });
});

test('creating sends every field, days as YYYY-MM-DD', () => {
  const body = toTermBody(valid);
  assert.equal(body.termStart, '2027-09-18');
  assert.equal(body.academicYear, '2027/2028');
  assert.equal(body.installment, undefined);
});

test('suggested calendars are valid for every season', async () => {
  const { suggestedDates } = await import('./termRules.js');
  ['winter', 'spring', 'summer'].forEach((season) => {
    const dates = suggestedDates('2027/2028', season);
    assert.deepEqual(validateTerm({ ...valid, season, ...dates }), {}, season);
  });
});

test('who can become the current term', async () => {
  const { currentTermBlock } = await import('./termRules.js');
  const now = new Date('2026-11-01T12:00:00Z');
  const winter = { _id: 'w', name: 'Winter 2026/2027', isCurrent: true, termStart: '2026-09-19', termEnd: '2027-01-31', teachingStart: '2026-10-17', teachingEnd: '2027-01-07' };
  const spring = { _id: 's', name: 'Spring 2026/2027', termStart: '2027-02-06', termEnd: '2027-06-30', teachingStart: '2027-02-13', teachingEnd: '2027-05-27' };
  const summer = { _id: 'u', name: 'Summer 2026/2027', termStart: '2027-07-01', termEnd: '2027-07-31', teachingStart: '2027-07-03', teachingEnd: '2027-07-28' };
  const old = { _id: 'o', name: 'Spring 2025/2026', termStart: '2026-02-07', termEnd: '2026-06-30', teachingStart: '2026-02-14', teachingEnd: '2026-05-28' };
  const terms = [winter, spring, summer, old];
  assert.match(currentTermBlock(spring, terms, now), /still teaching until 7 Jan 2027/);
  assert.match(currentTermBlock(old, terms, now), /has ended/);
  const afterTeaching = new Date('2027-01-10T12:00:00Z');
  assert.equal(currentTermBlock(spring, terms, afterTeaching), null);
  assert.match(currentTermBlock(summer, terms, afterTeaching), /Spring 2026\/2027 comes first/);
});

test('the form checks the summer -> next winter gap against the loaded terms', async () => {
  const { summerGapFor } = await import('./termRules.js');
  const terms = [{ _id: 'w', name: 'Winter 2027/2028', academicYear: '2027/2028', season: 'winter', termStart: '2027-09-25', termEnd: '2028-01-31' }];
  const summer = { academicYear: '2026/2027', season: 'summer', termStart: '2027-08-20', termEnd: '2027-09-17' };
  assert.match(summerGapFor(summer, terms).message, /must end by 11 Sept? 2027/);
  assert.equal(summerGapFor({ ...summer, termStart: '2027-08-01', termEnd: '2027-08-29' }, terms), null);
  assert.equal(summerGapFor(summer, []), null);
});
