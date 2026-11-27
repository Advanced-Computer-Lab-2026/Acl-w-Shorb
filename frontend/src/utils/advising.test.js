import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allowanceSteps, creditBudget, dateRangeError, formatCairoDate, formatCairoDateTime, mandatoryAttemptDetail, mandatoryKindLabel,
  mandatoryPriorityDetail, mandatoryReason, pairCandidates,
  removalListLink, updateListQuery,
} from './advising.js';

test('Cairo dates use Cairo time, not UTC', () => {
  // 22:30 UTC on 13 Nov is already 14 Nov in Cairo (UTC+2).
  assert.equal(formatCairoDate('2026-11-13T22:30:00.000Z'), '14 Nov 2026');
  assert.match(formatCairoDateTime('2026-11-13T22:30:00.000Z'), /^14 Nov 2026, 00:30$/);
  assert.equal(formatCairoDate(null), 'Not recorded');
  assert.equal(formatCairoDateTime('not a date'), 'Not recorded');
});

test('mandatoryReason reads both the mandatory-list and the request-snapshot shapes', () => {
  assert.equal(
    mandatoryReason({ result: 'failed', latestAttempt: { attemptType: 'first_makeup', season: 'spring', academicYear: '2025/2026' } }),
    'Failed · first makeup, Spring 2025/2026',
  );
  assert.equal(mandatoryReason({ result: 'unattended', attemptType: 'regular', season: 'winter', academicYear: '2025/2026' }), 'Unattended · regular exam, Winter 2025/2026');
  assert.equal(mandatoryReason({ result: 'failed' }), 'Failed');
  assert.equal(mandatoryReason(null), 'Not recorded');
});

test('mandatory rows show their kind, semester and latest attempt', () => {
  const course = { kind: 'unattended', result: 'unattended', semester: 4, latestAttempt: { attemptType: 'regular', season: 'spring', academicYear: '2025/2026' } };
  assert.equal(mandatoryKindLabel(course), 'Unattended');
  assert.equal(mandatoryKindLabel({ result: 'failed' }), 'Failed');
  assert.equal(mandatoryAttemptDetail(course), 'regular exam, Spring 2025/2026');
  assert.equal(mandatoryPriorityDetail(course), 'Semester 4 · regular exam, Spring 2025/2026');
  assert.equal(mandatoryPriorityDetail({ ...course, semester: null }), 'regular exam, Spring 2025/2026');
});

test('allowanceSteps shows the probation reduction and approved extra hours (Req 59)', () => {
  assert.deepEqual(allowanceSteps({ defined: true, semester: 7, standardHours: 28, allowance: 28, isProbation: false, approvedExtraHours: 0 }), [
    { label: 'Semester 7 standard', hours: 28 },
  ]);
  const probation = allowanceSteps({ defined: true, semester: 7, standardHours: 28, allowance: 21, isProbation: true, probationReductionPercent: 25, approvedExtraHours: 0 });
  assert.equal(probation.length, 2);
  assert.deepEqual(probation[1], { label: 'Probation, 25% fewer (rounded up)', hours: 21 });
  const extra = allowanceSteps({ defined: true, semester: 8, standardHours: 24, allowance: 24, isProbation: false, approvedExtraHours: 3 });
  assert.deepEqual(extra[1], { label: 'Approved extra hours', hours: 27, delta: 3 });
  assert.deepEqual(allowanceSteps({ defined: false, allowance: null }), []);
});

test('creditBudget splits mandatory, other and previewed hours (Req 63)', () => {
  const credit = { allowedHours: 21, selectedHours: 12, mandatoryHours: 8 };
  const budget = creditBudget(credit, 4);
  assert.equal(budget.mandatory, 8);
  assert.equal(budget.other, 4);
  assert.equal(budget.preview, 4);
  assert.equal(budget.remaining, 5);
  assert.equal(budget.over, 0);
  assert.equal(budget.widths.allowedMark, 100);

  const over = creditBudget({ allowedHours: 18, selectedHours: 18, mandatoryHours: 18 }, 6);
  assert.equal(over.over, 6);
  assert.equal(over.extraNeeded, 6);
  assert.equal(over.uncovered, 6);
  assert.equal(over.remaining, -6);
  assert.equal(over.widths.allowedMark, 75);
  assert.equal(creditBudget({ allowedHours: null }), null);
  assert.equal(creditBudget(null), null);
});

test('creditBudget shows Req 73 selected, allowed, extra and remaining hours with approved coverage', () => {
  const covered = creditBudget({
    standardAllowance: 18, approvedExtraHours: 3, allowedHours: 21, selectedHours: 16, mandatoryHours: 8,
  }, 4);
  assert.equal(covered.used, 20);
  assert.equal(covered.allowed, 21);
  assert.equal(covered.extraNeeded, 2);
  assert.equal(covered.uncovered, 0);
  assert.equal(covered.remaining, 1);

  const uncovered = creditBudget({
    standardAllowance: 18, approvedExtraHours: 3, allowedHours: 21, selectedHours: 20, mandatoryHours: 20,
  }, 4);
  assert.equal(uncovered.used, 24);
  assert.equal(uncovered.extraNeeded, 6);
  assert.equal(uncovered.uncovered, 3);
  assert.equal(uncovered.remaining, -3);
});

test('pairCandidates lists draft courses and offered mandatory courses, never the course itself or the project', () => {
  const options = pairCandidates(
    [
      { courseId: 'a', code: 'MATH 203', name: 'Mathematics III', offeredThisTerm: true },
      { courseId: 'b', code: 'PHYS 101', name: 'Physics I', offeredThisTerm: false },
      { courseId: 'c', code: 'CSEN 501', name: 'Databases I', offeredThisTerm: true },
    ],
    [{ courseId: 'd', courseCode: 'CSEN 703', source: 'mandatory' }, { courseId: 'p', courseCode: 'CSEN 800', source: 'bachelor_project' }],
    'c',
  );
  assert.deepEqual(options.map((o) => o.value), ['d', 'a']);
});

test('list query helpers', () => {
  const next = updateListQuery(new URLSearchParams('status=pending&page=3'), 'advisor', 'x');
  assert.equal(next.toString(), 'status=pending&advisor=x');
  assert.equal(updateListQuery(next, 'status', '').toString(), 'advisor=x');
  assert.equal(updateListQuery(new URLSearchParams('page=1'), 'page', '2').toString(), 'page=2');
  assert.equal(dateRangeError('2026-11-10', '2026-11-01').length > 0, true);
  assert.equal(dateRangeError('2026-11-01', '2026-11-01'), '');
  assert.equal(removalListLink('?status=pending'), '/coordinator/mandatory-removal-requests?status=pending');
  assert.equal(removalListLink('javascript:x'), '/coordinator/mandatory-removal-requests');
});
