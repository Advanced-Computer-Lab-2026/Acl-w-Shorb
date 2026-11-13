import assert from 'node:assert/strict';
import test from 'node:test';
import * as E from '../constants/index.js';
import { collectScheduleValidationIssues } from './scheduleValidationService.js';

const meeting = (day, startMinute, endMinute) => ({ day, startMinute, endMinute, room: 'C7.01' });
const section = (id, type, meetings, overrides = {}) => ({
  _id: id,
  type,
  groupNumber: 1,
  meetings,
  capacity: 30,
  assignedCount: 0,
  ...overrides,
});
const course = (id, code, contactHours, prerequisites = []) => ({ _id: id, code, contactHours, prerequisites });
const item = (value, offering, sections, overrides = {}) => ({
  course: value,
  courseCode: value.code,
  creditHours: 5,
  offering,
  sections,
  state: E.SCHEDULE_ITEM_STATES.ACTIVE,
  ...overrides,
});

test('Req 79 returns all seven validation issue families in one pass', () => {
  const prerequisite = { _id: 'pre-1', code: 'CSEN 301' };
  const firstCourse = course('course-1', 'CSEN 401', { lecture: 2, tutorial: 2, lab: 2 }, [prerequisite]);
  const secondCourse = course('course-2', 'MATH 401', { lecture: 2, tutorial: 0, lab: 0 });
  const fullLecture = section('section-1', 'lecture', [meeting('MON', 510, 600)], { capacity: 20, assignedCount: 20 });
  const clashingLecture = section('section-2', 'lecture', [meeting('MON', 540, 630)]);
  const schedule = {
    term: 'term-1',
    credit: { standardAllowance: 8, approvedExtraHours: 0 },
    items: [
      item(firstCourse, { _id: 'offering-1', term: 'term-1', status: E.PUBLICATION_STATUS.DRAFT }, {
        lecture: fullLecture, tutorial: null, lab: null,
      }),
      item(secondCourse, { _id: 'offering-2', term: 'term-1', status: E.PUBLICATION_STATUS.PUBLISHED }, {
        lecture: clashingLecture, tutorial: null, lab: null,
      }),
    ],
  };
  const attempts = [
    { course: 'mandatory-1', courseCode: 'CSEN 202', academicYear: '2025/2026', season: 'spring', result: E.ATTEMPT_RESULTS.FAILED },
  ];

  const issues = collectScheduleValidationIssues({
    schedule,
    attempts,
    publishedMandatoryCourseIds: ['mandatory-1'],
  });
  const codes = new Set(issues.map((entry) => entry.code));

  assert.deepEqual(codes, new Set([
    E.VALIDATION_ISSUE_CODES.MISSING_MANDATORY_COURSE,
    E.VALIDATION_ISSUE_CODES.MISSING_REQUIRED_SLOT,
    E.VALIDATION_ISSUE_CODES.PREREQUISITE_NOT_MET,
    E.VALIDATION_ISSUE_CODES.UNPUBLISHED_OFFERING,
    E.VALIDATION_ISSUE_CODES.TIMETABLE_CLASH,
    E.VALIDATION_ISSUE_CODES.CAPACITY_EXCEEDED,
    E.VALIDATION_ISSUE_CODES.CREDIT_HOURS_EXCEEDED,
  ]));
  assert.ok(issues.every((entry) => entry.blocking));
});

test('latest passed attempt removes a course from the mandatory list and satisfies prerequisites', () => {
  const prerequisite = { _id: 'pre-1', code: 'CSEN 301' };
  const selected = course('course-1', 'CSEN 401', { lecture: 2, tutorial: 0, lab: 0 }, [prerequisite]);
  const schedule = {
    term: 'term-1',
    credit: { standardAllowance: 5, approvedExtraHours: 0 },
    items: [item(selected, { term: 'term-1', status: E.PUBLICATION_STATUS.PUBLISHED }, {
      lecture: section('section-1', 'lecture', [meeting('TUE', 510, 600)]), tutorial: null, lab: null,
    })],
  };
  const attempts = [
    { course: prerequisite, courseCode: prerequisite.code, academicYear: '2024/2025', season: 'winter', result: E.ATTEMPT_RESULTS.FAILED },
    { course: prerequisite, courseCode: prerequisite.code, academicYear: '2025/2026', season: 'spring', result: E.ATTEMPT_RESULTS.PASSED },
  ];

  assert.deepEqual(collectScheduleValidationIssues({
    schedule,
    attempts,
    publishedMandatoryCourseIds: ['pre-1'],
  }), []);
});

test('an approved removal suppresses only its missing mandatory-course issue', () => {
  const schedule = { term: 'term-1', credit: { standardAllowance: 0 }, items: [] };
  const attempts = [{
    course: 'mandatory-1', courseCode: 'CSEN 202', academicYear: '2025/2026', season: 'spring', result: E.ATTEMPT_RESULTS.UNATTENDED,
  }];
  assert.deepEqual(collectScheduleValidationIssues({
    schedule,
    attempts,
    publishedMandatoryCourseIds: ['mandatory-1'],
    approvedRemovalCourseIds: ['mandatory-1'],
  }), []);
});

