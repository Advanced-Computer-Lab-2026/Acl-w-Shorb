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

test('Req 51: a name typed with extra spaces still matches, and stays a literal search', () => {
  const { $regex } = buildStudentFilter({ search: '  Ahmed   Khaled ' }, advisor).$or[1].fullName;
  const regex = new RegExp($regex, 'i');
  assert.ok(regex.test('Ahmed Khaled'));
  assert.ok(regex.test('ahmed  khaled'));
  assert.ok(!regex.test('AhmedKhaled'));
  assert.ok(new RegExp(buildStudentFilter({ search: '64-12345' }, advisor).$or[0].studentId.$regex).test('64-12345'));
  assert.ok(!new RegExp(buildStudentFilter({ search: 'a.b' }, advisor).$or[1].fullName.$regex).test('axb'));
});

test('Req 50, 52: "Not Started" also finds advising students with no workflow yet (shown as Not Started)', () => {
  const filter = buildStudentFilter({ status: 'not_started', blockingStep: 'advisor_build_draft', search: 'x' }, advisor);
  assert.equal(filter['workflow.status'], undefined);
  assert.deepEqual(filter.$and, [
    { $or: [{ 'workflow.status': 'not_started' }, { studentType: 'advising', 'workflow.status': null }] },
    { $or: [{ 'workflow.blockingStep': 'advisor_build_draft' }, { studentType: 'advising', 'workflow.status': null }] },
  ]);
  assert.ok(filter.$or, 'the search $or is kept alongside the status $and');
  assert.equal(buildStudentFilter({ status: 'draft' }, advisor).$and, undefined);
});

test('Req 52: filters are cleared by leaving them empty, and unknown values are rejected', () => {
  assert.deepEqual(buildStudentFilter({ advisor: '', major: '', status: '', search: '   ' }, advisor), { studentType: 'advising' });
  assert.throws(() => buildStudentFilter({ status: 'finished' }, advisor), /Workflow status must be one of/);
  assert.throws(() => buildStudentFilter({ pendingRequestType: 'refund' }, advisor), /Pending request type must be one of/);
  assert.throws(() => buildStudentFilter({ advisor: ['a', 'b'] }, advisor), /advisor id or "unassigned"/);
});
