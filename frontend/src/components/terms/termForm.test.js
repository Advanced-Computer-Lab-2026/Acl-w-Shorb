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
  advisingDeadline: '2027-10-20T23:59',
  swapDeadline: '2027-10-15T23:59',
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

test('date order matches the backend rules', () => {
  assert.match(validateTerm({ ...valid, termEnd: '2027-09-01' }).termEnd, /after term start/);
  assert.match(validateTerm({ ...valid, teachingStart: '2027-09-01' }).teachingStart, /within the term/);
  assert.match(validateTerm({ ...valid, advisingDeadline: '2028-02-20T23:59' }).advisingDeadline, /on or before the term end/);
  // A deadline before the term starts is fine: advising and swaps happen ahead of teaching.
  assert.equal(validateTerm({ ...valid, swapDeadline: '2027-09-01T10:00' }).swapDeadline, undefined);
});

test('editing sends only the changed fields', () => {
  const term = { ...valid };
  const initial = { ...term };
  assert.deepEqual(toTermBody(initial, initial), {});
  const body = toTermBody({ ...initial, swapDeadline: '2027-10-16T12:00' }, initial);
  assert.deepEqual(Object.keys(body), ['swapDeadline']);
  assert.equal(body.swapDeadline, new Date('2027-10-16T12:00').toISOString());
  assert.deepEqual(toTermBody({ ...initial, isCurrent: true }, initial), { isCurrent: true });
});

test('creating sends every field, days as YYYY-MM-DD', () => {
  const body = toTermBody(valid);
  assert.equal(body.termStart, '2027-09-18');
  assert.equal(body.academicYear, '2027/2028');
  assert.equal(body.installment, undefined);
});
