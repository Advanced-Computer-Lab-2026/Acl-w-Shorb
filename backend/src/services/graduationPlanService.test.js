// Req 103 — graduation-plan validation. Pure functions only: no database needed.
// Run from backend/:  node --test src/services/graduationPlanService.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../constants/index.js';
import { nextTerms, standardLimit, validatePlan, loadContext } from './graduationPlanService.js';
import { AcademicTerm, Course, CourseAttempt, ExtraHoursRequest, MandatoryCourseRemovalRequest, Setting } from '../models/index.js';

const policy = {
  bands: [
    { fromSemester: 3, toSemester: 4, hours: 34 },
    { fromSemester: 5, toSemester: 6, hours: 30 },
    { fromSemester: 7, toSemester: 7, hours: 28 },
    { fromSemester: 8, toSemester: 99, hours: 24 },
  ],
  probationPercent: 25,
  maxTotal: 34,
};
const W = E.SEASONS.WINTER;
const SP = E.SEASONS.SPRING;
const SU = E.SEASONS.SUMMER;
const course = (id, code, hours, seasons, prerequisites = []) => ({
  id, code, creditHours: hours, offeringSeasons: seasons, prerequisites,
});
const student = { currentSemester: 5, academicStanding: E.ACADEMIC_STANDING.GOOD };
const allowedTerms = nextTerms({ academicYear: '2026/2027', season: W }, 6);

// Semester 5 now: spring 2027 = sem 6 (30h), summer 2027 = sem 6, winter 2027/28 = sem 7 (28h), spring 2028 = sem 8 (24h).
const remaining = () => new Map([
  course('a', 'CSEN 701', 6, [W, SP]),
  course('b', 'CSEN 702', 6, [SP], ['a']),
  course('c', 'DMET 701', 6, [W]),
].map((c) => [c.id, c]));

const run = (terms, extra = {}) => validatePlan({
  student, terms, remaining: remaining(), doneIds: new Set(), allowedTerms, policy, ...extra,
});
const codes = (r) => r.issues.map((i) => i.code);
const term = (academicYear, season, courseIds, more = {}) => ({ academicYear, season, courseIds, ...more });

test('103: a separately approved request supports planning before payment without activating courses', async (t) => {
  const query = (value) => ({ select() { return this; }, populate() { return this; }, lean: async () => value });
  t.mock.method(CourseAttempt, 'find', () => query([]));
  t.mock.method(MandatoryCourseRemovalRequest, 'distinct', async () => []);
  t.mock.method(Course, 'find', () => query([]));
  t.mock.method(AcademicTerm, 'findOne', () => query({ academicYear: '2026/2027', season: W }));
  t.mock.method(Setting, 'findOne', () => query(null));
  t.mock.method(ExtraHoursRequest, 'find', (filter) => {
    const request = { decision: { status: 'approved' }, settlement: { status: 'awaiting_payment_choice' },
      term: { academicYear: '2026/2027', season: SP }, requestedHours: 3 };
    const statusFilter = filter['settlement.status'];
    const matches = filter['decision.status'] === request.decision.status
      && (!statusFilter?.$in || statusFilter.$in.includes(request.settlement.status))
      && (!statusFilter?.$nin || !statusFilter.$nin.includes(request.settlement.status));
    return query(matches ? [request] : []);
  });
  const ctx = await loadContext({ ...student, _id: 'student', major: 'CS' });
  const result = validatePlan({ student, remaining: new Map([['x', course('x', 'CSEN 501', 33, [SP])]]),
    terms: [term('2026/2027', SP, ['x'])], doneIds: new Set(), allowedTerms: ctx.allowedTerms, policy: ctx.policy });
  assert.deepEqual(result.issues, []);
  assert.equal(result.terms[0].creditHourLimit, 33);
});

test('108: unattended courses count as remaining failed courses, like failed ones (exit exam)', async (t) => {
  const query = (value) => ({ select() { return this; }, populate() { return this; }, lean: async () => value });
  const a = (course, result) => ({ course, result });
  t.mock.method(CourseAttempt, 'find', () => query([
    a('f1', 'failed'), a('u1', 'unattended'), a('ok', 'unattended'), a('ok', 'passed'),
  ]));
  t.mock.method(Course, 'find', (filter) => query(filter?._id
    ? filter._id.$in.map((id) => ({ _id: id, code: id.toUpperCase(), name: id, creditHours: 4 }))
    : []));
  t.mock.method(AcademicTerm, 'findOne', () => query({ academicYear: '2026/2027', season: W }));
  t.mock.method(Setting, 'findOne', () => query(null));
  t.mock.method(ExtraHoursRequest, 'find', () => query([]));
  const ctx = await loadContext({ ...student, _id: 'student', major: 'CS' });
  // Two remaining failed courses (one failed, one unattended): an exit exam needs exactly one.
  assert.deepEqual([...ctx.failedIds].sort(), ['f1', 'u1']);
  assert.equal(ctx.remaining.get('u1').isFailed, true);
});

test('103: terms follow winter -> spring -> summer -> next winter', () => {
  assert.equal(nextTerms({ academicYear: '2026/2027', season: W }).length, 3);
  assert.deepEqual(allowedTerms.slice(0, 4).map((t) => `${t.academicYear} ${t.season}`),
    ['2026/2027 spring', '2026/2027 summer', '2027/2028 winter', '2027/2028 spring']);
  assert.deepEqual(nextTerms({ academicYear: '2026/2027', season: SU }, 1), [{ academicYear: '2027/2028', season: W }]);
});

test('103: probation reduces the allowance, rounded up; semesters without a band use the maximum', () => {
  assert.equal(standardLimit(5, E.ACADEMIC_STANDING.GOOD, policy), 30);
  assert.equal(standardLimit(7, E.ACADEMIC_STANDING.PROBATION, policy), 21); // 28 * 0.75
  assert.equal(standardLimit(5, E.ACADEMIC_STANDING.PROBATION, policy), 23); // 22.5 -> 23
  assert.equal(standardLimit(2, E.ACADEMIC_STANDING.GOOD, policy), 34);
});

test('103: a complete valid plan has no issues and gets each term\'s limit', () => {
  const r = run([
    term('2027/2028', SP, ['b']), // given out of order on purpose
    term('2026/2027', SP, ['a']),
    term('2027/2028', W, ['c']),
  ]);
  assert.deepEqual(r.issues, []);
  assert.deepEqual(r.terms.map((t) => [t.season, t.creditHourLimit]), [[SP, 30], [W, 28], [SP, 24]]);
});

test('103: skipped terms still advance the semester (so later limits are right)', () => {
  const big = new Map([course('x', 'CSEN 801', 26, [SP])].map((c) => [c.id, c]));
  // Spring 2027/28 is semester 8 (24h) even though the terms before it are empty.
  const r = validatePlan({
    student, terms: [term('2027/2028', SP, ['x'])], remaining: big, doneIds: new Set(), allowedTerms, policy,
  });
  assert.deepEqual(r.issues.map((i) => [i.code, i.limit]), [['credit_limit', 24]]);
});

test('103: every remaining course must be assigned', () => {
  const r = run([term('2026/2027', SP, ['a'])]);
  assert.deepEqual(r.issues.filter((i) => i.code === 'unassigned').map((i) => i.course).sort(), ['CSEN 702', 'DMET 701']);
});

test('103: a course must be offered in the term\'s season', () => {
  const r = run([term('2026/2027', SP, ['a', 'c']), term('2027/2028', SP, ['b'])]);
  assert.deepEqual(r.issues.map((i) => [i.code, i.course]), [['season_not_offered', 'DMET 701']]);
});

test('103: a prerequisite must be done or planned in a strictly earlier term', () => {
  const same = run([term('2026/2027', SP, ['a', 'b']), term('2027/2028', W, ['c'])]);
  assert.ok(codes(same).includes('prerequisite_order'));

  const before = run([term('2027/2028', SP, ['a']), term('2027/2028', W, ['c']), term('2026/2027', SP, ['b'])]);
  assert.ok(codes(before).includes('prerequisite_order'), 'prerequisite planned later');

  const done = validatePlan({
    student,
    terms: [term('2026/2027', SP, ['b'])],
    remaining: new Map([['b', remaining().get('b')]]),
    doneIds: new Set(['a']),
    allowedTerms,
    policy,
  });
  assert.deepEqual(done.issues, [], 'prerequisite already passed / in progress');
});

test('103: a term cannot exceed its limit; a higher approved limit is capped at the maximum', () => {
  const big = new Map([course('x', 'CSEN 801', 28, [SP]), course('y', 'CSEN 802', 6, [SP]), course('z', 'CSEN 803', 2, [SP])]
    .map((c) => [c.id, c]));
  const base = { student, remaining: big, doneIds: new Set(), allowedTerms, policy };

  const over = validatePlan({ ...base, terms: [term('2026/2027', SP, ['x', 'y', 'z'])] }); // 36 > 30
  assert.deepEqual(over.issues.map((i) => [i.code, i.hours, i.limit]), [['credit_limit', 36, 30]]);

  const approvedPolicy = { ...policy, approvedHoursByTerm: { '2026/2027|spring': 4 } };
  const eligible = { ...student, graduatingWithinOneYear: true };
  const unapproved = validatePlan({ ...base, terms: [term('2026/2027', SP, ['x', 'y'], { creditHourLimit: 34 })] });
  assert.ok(codes(unapproved).includes('credit_limit'), 'an Advisor cannot grant their own increase');
  const approved = validatePlan({ ...base, student: eligible, policy: approvedPolicy, terms: [term('2026/2027', SP, ['x', 'y'], { creditHourLimit: 34 })] });
  assert.deepEqual(approved.issues.filter((i) => i.code === 'credit_limit'), [], '34 <= approved 34');
  assert.equal(approved.terms[0].creditHourLimit, 34);

  const capped = validatePlan({ ...base, student: eligible, policy: approvedPolicy, terms: [term('2026/2027', SP, ['x', 'y', 'z'], { creditHourLimit: 40 })] });
  assert.deepEqual(capped.issues.filter((i) => i.code === 'credit_limit').map((i) => i.limit), [34], 'capped at max total');
});

test('103: extra-hour approvals cannot bypass probation or the non-graduating three-hour cap', () => {
  const big = new Map([course('x', 'CSEN 801', 34, [SP])].map((c) => [c.id, c]));
  const approvedPolicy = { ...policy, approvedHoursByTerm: { '2026/2027|spring': 20 } };
  const check = (who) => validatePlan({ student: who, remaining: big, doneIds: new Set(), allowedTerms, policy: approvedPolicy,
    terms: [term('2026/2027', SP, ['x'], { creditHourLimit: 34 })] });
  assert.equal(check(student).terms[0].creditHourLimit, 33);
  assert.equal(check({ ...student, academicStanding: E.ACADEMIC_STANDING.PROBATION }).terms[0].creditHourLimit, 23);
});

test('103: an approved exit exam replaces its failed course, which cannot also be assigned', () => {
  const r = run([term('2026/2027', SP, ['a']), term('2027/2028', SP, ['b'])], { exitCourseId: 'c' });
  assert.deepEqual(r.issues, []);

  const both = run([term('2026/2027', SP, ['a']), term('2027/2028', W, ['c']), term('2027/2028', SP, ['b'])], { exitCourseId: 'c' });
  assert.deepEqual(codes(both), ['exit_exam_conflict']);
});

test('103: unknown terms, repeated terms, repeated or foreign courses are reported', () => {
  const r = run([
    term('2030/2031', W, ['a']),
    term('2026/2027', SP, ['a', 'a', 'zzz']),
    term('2026/2027', SP, ['b']),
    term('2027/2028', W, ['c']),
  ]);
  const found = codes(r);
  for (const code of ['invalid_term', 'duplicate_term', 'duplicate_course', 'not_remaining']) {
    assert.ok(found.includes(code), `${code} expected, got ${found.join(', ')}`);
  }
});
