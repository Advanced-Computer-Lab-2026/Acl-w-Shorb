// Run from backend/: node --test src/services/advisingRules.test.js   (no database needed)
// Pure rules behind Reqs 59, 60, 63, 64.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../constants/index.js';
import { DEFAULT_SETTINGS } from '../models/Setting.js';
import {
  bachelorCompanionProblems, bachelorEligibility, creditAllowance, creditSummary, deriveAdvisingReasons,
  eligibleAdditionProblems, isHumanities, isOnProbation, mandatoryAdditionProblems, mandatoryCandidates,
  removalReasonProblems, unselectedMandatory,
} from './advisingRules.js';

const setting = (key) => DEFAULT_SETTINGS.find((s) => s.key === key).value;
const policy = { bands: setting('creditHours.standardAllowance'), reductionPercent: setting('creditHours.probationReductionPercent') };

let seq = 0;
const attempt = (course, result, over = {}) => ({
  course,
  courseCode: over.code || course.toUpperCase(),
  courseName: `Course ${course}`,
  creditHours: over.creditHours ?? 4,
  academicYear: over.academicYear || '2025/2026',
  season: over.season || 'winter',
  attemptType: over.attemptType || E.ATTEMPT_TYPES.REGULAR,
  semesterNumber: over.semester,
  result,
  createdAt: new Date(2026, 0, 1, 0, 0, (seq += 1)),
});

/* ---------------- Req 59: allowance ---------------- */
test('R59 standard allowance per semester band (34 / 30 / 28 / 24)', () => {
  const expected = { 3: 34, 4: 34, 5: 30, 6: 30, 7: 28, 8: 24, 9: 24, 12: 24 };
  Object.entries(expected).forEach(([semester, hours]) => {
    const a = creditAllowance({ currentSemester: Number(semester), isProbation: false }, policy);
    assert.equal(a.allowance, hours, `semester ${semester}`);
    assert.equal(a.defined, true);
  });
});

test('R59 probation: 25% fewer hours, decimals rounded UP', () => {
  const cases = { 3: 26, 5: 23, 7: 21, 8: 18 }; // 25.5 -> 26, 22.5 -> 23, 21, 18
  Object.entries(cases).forEach(([semester, hours]) => {
    const a = creditAllowance({ currentSemester: Number(semester), isProbation: true }, policy);
    assert.equal(a.allowance, hours, `semester ${semester}`);
    assert.equal(a.standardHours > a.allowance, true);
  });
});

test('R59 semesters 1-2 have no defined allowance (not in the sheet) and say so', () => {
  const a = creditAllowance({ currentSemester: 1, isProbation: false }, policy);
  assert.equal(a.defined, false);
  assert.equal(a.allowance, null);
  assert.match(a.message, /semester 1/);
});

test('R59 probation is GPA >= 3.70 (GUC scale), boundary included', () => {
  assert.equal(isOnProbation({ gpa: 3.7 }, 3.7), true);
  assert.equal(isOnProbation({ gpa: 3.69 }, 3.7), false);
  assert.equal(isOnProbation({ gpa: 4.5, academicStanding: 'good' }, 3.7), true, 'GPA wins over a stale standing');
  assert.equal(isOnProbation({ academicStanding: 'probation' }, 3.7), true, 'standing used only without a GPA');
});

/* ---------------- Req 59: reasons ---------------- */
test('R59 advising reasons: probation is calculated, never kept from a stale record', () => {
  const reasons = deriveAdvisingReasons({ gpa: 2.0, advisingReasons: ['probation', 'transfer'] }, [], { isProbation: false });
  assert.deepEqual(reasons.map((r) => r.code), ['transfer']);
  assert.equal(reasons[0].source, 'recorded');
});

test('R59 advising reasons are derived from the record', () => {
  const attempts = [
    attempt('a', 'failed', { season: 'spring' }), attempt('b', 'failed', { season: 'spring' }),
    attempt('c', 'failed', { season: 'spring' }), attempt('d', 'unattended', { season: 'spring' }),
  ];
  const reasons = deriveAdvisingReasons(
    { gpa: 4.0, major: 'UNDECLARED', transfer: { fromUniversity: 'Cairo University' } }, attempts, { isProbation: true },
  );
  assert.deepEqual(reasons.map((r) => r.code), E.values(E.ADVISING_REASONS));
  assert.ok(reasons.every((r) => r.source === 'calculated' && r.label));
});

test('R59 "more than two failed": exactly two failed in the latest season is not enough; a makeup pass removes one', () => {
  const two = [attempt('a', 'failed'), attempt('b', 'failed'), attempt('c', 'passed')];
  assert.equal(deriveAdvisingReasons({}, two, {}).length, 0);
  const recovered = [
    attempt('a', 'failed'), attempt('b', 'failed'), attempt('c', 'failed'),
    attempt('c', 'passed', { attemptType: E.ATTEMPT_TYPES.FIRST_MAKEUP }),
  ];
  assert.equal(deriveAdvisingReasons({}, recovered, {}).length, 0);
});

/* ---------------- Req 61/63: mandatory ---------------- */
test('R61/R63 mandatory = latest concluded attempt failed/unattended, no later pass', () => {
  const attempts = [
    attempt('x', 'failed'),
    attempt('x', 'passed', { attemptType: E.ATTEMPT_TYPES.FIRST_MAKEUP }), // recovered
    attempt('y', 'failed'),
    attempt('y', 'failed', { attemptType: E.ATTEMPT_TYPES.FIRST_MAKEUP }), // still failed
    attempt('z', 'unattended'),
    attempt('w', 'passed'),
    attempt('v', 'failed', { academicYear: '2024/2025' }),
    attempt('v', 'passed', { academicYear: '2025/2026', season: 'summer' }), // passed later in summer
  ];
  const list = mandatoryCandidates(attempts);
  // No semester recorded and the same term: Z's regular-exam attempt is older than Y's first makeup.
  assert.deepEqual(list.map((c) => c.courseCode), ['Z', 'Y']);
  assert.equal(list[0].result, 'unattended');
  assert.equal(list[0].kind, E.ATTEMPT_RESULTS.UNATTENDED);
  assert.equal(list[1].kind, E.ATTEMPT_RESULTS.FAILED);
  assert.equal(list[1].latestAttempt.attemptType, E.ATTEMPT_TYPES.FIRST_MAKEUP);
  assert.deepEqual(list.map((c) => c.priority), [1, 2]);
});

test('R61/R63 mandatory order: by the semester of the first attempt (lowest first), failed and unattended mixed', () => {
  const attempts = [
    attempt('f6', 'failed', { semester: 6, academicYear: '2024/2025', season: 'spring' }),
    attempt('u4', 'unattended', { semester: 4, academicYear: '2025/2026', season: 'spring' }),
    attempt('f4', 'failed', { semester: 4, academicYear: '2023/2024', season: 'spring' }),
    // Retaken in a later semester: still a semester-2 course (the FIRST attempt decides).
    attempt('r2', 'failed', { semester: 2, academicYear: '2022/2023', season: 'spring' }),
    attempt('r2', 'unattended', { semester: 5, academicYear: '2024/2025', season: 'winter' }),
    attempt('u5', 'unattended', { semester: 5, academicYear: '2024/2025', season: 'winter' }),
    attempt('none', 'failed', { academicYear: '2020/2021' }), // no recorded semester: last
  ];
  const list = mandatoryCandidates(attempts);
  // Same semester 4: the older latest attempt (f4, 2023/2024) comes before u4 (2025/2026).
  assert.deepEqual(list.map((c) => c.courseId), ['r2', 'f4', 'u4', 'u5', 'f6', 'none']);
  assert.deepEqual(list.map((c) => c.semester), [2, 4, 4, 5, 6, null]);
  assert.deepEqual(list.map((c) => c.kind), ['unattended', 'failed', 'unattended', 'unattended', 'failed', 'failed']);
  assert.deepEqual(list.map((c) => c.priority), [1, 2, 3, 4, 5, 6]);
  // Req 63: the "add these first" list keeps the same order.
  const offered = new Set(list.map((c) => c.courseId));
  assert.deepEqual(unselectedMandatory(list, { items: [{ course: 'f4' }] }, offered).map((c) => c.courseId),
    ['r2', 'u4', 'u5', 'f6', 'none']);
});

test('R63 an in-progress repeat does not hide the mandatory course; an approved removal does', () => {
  const attempts = [attempt('m', 'failed', { academicYear: '2024/2025' }), attempt('m', 'in_progress')];
  assert.deepEqual(mandatoryCandidates(attempts).map((c) => c.courseId), ['m']);
  assert.deepEqual(mandatoryCandidates(attempts, ['m']), []);
});

test('R63 mandatory courses consume the allowance first', () => {
  const draft = { items: [
    { course: 'opt', courseCode: 'OPT 1', creditHours: 6, isMandatory: false },
    { course: 'rev', courseCode: 'REV 1', creditHours: 4, isMandatory: false, state: E.SCHEDULE_ITEM_STATES.REVOKED },
  ] };
  // 18 allowed: 6 optional + 8 mandatory fits.
  assert.deepEqual(mandatoryAdditionProblems(draft, [{ creditHours: 8 }], 18), []);
  // 6 + 14 = 20 > 18: optional courses must go first.
  assert.match(mandatoryAdditionProblems(draft, [{ creditHours: 14 }], 18)[0], /remove non-mandatory courses \(OPT 1\)/);
  // Mandatory alone over the allowance: ask for a removal / extra hours.
  assert.match(mandatoryAdditionProblems(draft, [{ creditHours: 20 }], 18)[0], /removal/);
  // Revoked items do not count.
  assert.equal(creditSummary(draft, 18).selectedHours, 6);
  assert.match(mandatoryAdditionProblems(draft, [{ creditHours: 2 }], null)[0], /No credit-hour allowance/);
});

test('R63 credit summary: allowed = allowance + approved extra, remaining = allowed - selected', () => {
  const draft = { credit: { approvedExtraHours: 3 }, items: [{ course: 'a', creditHours: 8, isMandatory: true }] };
  assert.deepEqual(creditSummary(draft, 21), {
    standardAllowance: 21, approvedExtraHours: 3, allowedHours: 24, selectedHours: 8, mandatoryHours: 8, remainingHours: 16,
    hasBachelorProject: false, extraHoursNeeded: 0, uncoveredHours: 0,
  });
  assert.equal(creditSummary(null, 21).selectedHours, 0);
});

test('R63 / R71 eligible additions fit within the allowance including approved extra hours', () => {
  const draft = { items: [{ course: 'mandatory', courseCode: 'M 1', creditHours: 24, isMandatory: true }] };
  const eligible = { code: 'OPT 1', creditHours: 4 };
  const blocked = eligibleAdditionProblems(draft, eligible, 24);
  assert.match(blocked[0], /28 of 24 allowed hours/);
  assert.match(blocked[0], /Request approved extra hours first/);
  assert.deepEqual(eligibleAdditionProblems(draft, eligible, 28), [], 'approved extra hours cover the addition');

  const probation = eligibleAdditionProblems(draft, eligible, 24, { canReceiveExtraHours: false });
  assert.match(probation[0], /probation students cannot receive extra hours/i);
  assert.doesNotMatch(probation[0], /Request approved extra hours/);
});

test('R63 only offered, not-yet-added mandatory courses block other courses', () => {
  const candidates = [{ courseId: 'a', courseCode: 'A' }, { courseId: 'b', courseCode: 'B' }, { courseId: 'c', courseCode: 'C' }];
  const draft = { items: [{ course: 'a' }] };
  assert.deepEqual(unselectedMandatory(candidates, draft, new Set(['a', 'b'])).map((c) => c.courseCode), ['B']);
});

/* ---------------- Req 59/60: bachelor ---------------- */
const course = (id, code, semester, over = {}) => ({
  _id: id, code, placements: [{ major: 'ALL', semester }], discipline: over.discipline || 'cs', courseType: over.courseType || 'core',
});
const curriculum = [
  course('c1', 'CSEN 102', 1), course('c2', 'MATH 103', 1), course('c3', 'CSEN 601', 6), course('c4', 'CSEN 602', 6),
  course('c7', 'CSEN 701', 7),
  course('e1', 'AS 102', 1, { discipline: 'english' }), course('e2', 'RPW 401', 3, { discipline: 'english' }),
];
const passAll = (ids) => ids.map((id) => attempt(id, 'passed'));

test('R59 bachelor eligible when semesters 1-6 and all English (incl. RPW) are passed; semester 7 ignored', () => {
  const r = bachelorEligibility({ student: { major: 'CS' }, attempts: passAll(['c1', 'c2', 'c3', 'c4', 'e1', 'e2']), curriculumCourses: curriculum });
  assert.equal(r.eligible, true);
  assert.deepEqual(r.reasons, []);
});

test('R59 bachelor: one or two failed semester 1-6 courses still eligible, three is not', () => {
  const base = passAll(['c1', 'e1', 'e2']);
  const two = [...base, attempt('c2', 'failed'), attempt('c3', 'unattended'), attempt('c4', 'passed')];
  assert.equal(bachelorEligibility({ student: { major: 'CS' }, attempts: two, curriculumCourses: curriculum }).eligible, true);
  const three = [...base, attempt('c2', 'failed'), attempt('c3', 'failed'), attempt('c4', 'failed')];
  const r = bachelorEligibility({ student: { major: 'CS' }, attempts: three, curriculumCourses: curriculum });
  assert.equal(r.eligible, false);
  assert.match(r.reasons[0], /3 failed/);
});

test('R59 bachelor: missing RPW blocks eligibility even with no failures; never-taken is incomplete, not failed', () => {
  const noRpw = passAll(['c1', 'c2', 'c3', 'c4', 'e1']);
  const r = bachelorEligibility({ student: { major: 'CS' }, attempts: noRpw, curriculumCourses: curriculum });
  assert.equal(r.eligible, false);
  assert.deepEqual(r.englishMissing, ['RPW 401']);
  const neverTaken = bachelorEligibility({ student: { major: 'CS' }, attempts: passAll(['c1', 'c2', 'c3', 'e1', 'e2']), curriculumCourses: curriculum });
  assert.equal(neverTaken.eligible, false);
  assert.deepEqual(neverTaken.incompleteCourses, ['CSEN 602']);
  assert.deepEqual(neverTaken.failedCourses, []);
});

test('R59 bachelor: an unattended course counts as a failed course, like a failed one', () => {
  const base = passAll(['c1', 'e1', 'e2']);
  const two = [...base, attempt('c2', 'failed'), attempt('c3', 'unattended'), attempt('c4', 'passed')];
  const ok = bachelorEligibility({ student: { major: 'CS' }, attempts: two, curriculumCourses: curriculum });
  assert.equal(ok.eligible, true);
  assert.deepEqual(ok.failedCourses, ['CSEN 601', 'MATH 103']);
  const three = [...base, attempt('c2', 'unattended'), attempt('c3', 'unattended'), attempt('c4', 'failed')];
  const r = bachelorEligibility({ student: { major: 'CS' }, attempts: three, curriculumCourses: curriculum });
  assert.equal(r.eligible, false);
  assert.deepEqual(r.incompleteCourses, []);
  assert.match(r.reasons[0], /3 failed/);
});

test('R59/R60 bachelor (TA): a probation student is not eligible, even with a complete record', () => {
  const complete = passAll(['c1', 'c2', 'c3', 'c4', 'e1', 'e2']);
  const r = bachelorEligibility({ student: { major: 'CS' }, attempts: complete, curriculumCourses: curriculum, isProbation: true });
  assert.equal(r.eligible, false);
  assert.equal(r.onProbation, true);
  assert.deepEqual(r.reasons, ['Probation students are not eligible for the bachelor project']);
  // Probation is listed with the other reasons, not instead of them.
  const both = bachelorEligibility({ student: { major: 'CS' }, attempts: passAll(['c1', 'c2', 'c3', 'c4', 'e1']), curriculumCourses: curriculum, isProbation: true });
  assert.equal(both.reasons.length, 2);
  assert.match(both.reasons[0], /Probation/);
  assert.match(both.reasons[1], /RPW 401/);
  // Default (no isProbation) and good standing stay eligible.
  assert.equal(bachelorEligibility({ student: { major: 'CS' }, attempts: complete, curriculumCourses: curriculum }).onProbation, false);
  assert.equal(bachelorEligibility({ student: { major: 'CS' }, attempts: complete, curriculumCourses: curriculum, isProbation: false }).eligible, true);
});

test('R59 bachelor: a failed English course is an English problem, not one of the "1-2 failed" allowance', () => {
  const r = bachelorEligibility({
    student: { major: 'CS' }, attempts: [...passAll(['c1', 'c2', 'c3', 'c4', 'e1']), attempt('e2', 'failed')], curriculumCourses: curriculum,
  });
  assert.equal(r.eligible, false);
  assert.deepEqual(r.failedCourses, []);
  assert.equal(r.englishComplete, false);
});

test('R60 humanities = German, Seminar, Intro to Management, Project Management', () => {
  assert.equal(isHumanities({ courseType: 'huma', discipline: 'management' }), true);
  assert.equal(isHumanities({ courseType: 'core', discipline: 'german' }), true);
  assert.equal(isHumanities({ courseType: 'core', discipline: 'seminar' }), true);
  assert.equal(isHumanities({ courseType: 'core', discipline: 'cs' }), false);
  assert.equal(isHumanities({ courseType: 'core', discipline: 'english' }), false);
});

test('R60 with the project: at most 2 core + 2 humanities (4 courses)', () => {
  const core = (n) => ({ code: `CSEN ${n}`, courseType: 'core', discipline: 'cs' });
  const huma = (n) => ({ code: `DE ${n}`, courseType: 'huma', discipline: 'german' });
  assert.deepEqual(bachelorCompanionProblems([core(1), core(2), huma(1), huma(2)]), []);
  assert.match(bachelorCompanionProblems([core(1), core(2), core(3)])[0], /2 core/);
  assert.match(bachelorCompanionProblems([huma(1), huma(2), huma(3)])[0], /2 humanities/);
  const five = bachelorCompanionProblems([core(1), core(2), huma(1), huma(2), huma(3)]);
  assert.equal(five.length, 2);
});

test('R60 companion limits follow the configured settings (bachelor.maxCompanionCore / Huma)', () => {
  const core = (n) => ({ code: `CSEN ${n}`, courseType: 'core', discipline: 'cs' });
  const huma = (n) => ({ code: `DE ${n}`, courseType: 'huma', discipline: 'german' });
  assert.equal(setting('bachelor.maxCompanionCore'), 2);
  assert.equal(setting('bachelor.maxCompanionHuma'), 2);
  const oneCore = { maxCore: 1, maxHumanities: 2, maxTotal: 3 };
  assert.match(bachelorCompanionProblems([core(1), core(2)], oneCore)[0], /1 core/);
  assert.deepEqual(bachelorCompanionProblems([core(1), huma(1), huma(2)], oneCore), []);
});

test('R63 over-allowance message: probation students are not told to get extra hours (R59, R83)', () => {
  const big = [{ course: 'x', courseCode: 'X', creditHours: 30 }];
  const normal = mandatoryAdditionProblems({ items: [] }, big, 26);
  assert.match(normal[0], /extra hours first/);
  const probation = mandatoryAdditionProblems({ items: [] }, big, 26, { canReceiveExtraHours: false });
  assert.match(probation[0], /probation students cannot receive extra hours/);
  assert.doesNotMatch(probation[0], /or approved extra hours/);
});

test('R60 with the project every other course is extra hours; probation cannot have any', () => {
  const draft = { items: [
    { course: 'p', courseCode: 'CSEN 800', creditHours: 24, source: 'bachelor_project' },
    { course: 'a', courseCode: 'A', creditHours: 6, source: 'mandatory', isMandatory: true },
  ] };
  const credit = creditSummary(draft, 24);
  assert.equal(credit.hasBachelorProject, true);
  assert.equal(credit.extraHoursNeeded, 6);
  assert.equal(credit.uncoveredHours, 6);
  assert.equal(creditSummary({ ...draft, credit: { approvedExtraHours: 6 } }, 24).uncoveredHours, 0);
  // Mandatory additions are not refused for hours (they become extra), except on probation.
  assert.deepEqual(mandatoryAdditionProblems(draft, [{ courseCode: 'B', creditHours: 4 }], 24), []);
  assert.match(mandatoryAdditionProblems(draft, [{ courseCode: 'B', creditHours: 4 }], 18, { canReceiveExtraHours: false })[0], /Probation/);
  // A draft that already holds the project (student went on probation later): optional courses refused too.
  assert.match(eligibleAdditionProblems(draft, { courseCode: 'B', creditHours: 4 }, 18, { canReceiveExtraHours: false })[0], /Probation/);
});

/* ---------------- Req 64: removal reasons ---------------- */
const candidateFrom = (attempts, id) => mandatoryCandidates(attempts).find((c) => c.courseId === id);

test('R64 first makeup: valid only before any makeup attempt', () => {
  const attempts = [attempt('a', 'failed')];
  assert.deepEqual(removalReasonProblems({ reason: 'first_makeup_eligible', candidate: candidateFrom(attempts, 'a') }), []);
  const after = [...attempts, attempt('a', 'failed', { attemptType: E.ATTEMPT_TYPES.FIRST_MAKEUP })];
  assert.equal(removalReasonProblems({ reason: 'first_makeup_eligible', candidate: candidateFrom(after, 'a') }).length, 1);
});

test('R64 second makeup: after a failed first makeup, only with 1-2 failed courses that season', () => {
  const fm = { attemptType: E.ATTEMPT_TYPES.FIRST_MAKEUP };
  const oneFailed = [attempt('a', 'failed'), attempt('a', 'failed', fm), attempt('b', 'failed'), attempt('b', 'passed', fm)];
  assert.deepEqual(removalReasonProblems({ reason: 'second_makeup_eligible', candidate: candidateFrom(oneFailed, 'a'), attempts: oneFailed }), []);
  const three = [
    attempt('a', 'failed'), attempt('a', 'failed', fm), attempt('b', 'failed'), attempt('b', 'failed', fm),
    attempt('c', 'failed'), attempt('c', 'failed', fm),
  ];
  assert.match(removalReasonProblems({ reason: 'second_makeup_eligible', candidate: candidateFrom(three, 'a'), attempts: three })[0], /failed 3/);
  const noFirst = [attempt('a', 'failed')];
  assert.match(removalReasonProblems({ reason: 'second_makeup_eligible', candidate: candidateFrom(noFirst, 'a'), attempts: noFirst })[0], /first makeup/);
});

test('R64 second makeup: unattended courses that season count like failed ones', () => {
  const fm = { attemptType: E.ATTEMPT_TYPES.FIRST_MAKEUP };
  const one = [attempt('a', 'failed'), attempt('a', 'failed', fm), attempt('b', 'unattended')];
  // 1 failed + 1 unattended = 2 courses: still within the 1-2 limit.
  assert.deepEqual(removalReasonProblems({ reason: 'second_makeup_eligible', candidate: candidateFrom(one, 'a'), attempts: one }), []);
  const three = [...one, attempt('c', 'unattended')];
  assert.match(removalReasonProblems({ reason: 'second_makeup_eligible', candidate: candidateFrom(three, 'a'), attempts: three })[0], /failed 3/);
});

test('R64 deferral over 157 hours: strictly more than the threshold', () => {
  const r = (hours) => removalReasonProblems({ reason: 'deferral_over_157_hours', student: { completedCreditHours: hours }, deferralThreshold: 157 });
  assert.equal(r(157).length, 1);
  assert.deepEqual(r(158), []);
});

test('R64 restricted pair: CS/Math/Physics, same term, listed pair when the program has pairs', () => {
  const cs = { _id: 'cs1', code: 'CSEN 401', discipline: 'cs' };
  const math = { _id: 'm1', code: 'MATH 401', discipline: 'math' };
  const eng = { _id: 'e1', code: 'AS 102', discipline: 'english' };
  const base = { reason: 'deferral_restricted_pair', course: cs };
  assert.deepEqual(removalReasonProblems({ ...base, pairedCourse: math, pairedInSameTerm: true }), []);
  assert.match(removalReasonProblems({ ...base })[0], /Select the course/);
  assert.match(removalReasonProblems({ ...base, pairedCourse: cs, pairedInSameTerm: true })[0], /itself/);
  assert.match(removalReasonProblems({ ...base, pairedCourse: eng, pairedInSameTerm: true })[0], /not a CS, Math or Physics/);
  assert.match(removalReasonProblems({ ...base, pairedCourse: math, pairedInSameTerm: false })[0], /not in the student's schedule/);
  const pairs = [{ courseA: 'm1', courseB: 'cs1' }];
  assert.deepEqual(removalReasonProblems({ ...base, pairedCourse: math, pairedInSameTerm: true, restrictedPairs: pairs }), []);
  assert.match(removalReasonProblems({
    ...base, pairedCourse: math, pairedInSameTerm: true, restrictedPairs: [{ courseA: 'x', courseB: 'y' }],
  })[0], /not a restricted pair/);
});

test('R64 unknown reason is rejected; "other" is left to the Coordinator', () => {
  assert.equal(removalReasonProblems({ reason: 'because' }).length, 1);
  assert.deepEqual(removalReasonProblems({ reason: 'other' }), []);
});

test('R59/R60 bachelor: a student who already passed the bachelor project is not eligible again', () => {
  const all = passAll(['c1', 'c2', 'c3', 'c4', 'e1', 'e2']);
  const project = attempt('bp', 'passed', { code: 'CSEN 800' });
  const r = bachelorEligibility({
    student: { major: 'CS' }, attempts: [...all, project], curriculumCourses: curriculum, bachelorProjectCourseIds: ['bp'],
  });
  assert.equal(r.eligible, false);
  assert.equal(r.alreadyPassed, true);
  assert.equal(r.passedProjectCode, 'CSEN 800');
  assert.match(r.reasons[0], /Already passed the bachelor project \(CSEN 800\)/);
  // A failed project attempt does not count as passed.
  const failed = bachelorEligibility({
    student: { major: 'CS' }, attempts: [...all, attempt('bp', 'failed')], curriculumCourses: curriculum, bachelorProjectCourseIds: ['bp'],
  });
  assert.equal(failed.alreadyPassed, false);
  assert.equal(failed.eligible, true);
});
