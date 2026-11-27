import assert from 'node:assert/strict';
import test from 'node:test';
import * as E from '../constants/index.js';
import { CourseAttempt, CourseOffering, MandatoryCourseRemovalRequest } from '../models/index.js';
import {
  collectScheduleValidationIssues, completenessProblems, validateAdvisingSchedule,
} from './scheduleValidationService.js';
import { mandatoryCandidates } from './advisingRules.js';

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
  const fullLecture = section('section-1', 'lecture', [meeting('MON', 510, 600)], { capacity: 20, assignedCount: 21 });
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
  }).map((entry) => entry.code), [E.VALIDATION_ISSUE_CODES.EMPTY_SCHEDULE]); // only "no courses"; the removed course is not missing
});


test('a full section is not over capacity when the schedule holds one of its seats', () => {
  const selected = course('course-1', 'CSEN 401', { lecture: 2, tutorial: 0, lab: 0 });
  const schedule = {
    term: 'term-1',
    credit: { standardAllowance: 5, approvedExtraHours: 0 },
    items: [item(selected, { term: 'term-1', status: E.PUBLICATION_STATUS.PUBLISHED }, {
      lecture: section('section-1', 'lecture', [meeting('TUE', 510, 600)], { capacity: 30, assignedCount: 30 }),
      tutorial: null,
      lab: null,
    })],
  };
  assert.deepEqual(collectScheduleValidationIssues({ schedule }), []);
});

test('the mandatory list matches advisingRules.mandatoryCandidates (same attempt ordering)', () => {
  // Spring 2025/2026 first makeup (passed) is later than the regular attempt (failed) in the same season.
  const attempts = [
    { course: 'c-1', courseCode: 'CSEN 202', academicYear: '2025/2026', season: 'spring', attemptType: E.ATTEMPT_TYPES.REGULAR, result: E.ATTEMPT_RESULTS.FAILED },
    { course: 'c-1', courseCode: 'CSEN 202', academicYear: '2025/2026', season: 'spring', attemptType: E.ATTEMPT_TYPES.FIRST_MAKEUP, result: E.ATTEMPT_RESULTS.PASSED },
    { course: 'c-2', courseCode: 'MATH 203', academicYear: '2025/2026', season: 'winter', result: E.ATTEMPT_RESULTS.UNATTENDED },
  ];
  const schedule = { term: 'term-1', credit: { standardAllowance: 30 }, items: [] };
  const flagged = collectScheduleValidationIssues({ schedule, attempts, publishedMandatoryCourseIds: ['c-1', 'c-2'] })
    .filter((entry) => entry.code === E.VALIDATION_ISSUE_CODES.MISSING_MANDATORY_COURSE)
    .map((entry) => String(entry.course));
  assert.deepEqual(flagged, mandatoryCandidates(attempts).map((candidate) => candidate.courseId));
  assert.deepEqual(flagged, ['c-2']);
});

test('approved removals are loaded for the schedule term only, one query at a time', async (t) => {
  let inFlight = 0;
  const filters = {};
  const finder = (name, rows) => (filter) => {
    filters[name] = filter;
    return {
      select() { return this; },
      session() { return this; },
      async lean() {
        inFlight += 1;
        assert.equal(inFlight, 1, 'queries must not run concurrently');
        await new Promise((resolve) => { setImmediate(resolve); });
        inFlight -= 1;
        return rows;
      },
    };
  };
  t.mock.method(CourseAttempt, 'find', finder('attempts', [
    { course: 'c-1', courseCode: 'CSEN 202', academicYear: '2025/2026', season: 'spring', result: E.ATTEMPT_RESULTS.FAILED },
  ]));
  t.mock.method(MandatoryCourseRemovalRequest, 'find', finder('removals', []));
  t.mock.method(CourseOffering, 'find', finder('offerings', [{ course: 'c-1' }]));

  const result = await validateAdvisingSchedule({
    student: 'student-1', term: 'term-2', credit: { standardAllowance: 30 }, items: [],
  });

  assert.equal(filters.removals.term, 'term-2');
  assert.equal(filters.removals['decision.status'], E.DECISION_STATUS.APPROVED);
  assert.equal(result.isComplete, false);
  assert.deepEqual(result.issues.map((entry) => entry.code), [E.VALIDATION_ISSUE_CODES.EMPTY_SCHEDULE, E.VALIDATION_ISSUE_CODES.MISSING_MANDATORY_COURSE]);
});

test('Req 80/81 completeness gate lists blocking issues, skips advisory ones, and needs a live course', () => {
  const liveItem = { state: E.SCHEDULE_ITEM_STATES.ACTIVE };
  const validation = {
    issues: [
      { blocking: true, message: 'CSEN 501 needs a lab slot. Choose one before processing.' },
      { blocking: false, message: 'Preference could not be met.' },
    ],
  };
  assert.deepEqual(
    completenessProblems({ items: [liveItem] }, validation, { emptyMessage: 'Empty.' }),
    ['CSEN 501 needs a lab slot. Choose one before processing.'],
  );
  assert.deepEqual(
    completenessProblems({ items: [{ state: E.SCHEDULE_ITEM_STATES.REVOKED }] }, { issues: [] }, { emptyMessage: 'Empty.' }),
    ['Empty.'],
  );
});

test('Req 79: a draft with no courses fails validation; Req 80/81 keep their own empty-schedule wording', () => {
  const schedule = { term: 'term-1', credit: { standardAllowance: 24, approvedExtraHours: 0 }, items: [] };
  const issues = collectScheduleValidationIssues({ schedule, attempts: [] });
  assert.deepEqual(issues.map((entry) => entry.code), [E.VALIDATION_ISSUE_CODES.EMPTY_SCHEDULE]);
  assert.deepEqual(completenessProblems(schedule, { issues }, { emptyMessage: 'Add courses first.' }), ['Add courses first.']);
});
