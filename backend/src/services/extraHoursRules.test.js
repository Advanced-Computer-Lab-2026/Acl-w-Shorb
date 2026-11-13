import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS } from '../models/Setting.js';
import { quoteExtraHours, assertEligible } from './extraHoursRules.js';
import { extraHoursFilters } from './extraHoursQueryService.js';

const policy = Object.fromEntries(DEFAULT_SETTINGS.map((s) => [s.key, s.value]));
const course = (id, hours) => ({ _id: id, code: `CSEN ${id}`, name: 'Course', creditHours: hours, prerequisites: [] });
const quote = (overrides = {}) => quoteExtraHours({ policy,
  student: { currentSemester: 5, academicStanding: 'good', graduatingWithinOneYear: false },
  schedule: { items: [{ course: 'base', creditHours: 30, state: 'active' }] },
  courses: [course('501', 3)], ...overrides,
});
test('Req 83: prices are itemized from academic attempts and university rates', () => {
  const result = quote({ courses: [course('501', 1), course('502', 2)], attempts: [{ course: '501', result: 'failed' }] });
  assert.equal(result.requestedHours, 3);
  assert.equal(result.totalCost, 2600);
  assert.deepEqual(result.courses.map((c) => [c.isRepeated, c.pricePerHour, c.subtotal]), [[true, 1000, 1000], [false, 800, 1600]]);
  assert.equal(result.eligibility.resultingTotalHours, 33);
  assertEligible(result);
});
test('Req 83: probation is blocked and non-graduating students have a strict plus-three limit', () => {
  assert.throws(() => assertEligible(quote({ student: { currentSemester: 5, academicStanding: 'probation' } })), /Probation/);
  assertEligible(quote());
  assert.throws(() => assertEligible(quote({ courses: [course('501', 4)] })), /three hours/);
});
test('Req 83: graduating students can reach 34 hours but cannot exceed it', () => {
  const student = { currentSemester: 5, academicStanding: 'good', graduatingWithinOneYear: true };
  assertEligible(quote({ student, courses: [course('501', 4)] }));
  assert.throws(() => assertEligible(quote({ student, courses: [course('501', 5)] })), /34/);
});
test('requests reserve their hours across pending approvals and unsettled approved requests', () => {
  const reservations = [{ courses: [{ course: 'reserved', creditHours: 2 }] }];
  assertEligible(quote({ reservations, courses: [course('501', 1)] }));
  assert.throws(() => assertEligible(quote({ reservations, courses: [course('501', 2)] })), /three hours/);
  assert.throws(() => quote({ reservations, courses: [course('reserved', 1)] }), /another active request/);
  const active = { items: [{ course: 'reserved', creditHours: 32, state: 'active' }] };
  assert.equal(quote({ schedule: active, reservations, courses: [course('501', 1)] }).eligibility.resultingTotalHours, 33);
});
test('ordinary allowance, missing policy, duplicate, passed, scheduled and prerequisite-invalid courses are rejected', () => {
  assert.throws(() => assertEligible(quote({ schedule: { items: [] } })), /must exceed/);
  assert.throws(() => quote({ student: { currentSemester: 1 } }), /No standard allowance/);
  assert.throws(() => quote({ courses: [course('501', 1), course('501', 1)] }), /distinct/);
  assert.throws(() => quote({ courses: [course('base', 1)] }), /already scheduled/);
  assert.throws(() => quote({ attempts: [{ course: '501', result: 'passed' }] }), /already been passed/);
  assert.throws(() => quote({ courses: [{ ...course('501', 1), prerequisites: ['pre'] }] }), /unmet prerequisites/);
  assertEligible(quote({ courses: [{ ...course('501', 3), prerequisites: ['pre'] }], attempts: [{ course: 'pre', result: 'passed' }] }));
});
test('Req 85/86: filters combine, search is literal, and role scopes cannot be widened', () => {
  const coordinator = { role: 'coordinator' };
  const advisorId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
  const { filter } = extraHoursFilters({ search: '64-12(', advisor: advisorId, decision: 'approved', settlementOption: 'pay_now', settlementStatus: 'failed' }, coordinator);
  assert.equal(filter['studentSnapshot.studentId'].$regex, '64-12\\(');
  assert.equal(filter['requestedBy.user'], advisorId);
  assert.equal(filter['decision.status'], 'approved');
  assert.equal(filter['settlement.option'], 'pay_now');
  assert.equal(filter['settlement.status'], 'failed');
  for (const query of [{ decision: 'bad' }, { page: '0' }, { advisor: 'bad' }, { settlementStatus: 'bad' }]) assert.throws(() => extraHoursFilters(query, coordinator));
  const advisor = { role: 'advisor', _id: advisorId, advising: { isMember: true } };
  assert.throws(() => extraHoursFilters({ advisor: 'bbbbbbbbbbbbbbbbbbbbbbbb' }, advisor), /own requests/);
  assert.throws(() => extraHoursFilters({ student: 'bbbbbbbbbbbbbbbbbbbbbbbb' }, { role: 'student', studentType: 'advising', _id: advisorId }), /own requests/);
  assert.throws(() => extraHoursFilters({}, { role: 'student', studentType: 'normal' }), /available/);
});
