import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyCourseHistory, offeredInLabel } from './courseHistoryService.js';

const student = { major: 'CS', currentSemester: 5 };

function course(_id, semester = 1) {
  return {
    _id,
    code: `CSEN ${_id}`,
    name: `Course ${_id}`,
    creditHours: 4,
    placements: [{ major: 'ALL', semester }],
    prerequisites: [],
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

function courseDetails(row) {
  return { code: row.code, name: row.name, creditHours: row.creditHours };
}

for (const result of ['passed', 'failed', 'unattended', 'in_progress']) {
  test(`catalogue edits cannot change a ${result} attempt`, () => {
    const catalogueCourse = course('1');
    const input = {
      student,
      attempts: [attempt('1', result, '2024/2025')],
      curriculumCourses: [catalogueCourse],
    };
    const before = classifyCourseHistory(input);
    Object.assign(catalogueCourse, { code: 'CSEN 999', name: 'Renamed course', creditHours: 8 });
    const after = classifyCourseHistory(input);

    assert.deepEqual(after, before);
    const category = { in_progress: 'inProgress', unattended: 'unattended' }[result] || 'completed';
    assert.deepEqual(courseDetails(after.categories[category][0]), {
      code: 'CSEN 1', name: 'Course 1', creditHours: 4,
    });
    assert.equal(after.categories.notTaken.length, 0);
  });
}

test('repeats preserve each attempt snapshot even when the course was renamed between attempts', () => {
  const { categories } = classifyCourseHistory({
    student,
    curriculumCourses: [{ ...course('1'), code: 'CSEN 999', name: 'Latest name', creditHours: 8 }],
    attempts: [
      attempt('1', 'unattended', '2022/2023'),
      attempt('1', 'failed', '2023/2024', {
        courseCode: 'CSEN 101', courseName: 'Second name', creditHours: 5,
      }),
      attempt('1', 'in_progress', '2024/2025', {
        courseCode: 'CSEN 201', courseName: 'Third name', creditHours: 6,
      }),
    ],
  });

  // The unattended 2022/2023 attempt is not a completed attempt, so only the failed one is listed.
  assert.deepEqual(categories.completed.map(courseDetails), [
    { code: 'CSEN 101', name: 'Second name', creditHours: 5 },
  ]);
  assert.deepEqual(categories.inProgress.map(courseDetails), [
    { code: 'CSEN 201', name: 'Third name', creditHours: 6 },
  ]);
  assert.equal(categories.failed.length, 0);
  assert.equal(categories.notTaken.length, 0);
});

test('future unattempted courses reflect catalogue edits', () => {
  const catalogueCourse = course('7', 7);
  const input = { student, attempts: [], curriculumCourses: [catalogueCourse] };
  const before = classifyCourseHistory(input);
  Object.assign(catalogueCourse, { code: 'CSEN 777', name: 'Updated course', creditHours: 6 });
  const after = classifyCourseHistory(input);

  assert.deepEqual(courseDetails(before.categories.notTaken[0]), {
    code: 'CSEN 7', name: 'Course 7', creditHours: 4,
  });
  assert.deepEqual(courseDetails(after.categories.notTaken[0]), {
    code: 'CSEN 777', name: 'Updated course', creditHours: 6,
  });
  assert.equal(after.categories.notTaken[0].planningStatus, 'upcoming');
});

test('attempt snapshots survive removal of the course from the catalogue', () => {
  const { categories } = classifyCourseHistory({
    student,
    attempts: [attempt('1', 'passed', '2024/2025')],
    curriculumCourses: [],
  });
  assert.deepEqual(courseDetails(categories.completed[0]), {
    code: 'CSEN 1', name: 'Course 1', creditHours: 4,
  });
});

test('zero recorded credits and an absent historical name are not replaced by catalogue values', () => {
  const { categories } = classifyCourseHistory({
    student,
    attempts: [attempt('1', 'passed', '2024/2025', { creditHours: 0, courseName: undefined })],
    curriculumCourses: [course('1')],
  });
  assert.deepEqual(courseDetails(categories.completed[0]), {
    code: 'CSEN 1', name: '—', creditHours: 0,
  });
});

test('a failed attempt followed by a pass preserves both attempts in Completed', () => {
  const result = classifyCourseHistory({
    student,
    curriculumCourses: [],
    attempts: [attempt('1', 'failed', '2023/2024'), attempt('1', 'passed', '2024/2025')],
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
  });

  assert.deepEqual(result.categories.completed.map(({ grade, term }) => [grade, term]), [
    ['F', 'Winter 2023/2024'],
    ['F', 'Spring 2024/2025'],
  ]);
  assert.deepEqual(result.categories.completed.map((item) => item.id), ['attempt-2023', 'attempt-2024']);
  assert.deepEqual(result.categories.failed.map(({ grade, term }) => [grade, term]), [['F', 'Spring 2024/2025']]);
});

test('makeup and exit exam attempts have distinct transcript terms in attempt order', () => {
  const result = classifyCourseHistory({
    student,
    curriculumCourses: [],
    attempts: [
      attempt('32', 'failed', '2023/2024', { attemptType: 'exit_exam' }),
      attempt('32', 'passed', '2023/2024', { attemptType: 'first_makeup' }),
      attempt('32', 'failed', '2023/2024', { attemptType: 'second_makeup' }),
      attempt('32', 'failed', '2023/2024', { attemptType: 'regular' }),
    ],
  });

  assert.deepEqual(result.categories.completed.map((item) => item.term), [
    'Winter 2023/2024',
    'Winter 2023/2024 Makeup I',
    'Winter 2023/2024 Makeup II',
    'Winter 2023/2024 Exit Exam',
  ]);
  assert.deepEqual(result.categories.completed.map((item) => item.attemptType), [
    'regular',
    'first_makeup',
    'second_makeup',
    'exit_exam',
  ]);
});

test('never-attempted curriculum courses are grouped by recommended semester', () => {
  const result = classifyCourseHistory({
    student,
    attempts: [attempt('4', 'passed', '2024/2025')],
    curriculumCourses: [course('1', 1), course('5', 5), course('7', 7)],
  });

  assert.deepEqual(result.categories.notTaken.map((item) => [item.code, item.planningStatus]), [
    ['CSEN 1', 'missed'],
    ['CSEN 5', 'current'],
    ['CSEN 7', 'upcoming'],
  ]);
});

test('unattended courses have their own category with grade U and are not in Completed or Failed', () => {
  const result = classifyCourseHistory({
    student,
    curriculumCourses: [course('9', 6)],
    attempts: [attempt('9', 'unattended', '2024/2025', { season: 'spring' })],
  });

  assert.deepEqual(result.categories.unattended.map(({ code, grade, term, creditHours }) => [code, grade, term, creditHours]), [
    ['CSEN 9', 'U', 'Spring 2024/2025', 4],
  ]);
  assert.equal(result.categories.failed.length, 0);
  assert.equal(result.categories.completed.length, 0);
  assert.equal(result.categories.notTaken.length, 0);
});

test('failed and unattended courses are never grouped together; the latest concluded attempt decides', () => {
  const result = classifyCourseHistory({
    student,
    curriculumCourses: [],
    attempts: [
      attempt('40', 'failed', '2024/2025'),
      attempt('41', 'unattended', '2024/2025'),
      attempt('42', 'failed', '2022/2023'),
      attempt('42', 'unattended', '2023/2024'), // failed once, then not attended: unattended now
      attempt('43', 'unattended', '2022/2023'),
      attempt('43', 'failed', '2023/2024'), // not attended once, then failed: failed now
    ],
  });
  assert.deepEqual(result.categories.failed.map((row) => row.code), ['CSEN 43', 'CSEN 40']);
  assert.deepEqual(result.categories.unattended.map((row) => row.code), ['CSEN 42', 'CSEN 41']);
  assert.ok(result.categories.failed.every((row) => row.result === 'failed'));
  assert.ok(result.categories.unattended.every((row) => row.result === 'unattended'));
  // Completed keeps the failed attempts only.
  assert.deepEqual(result.categories.completed.map(({ code, grade }) => [code, grade]), [
    ['CSEN 42', 'F'], ['CSEN 43', 'F'], ['CSEN 40', 'F'],
  ]);
});

test('an unattended course with an active repeat, a later pass or an approved removal is not listed as unattended', () => {
  const result = classifyCourseHistory({
    student,
    curriculumCourses: [],
    approvedRemovalCourseIds: ['52'],
    attempts: [
      attempt('50', 'unattended', '2023/2024'), attempt('50', 'in_progress', '2024/2025'),
      attempt('51', 'unattended', '2023/2024'), attempt('51', 'passed', '2024/2025'),
      attempt('52', 'unattended', '2023/2024'),
    ],
  });
  assert.equal(result.categories.unattended.length, 0);
  assert.deepEqual(result.categories.inProgress.map((row) => row.code), ['CSEN 50']);
  // The later pass is the only Completed row: the unattended attempt was not completed.
  assert.deepEqual(result.categories.completed.map(({ code, grade, term }) => [code, grade, term]), [
    ['CSEN 51', 'B', 'Winter 2024/2025'],
  ]);
});

test('completed attempts with missing or undetermined grades default to F', () => {
  const result = classifyCourseHistory({
    student,
    curriculumCourses: [],
    attempts: [
      attempt('13', 'passed', '2023/2024', { grade: {} }),
      attempt('14', 'passed', '2024/2025', { grade: { letter: 'TBD' } }),
    ],
  });

  assert.deepEqual(result.categories.completed.map((item) => item.grade), ['F', 'F']);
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

test('remaining courses show their offering seasons (Req 54)', () => {
  const { categories } = classifyCourseHistory({
    student,
    attempts: [],
    curriculumCourses: [{ ...course('7', 6), offeringSeasons: ['spring', 'winter'] }, { ...course('8', 6), offeringSeasons: [] }],
  });
  assert.deepEqual(categories.notTaken.map((row) => row.offeredIn), ['Winter, Spring', '—']);
  assert.equal(offeredInLabel(['summer']), 'Summer');
  assert.equal(offeredInLabel(undefined), '—');
});
