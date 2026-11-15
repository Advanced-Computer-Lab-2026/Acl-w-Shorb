// Run from backend/: node --test src/services/advisingCourseEligibilityService.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  AcademicTerm,
  CourseAttempt,
  CourseOffering,
  MandatoryCourseRemovalRequest,
  Schedule,
  Student,
} from '../models/index.js';
import { latestCourseAttemptResults } from './courseHistoryService.js';
import { eligibleCoursesForSchedule, getEligibleAdvisingCourses } from './advisingCourseEligibilityService.js';

const id = (character) => character.repeat(24);
const student = { major: E.MAJORS.CS, currentSemester: 5 };
const term = { _id: id('f'), name: 'Winter 2026/2027', season: E.SEASONS.WINTER };

function course(code, extra = {}) {
  return {
    _id: id(code[0]),
    code,
    name: `${code} Course`,
    creditHours: 4,
    courseType: E.COURSE_TYPES.CORE,
    placements: [{ major: E.MAJORS.CS, semester: 5 }],
    offeringSeasons: [E.SEASONS.WINTER],
    prerequisites: [],
    isArchived: false,
    isBachelorProject: false,
    ...extra,
  };
}

function offering(courseDoc, extra = {}) {
  return {
    course: courseDoc,
    status: E.PUBLICATION_STATUS.PUBLISHED,
    eligibleGroups: [{ major: E.MAJORS.CS, semester: 5 }],
    ...extra,
  };
}

function attempt(courseId, result, academicYear) {
  return {
    course: courseId,
    academicYear,
    season: E.SEASONS.WINTER,
    semesterNumber: 5,
    attemptType: E.ATTEMPT_TYPES.REGULAR,
    result,
  };
}

function query(result) {
  return {
    select() { return this; },
    populate() { return this; },
    lean: async () => result,
  };
}

test('uses the latest transcript outcome for completion, repetition, and in-progress status', () => {
  const outcomes = latestCourseAttemptResults([
    attempt(id('a'), E.ATTEMPT_RESULTS.FAILED, '2023/2024'),
    attempt(id('a'), E.ATTEMPT_RESULTS.PASSED, '2024/2025'),
    attempt(id('b'), E.ATTEMPT_RESULTS.PASSED, '2023/2024'),
    attempt(id('b'), E.ATTEMPT_RESULTS.UNATTENDED, '2024/2025'),
    attempt(id('c'), E.ATTEMPT_RESULTS.IN_PROGRESS, '2025/2026'),
  ]);

  assert.equal(outcomes.get(id('a')), E.ATTEMPT_RESULTS.PASSED);
  assert.equal(outcomes.get(id('b')), E.ATTEMPT_RESULTS.UNATTENDED);
  assert.equal(outcomes.get(id('c')), E.ATTEMPT_RESULTS.IN_PROGRESS);
});

test('lists only published, in-season courses within semester progression with met prerequisites', () => {
  const prerequisite = course('CSEN 100', { _id: id('1') });
  const ready = course('CSEN 501', { _id: id('2'), prerequisites: [prerequisite] });
  const completed = course('CSEN 502', { _id: id('3') });
  const unmet = course('CSEN 503', { _id: id('4'), prerequisites: [id('5')] });
  const wrongSeason = course('CSEN 504', { _id: id('6'), offeringSeasons: [E.SEASONS.SPRING] });
  const future = course('CSEN 705', { _id: id('7'), placements: [{ major: E.MAJORS.CS, semester: 7 }] });
  const wrongGroup = course('CSEN 505', { _id: id('8') });
  const unpublished = course('CSEN 506', { _id: id('9') });
  const inProgress = course('CSEN 507', { _id: id('b') });
  const mandatory = course('CSEN 508', { _id: id('c') });
  const approvedRemoval = course('CSEN 509', { _id: id('d') });
  const selected = course('CSEN 510', { _id: id('e') });
  const archived = course('CSEN 511', { _id: id('f'), isArchived: true });
  const project = course('CSEN 512', { _id: id('0'), isBachelorProject: true });
  const courses = [
    ready, completed, unmet, wrongSeason, future, wrongGroup, unpublished,
    inProgress, mandatory, approvedRemoval, selected, archived, project,
  ];
  const offerings = courses.map((item) => offering(item));
  offerings[courses.indexOf(wrongGroup)].eligibleGroups = [{ major: E.MAJORS.DMET, semester: 5 }];
  offerings[courses.indexOf(unpublished)].status = E.PUBLICATION_STATUS.DRAFT;

  const result = eligibleCoursesForSchedule({
    student,
    term,
    offerings,
    attempts: [
      attempt(id('1'), E.ATTEMPT_RESULTS.PASSED, '2024/2025'),
      attempt(id('3'), E.ATTEMPT_RESULTS.PASSED, '2024/2025'),
      attempt(id('b'), E.ATTEMPT_RESULTS.IN_PROGRESS, '2025/2026'),
      attempt(id('c'), E.ATTEMPT_RESULTS.FAILED, '2024/2025'),
      attempt(id('d'), E.ATTEMPT_RESULTS.FAILED, '2024/2025'),
    ],
    approvedRemovalCourseIds: [id('d')],
    scheduleItems: [{ course: id('e'), state: E.SCHEDULE_ITEM_STATES.ACTIVE }],
  });

  assert.deepEqual(result.map((item) => item.code), ['CSEN 501', 'CSEN 509']);
  assert.deepEqual(result[0].prerequisites, [{ code: 'CSEN 100', name: 'CSEN 100 Course' }]);
});

function setupService(t, { studentType = E.STUDENT_TYPES.ADVISING, scheduleState = E.SCHEDULE_STATES.DRAFT } = {}) {
  const studentId = new mongoose.Types.ObjectId();
  const scheduleId = new mongoose.Types.ObjectId();
  const termId = new mongoose.Types.ObjectId();
  const studentDoc = { _id: studentId, studentType, major: E.MAJORS.CS, currentSemester: 5 };
  const scheduleDoc = {
    term: termId,
    kind: E.SCHEDULE_KINDS.ADVISING,
    state: scheduleState,
    items: [],
  };
  const termDoc = { _id: termId, name: term.name, season: term.season };

  t.mock.method(Student, 'findById', () => query(studentDoc));
  t.mock.method(Schedule, 'findOne', () => query(scheduleDoc));
  t.mock.method(AcademicTerm, 'findById', () => query(termDoc));
  t.mock.method(CourseAttempt, 'find', () => query([]));
  t.mock.method(CourseOffering, 'find', () => query([]));
  t.mock.method(MandatoryCourseRemovalRequest, 'distinct', async () => []);
  return { studentId, scheduleId, termId };
}

test('loads eligible courses only for this student’s active advising draft', async (t) => {
  const { studentId, scheduleId, termId } = setupService(t);

  const result = await getEligibleAdvisingCourses(String(studentId), String(scheduleId));

  assert.deepEqual(result, {
    term: { id: String(termId), name: term.name, season: term.season },
    courses: [],
  });
  const scheduleFilter = Schedule.findOne.mock.calls[0].arguments[0];
  assert.equal(String(scheduleFilter._id), String(scheduleId));
  assert.equal(String(scheduleFilter.student), String(studentId));
  assert.equal(CourseOffering.find.mock.calls[0].arguments[0].status, E.PUBLICATION_STATUS.PUBLISHED);
  assert.deepEqual(CourseOffering.find.mock.calls[0].arguments[0].eligibleGroups.$elemMatch, {
    major: { $in: ['ALL', E.MAJORS.CS] },
    semester: 5,
  });
});

test('rejects non-advising students and non-draft schedules', async (t) => {
  const normalStudent = setupService(t, { studentType: E.STUDENT_TYPES.NORMAL });
  await assert.rejects(
    getEligibleAdvisingCourses(String(normalStudent.studentId), String(normalStudent.scheduleId)),
    (error) => error.status === 403,
  );
  assert.equal(Schedule.findOne.mock.calls.length, 0);

  const finalized = setupService(t, { scheduleState: E.SCHEDULE_STATES.PROCESSED });
  await assert.rejects(
    getEligibleAdvisingCourses(String(finalized.studentId), String(finalized.scheduleId)),
    (error) => error.status === 409,
  );
});
