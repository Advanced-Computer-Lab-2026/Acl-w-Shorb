// Graduation-plan editor logic (Reqs 103, 104, 106). Run from frontend/: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPlanBody, hoursByTerm, initialAssignments } from './planForm.js';

const terms = [
  { academicYear: '2027/2028', season: 'winter' },
  { academicYear: '2027/2028', season: 'spring' },
];
const courses = [
  { courseId: 'a', creditHours: 4 },
  { courseId: 'b', creditHours: 6 },
  { courseId: 'c', creditHours: 3 },
];
const assign = { a: '2027/2028|winter', b: '2027/2028|winter' };

test('only terms with courses are sent, each with its course ids', () => {
  const body = buildPlanBody({ terms, courses, assign });
  assert.deepEqual(body.terms, [{ academicYear: '2027/2028', season: 'winter', courseIds: ['a', 'b'] }]);
  assert.equal('unfinished' in body, false);
});

test('draft, exit exam and student id are added only when given', () => {
  const body = buildPlanBody({ terms, courses, assign, unfinished: true, exitExamRequestId: 'x1', studentId: 's1' });
  assert.equal(body.unfinished, true);
  assert.equal(body.exitExamRequestId, 'x1');
  assert.equal(body.studentId, 's1');
});

test('hours per term add up assigned courses only', () => {
  assert.deepEqual(hoursByTerm(courses, assign), { '2027/2028|winter': 10 });
});

test('saved courses fill the editor; courses in vanished terms are counted as dropped', () => {
  const plan = { terms: [
    { academicYear: '2027/2028', season: 'spring', courses: [{ course: 'a' }] },
    { academicYear: '2026/2027', season: 'summer', courses: [{ course: 'b' }, { course: 'c' }] },
  ] };
  assert.deepEqual(initialAssignments(plan, terms), { assign: { a: '2027/2028|spring' }, dropped: 2 });
  assert.deepEqual(initialAssignments(null, terms), { assign: {}, dropped: 0 });
});
