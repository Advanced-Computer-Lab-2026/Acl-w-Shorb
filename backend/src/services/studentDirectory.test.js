// Run from backend/: node --test src/services/studentDirectory.test.js   (no database needed)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildStudentFilter, escapeRegex } from './studentDirectory.js';

const advisor = { role: 'advisor' };
const coordinator = { role: 'coordinator' };
const ADVISOR_ID = '6ac91b0eaeb299a5a28c0226';

test('advisors only ever see advising students; coordinators can choose the type', () => {
  assert.equal(buildStudentFilter({}, advisor).studentType, 'advising');
  assert.equal(buildStudentFilter({ studentType: 'normal' }, advisor).studentType, 'advising');
  assert.equal(buildStudentFilter({ studentType: 'normal' }, coordinator).studentType, 'normal');
  assert.equal(buildStudentFilter({}, coordinator).studentType, undefined);
});

test('search is literal (a "(" no longer crashes the regex) and covers ID, name and email', () => {
  assert.equal(escapeRegex('a(b'), 'a\\(b');
  const filter = buildStudentFilter({ search: ' 58-12( ' }, advisor);
  assert.deepEqual(filter.$or.map((c) => Object.keys(c)[0]), ['studentId', 'fullName', 'email']);
  assert.doesNotThrow(() => new RegExp(filter.$or[0].studentId.$regex));
});

test('advisor filter: an advisor id, or unassigned', () => {
  assert.equal(buildStudentFilter({ advisor: ADVISOR_ID }, advisor).assignedAdvisor, ADVISOR_ID);
  assert.equal(buildStudentFilter({ advisor: 'unassigned' }, advisor).assignedAdvisor, null);
  assert.throws(() => buildStudentFilter({ advisor: 'Dr.' }, advisor), /advisor id or "unassigned"/);
});

test('Req 52 filters combine: major, advising reason, status and pending request', () => {
  const filter = buildStudentFilter({
    major: 'CS', advisingReason: 'probation', status: 'change_request_pending', pendingRequestType: 'slot_change', blockingStep: 'slot_change_decision',
  }, advisor);
  assert.equal(filter.major, 'CS');
  assert.equal(filter.advisingReasons, 'probation');
  assert.equal(filter['workflow.status'], 'change_request_pending');
  assert.equal(filter['workflow.pendingRequestTypes'], 'slot_change');
  assert.equal(filter['workflow.blockingStep'], 'slot_change_decision');
});

test('values that can never match are a clear 400, not an empty list or a crash', () => {
  assert.throws(() => buildStudentFilter({ semester: 'abc' }, coordinator), /Semester must be a whole number/);
  assert.throws(() => buildStudentFilter({ major: 'XX' }, coordinator), /Major must be one of/);
  assert.throws(() => buildStudentFilter({ advisingReason: 'lazy' }, advisor), /Advising reason must be one of/);
  assert.equal(buildStudentFilter({ semester: '5' }, coordinator).currentSemester, 5);
});
