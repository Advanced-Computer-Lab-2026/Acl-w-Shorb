// Run from frontend/: node --test src/components/terms/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toFormValues, validateTerm, toTermBody } from './termForm.js';
import { neighbourGapsFor, suggestedDates, teachingBounds } from './termRules.js';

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

test('teaching follows the season; the term wraps it; deadlines match the backend rules', () => {
  assert.deepEqual(validateTerm({ ...valid, termStart: '2027-08-30' }), {}); // term may start before September
  assert.match(validateTerm({ ...valid, teachingStart: '2027-10-02' }).teachingStart, /Winter 2027\/2028 teaching must start in September 2027/);
  assert.match(validateTerm({ ...valid, teachingEnd: '2028-02-02' }).teachingEnd, /teaching must end in January 2028/);
  assert.match(validateTerm({ ...valid, season: 'spring' }).teachingStart, /must start in February 2028/);
  assert.match(validateTerm({ ...valid, termStart: '2027-08-20' }).termStart, /at most 4 weeks before teaching/);
  assert.match(validateTerm({ ...valid, termEnd: '2028-02-10' }).termEnd, /at most 4 weeks after teaching/);
  assert.match(validateTerm({ ...valid, swapDeadline: '2027-10-15T23:59' }).swapDeadline, /first 2 weeks of teaching/);
  assert.match(validateTerm({ ...valid, advisingDeadline: '2027-09-10T23:59' }).advisingDeadline, /\(the term start\)/);
  assert.match(validateTerm({ ...valid, installmentDueDate: '2028-02-01' }).installmentLabel, /Name the installment/);
});

test('the screenshot term is refused', () => {
  const errors = validateTerm({
    ...valid, academicYear: '2027/2028', season: 'spring', termStart: '2026-10-15', termEnd: '2026-10-23',
    teachingStart: '2026-10-16', teachingEnd: '2026-10-16', advisingDeadline: '2026-10-09T22:20', swapDeadline: '2026-10-22T22:20',
  });
  assert.ok(errors.teachingStart && errors.teachingEnd && errors.advisingDeadline);
});

test('editing sends only the changed fields', () => {
  const initial = { ...valid };
  assert.deepEqual(toTermBody(initial, initial), {});
  const body = toTermBody({ ...initial, swapDeadline: '2027-09-29T12:00' }, initial);
  assert.deepEqual(Object.keys(body), ['swapDeadline']);
  assert.equal(body.swapDeadline, new Date('2027-09-29T12:00').toISOString());
});

test('creating sends every field, days as YYYY-MM-DD', () => {
  const body = toTermBody(valid);
  assert.equal(body.termStart, '2027-09-18');
  assert.equal(body.academicYear, '2027/2028');
  assert.equal(body.installment, undefined);
});

test('suggested calendars are valid, and leave the gaps between each other', () => {
  const winter = { ...valid, season: 'winter', ...suggestedDates('2027/2028', 'winter') };
  const spring = { ...valid, season: 'spring', ...suggestedDates('2027/2028', 'spring') };
  const summer = { ...valid, season: 'summer', ...suggestedDates('2027/2028', 'summer') };
  const nextWinter = { ...valid, academicYear: '2028/2029', season: 'winter', ...suggestedDates('2028/2029', 'winter') };
  [winter, spring, summer, nextWinter].forEach((t) => assert.deepEqual(validateTerm(t), {}, t.season));
  const asTerm = (t, id, name) => ({ _id: id, name, season: t.season, termStart: t.termStart, termEnd: t.termEnd });
  const all = [asTerm(winter, 'w', 'Winter'), asTerm(spring, 's', 'Spring'), asTerm(summer, 'u', 'Summer'), asTerm(nextWinter, 'n', 'Next winter')];
  assert.deepEqual(neighbourGapsFor(spring, all, 's'), []);
  assert.deepEqual(neighbourGapsFor(summer, all, 'u'), []);
});

test('the form checks the gaps to the neighbouring terms', () => {
  const terms = [
    { _id: 'w', name: 'Winter 2027/2028', season: 'winter', termStart: '2027-09-18', termEnd: '2028-01-30' },
    { _id: 'u', name: 'Summer 2028/2029', season: 'summer', termStart: '2029-07-01', termEnd: '2029-08-15' },
  ];
  const spring = { academicYear: '2027/2028', season: 'spring', termStart: '2028-02-03', termEnd: '2028-06-25' };
  assert.match(neighbourGapsFor(spring, terms)[0].message, /must start on or after 6 Feb 2028 \(1 week later\)/);
  assert.deepEqual(neighbourGapsFor({ ...spring, termStart: '2028-02-06' }, terms), []);
});

test('teaching date pickers follow the season; a Summer end is fixed', () => {
  assert.deepEqual(teachingBounds('2027/2028', 'winter').start, { min: '2027-09-01', max: '2027-09-30' });
  assert.deepEqual(teachingBounds('2027/2028', 'summer', '2028-07-10').end, { min: '2028-08-07', max: '2028-08-07' });
});
