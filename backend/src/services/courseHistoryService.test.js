import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyCourseHistory } from './courseHistoryService.js';

const student = { major: 'CS', currentSemester: 5 };

function course(_id, semester = 1) {
  return {
    _id,
    code: `CSEN ${_id}`,
    name: `Course ${_id}`,
    creditHours: 4,
    placements: [{ major: 'ALL', semester }],
    prerequisites: [],
    offeringSeasons: ['winter'],
  };
}

function attempt(id, result, academicYear, extra = {}) {
  return {
    course: id,
    courseCode: `CSEN ${id}`,
    courseName: `Course ${id}`,
    creditHours: 4,
    academicYear,
    season: 'winter',
    attemptType: 'regular',
    result,
    grade: { letter: result === 'failed' ? 'F' : 'B' },
    ...extra,
  };
}

test('a failed attempt followed by a pass preserves both attempts in Completed', () => {
  const result = classifyCourseHistory({
    student,
    curriculumCourses: [],
    attempts: [attempt('1', 'failed', '2023/2024'), attempt('1', 'passed', '2024/2025')],
    attemptCourses: [course('1')],
  });

  assert.deepEqual(result.categories.completed.map((item) => item.grade), ['F', 'B']);
  assert.deepEqual(result.categories.completed.map((item) => item.term), ['Winter 2023/2024', 'Winter 2024/2025']);
  assert.equal(result.categories.failed.length, 0);
  assert.equal(result.categories.inProgress.length, 0);
});

test('a failed course with an active repeat appears under In progress, not Failed', () => {
  const result = classifyCourseHistory({
    student,
    curriculumCourses: [],
    attempts: [attempt('2', 'failed', '2023/2024'), attempt('2', 'in_progress', '2024/2025')],
    attemptCourses: [course('2')],
  });

  assert.deepEqual(result.categories.inProgress.map((item) => item.code), ['CSEN 2']);
  assert.equal(result.categories.failed.length, 0);
  assert.deepEqual(result.categories.completed.map((item) => item.grade), ['F']);
});

test('a failure after an earlier pass is shown under Failed / To repeat', () => {
  const result = classifyCourseHistory({
    student,
    curriculumCourses: [],
    attempts: [attempt('3', 'passed', '2023/2024'), attempt('3', 'failed', '2024/2025')],
    attemptCourses: [course('3')],
  });

  assert.deepEqual(result.categories.failed.map((item) => item.code), ['CSEN 3']);
  assert.equal(result.categories.failed[0].grade, 'F');
  assert.deepEqual(result.categories.completed.map((item) => item.grade), ['B', 'F']);
});

test('every failed repeat appears in Completed with its own term and F grade', () => {
  const result = classifyCourseHistory({
    student,
    curriculumCourses: [],
    attempts: [
      attempt('31', 'failed', '2023/2024', { _id: 'attempt-2023', grade: {} }),
      attempt('31', 'failed', '2024/2025', { _id: 'attempt-2024', season: 'spring' }),
    ],
    attemptCourses: [course('31')],
  });

  assert.deepEqual(result.categories.completed.map(({ grade, term }) => [grade, term]), [
    ['F', 'Winter 2023/2024'],
    ['F', 'Spring 2024/2025'],
  ]);
  assert.deepEqual(result.categories.completed.map((item) => item.id), ['attempt-2023', 'attempt-2024']);
  assert.deepEqual(result.categories.failed.map(({ grade, term }) => [grade, term]), [['F', 'Spring 2024/2025']]);
});

test('never-attempted curriculum courses are grouped by recommended semester', () => {
  const result = classifyCourseHistory({
    student,
    attempts: [attempt('4', 'passed', '2024/2025')],
    attemptCourses: [course('4', 4)],
    curriculumCourses: [course('1', 1), course('5', 5), course('7', 7)],
  });

  assert.deepEqual(result.categories.notTaken.map((item) => [item.code, item.planningStatus]), [
    ['CSEN 1', 'missed'],
    ['CSEN 5', 'current'],
    ['CSEN 7', 'upcoming'],
  ]);
});

test('withdrawn, unattended, and unknown outcomes are surfaced without becoming Failed or Not yet taken', () => {
  const result = classifyCourseHistory({
    student,
    curriculumCourses: [course('8', 5), course('9', 6), course('10', 7)],
    attempts: [
      attempt('8', 'withdrawn', '2024/2025'),
      attempt('9', 'unattended', '2024/2025'),
      attempt('10', 'incomplete', '2024/2025'),
    ],
    attemptCourses: [course('8'), course('9'), course('10')],
  });

  assert.equal(result.categories.failed.length, 0);
  assert.equal(result.categories.notTaken.length, 0);
  assert.deepEqual(new Set(result.unclassifiedAttempts.map((item) => item.result)), new Set(['withdrawn', 'unattended', 'incomplete']));
});

test('transferred credit is shown as completed per the attempt schema documentation', () => {
  const result = classifyCourseHistory({
    student,
    curriculumCourses: [],
    attempts: [attempt('11', 'transferred', '2022/2023', { grade: { letter: 'TR' } })],
    attemptCourses: [course('11')],
  });

  assert.deepEqual(result.categories.completed.map((item) => item.grade), ['TR']);
  assert.equal(result.unclassifiedAttempts.length, 0);
});

test('attempted-course categories sort by academic year, then Winter before Spring', () => {
  const result = classifyCourseHistory({
    student,
    curriculumCourses: [],
    attempts: [
      attempt('20', 'passed', '2024/2025', { season: 'spring' }),
      attempt('21', 'passed', '2023/2024', { season: 'spring' }),
      attempt('22', 'passed', '2024/2025', { season: 'winter' }),
    ],
    attemptCourses: [course('20'), course('21'), course('22')],
  });

  assert.deepEqual(result.categories.completed.map((item) => item.code), ['CSEN 21', 'CSEN 22', 'CSEN 20']);
});

test('Not yet taken courses sort by course code', () => {
  const result = classifyCourseHistory({
    student,
    attempts: [],
    curriculumCourses: [course('20', 2), course('3', 1), course('11', 7)],
  });

  assert.deepEqual(result.categories.notTaken.map((item) => item.code), ['CSEN 11', 'CSEN 20', 'CSEN 3']);
});
