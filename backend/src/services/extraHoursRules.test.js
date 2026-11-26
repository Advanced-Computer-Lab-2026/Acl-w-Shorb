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

test('advisor search matches student name or ID within the advisor’s requests', () => {
  const advisor = { role: 'advisor', _id: 'aaaaaaaaaaaaaaaaaaaaaaaa', advising: { isMember: true } };
  const { filter } = extraHoursFilters({ search: '  Ali.  ', decision: 'pending' }, advisor);
  const match = { $regex: 'Ali\\.', $options: 'i' };
  assert.deepEqual(filter, {
    'requestedBy.user': advisor._id,
    'decision.status': 'pending',
    $or: [{ 'studentSnapshot.studentId': match }, { 'studentSnapshot.fullName': match }],
  });
});

/* Req 60 + 83 (TA, 2026-11-20): in the bachelor semester the 34-hour and +3 limits do not apply. */
const project = { course: 'proj', creditHours: 30, state: 'active', source: 'bachelor_project' };
const core = (id, hours = 4) => ({ ...course(id, hours), courseType: 'core', discipline: 'cs' });
const huma = (id, hours = 2) => ({ ...course(id, hours), courseType: 'huma', discipline: 'german' });
const bachelorQuote = (overrides = {}) => quote({
  student: { currentSemester: 8, academicStanding: 'good', graduatingWithinOneYear: false },
  schedule: { items: [{ ...project, creditHours: 24 }] }, ...overrides,
});

test('Req 60 + 83: with the bachelor project two core + two humanities are allowed above 34 and the +3 limit', () => {
  const result = bachelorQuote({ courses: [core('701', 6), core('702', 6), huma('H1'), huma('H2')] });
  assert.equal(result.eligibility.resultingTotalHours, 40, '24 (project) + 16: over 34 and over 24 + 3');
  assert.equal(result.eligibility.bachelorSemester, true);
  assert.equal(result.eligibility.maxTotalHours, null);
  assert.deepEqual(result.eligibility.checks.map((c) => c.rule), ['probation_blocked', 'extra_hours_required', 'bachelor_companions']);
  assert.ok(result.courses.every((c) => c.isBachelorCompanion));
  assertEligible(result);
});

test('Req 60 + 83: the bachelor companion limit replaces the caps, counting the schedule and other requests', () => {
  assert.throws(() => assertEligible(bachelorQuote({ courses: [core('701'), core('702'), core('703')] })), /At most 2 core/);
  assert.throws(() => assertEligible(bachelorQuote({ courses: [huma('H1'), huma('H2'), huma('H3')] })), /At most 2 humanities/);
  // One core course already in the schedule (covered) and one in another active request: one more core is the last.
  const schedule = { items: [{ ...project, creditHours: 24 }, { course: '701', creditHours: 4, state: 'active', source: 'extra_hours' }] };
  const reservations = [{ courses: [{ course: '702', creditHours: 4 }] }];
  const companionCourses = [core('701'), core('702')];
  assert.throws(() => assertEligible(bachelorQuote({ schedule, reservations, companionCourses, courses: [core('703')] })), /At most 2 core/);
  assertEligible(bachelorQuote({ schedule, reservations, companionCourses, courses: [huma('H1')] }));
  // Limits come from the settings.
  const strict = { ...policy, 'bachelor.maxCompanionCore': 1 };
  assert.throws(() => assertEligible(bachelorQuote({ policy: strict, courses: [core('701'), core('702')] })), /At most 1 core/);
  // Probation still blocks extra hours.
  assert.throws(() => assertEligible(bachelorQuote({ student: { currentSemester: 8, academicStanding: 'probation' } })), /Probation/);
});

test('Req 60 + 83: a course already in the draft with the project can be requested once, and is counted once', () => {
  const mandatory = { course: '601', creditHours: 6, state: 'active', source: 'mandatory', isMandatory: true };
  const schedule = { items: [{ ...project, creditHours: 24 }, mandatory] };
  const failedCourse = { ...core('601', 6), prerequisites: ['missing'] }; // prerequisites are not re-checked for it
  const attempts = [{ course: '601', result: 'failed' }];
  const result = bachelorQuote({ schedule, attempts, companionCourses: [core('601', 6)], courses: [failedCourse] });
  assert.equal(result.eligibility.resultingTotalHours, 30, 'the in-draft hours are not added twice');
  assert.deepEqual(result.courses.map((c) => [c.isRepeated, c.pricePerHour, c.subtotal]), [[true, 1000, 6000]]);
  assert.equal('inSchedule' in result.courses[0], false, 'internal flag is not stored');
  assertEligible(result);
  // Once another active request covers it, it cannot be requested again.
  assert.throws(() => bachelorQuote({ schedule, attempts, reservations: [{ courses: [{ course: '601', creditHours: 6 }] }], courses: [failedCourse] }), /already scheduled/);
  // Without the project, a scheduled course is never requestable.
  assert.throws(() => quote({ schedule: { items: [mandatory] }, courses: [core('601', 6)] }), /already scheduled/);
  // Items added by extra hours are already covered.
  assert.throws(() => bachelorQuote({ schedule: { items: [{ ...project, creditHours: 24 }, { ...mandatory, source: 'extra_hours' }] }, courses: [core('601', 6)] }), /already scheduled/);
});
