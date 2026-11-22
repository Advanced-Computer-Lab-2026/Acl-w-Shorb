import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  CourseAttempt, CourseOffering, MandatoryCourseRemovalRequest, Schedule, ScheduleActivity,
} from '../models/index.js';
import { WorkflowService } from './workflowService.js';
import { markReadyForStudentReview } from './scheduleReadinessService.js';
import { Student, Notification } from '../models/index.js';

const scheduleId = '000000000000000000000080';
const studentId = '000000000000000000000081';
const termId = '000000000000000000000082';
const advisor = {
  _id: '000000000000000000000083',
  fullName: 'Omar Advisor',
  email: 'omar.advisor@guc.edu.eg',
  role: E.ROLES.ADVISOR,
  advising: { isMember: true },
};

const meeting = (day, startMinute) => ({ day, startMinute, endMinute: startMinute + 90, room: 'C7.01' });
const section = (id, type, day, startMinute) => ({
  _id: id, type, groupNumber: 1, label: `${type} 1`, meetings: [meeting(day, startMinute)], capacity: 30, assignedCount: 1,
});
const fullCourse = { _id: 'course-1', code: 'CSEN 501', contactHours: { lecture: 2, tutorial: 2, lab: 2 }, prerequisites: [] };
const completeItem = () => ({
  course: fullCourse,
  courseCode: fullCourse.code,
  creditHours: 6,
  state: E.SCHEDULE_ITEM_STATES.ACTIVE,
  offering: { _id: 'offering-1', term: termId, status: E.PUBLICATION_STATUS.PUBLISHED },
  sections: {
    lecture: section('l1', 'lecture', 'SUN', 510),
    tutorial: section('t1', 'tutorial', 'MON', 510),
    lab: section('b1', 'lab', 'TUE', 510),
  },
});

/** Mocks the database around markReadyForStudentReview and returns what it recorded. */
function setUp(t, scheduleOverrides = {}) {
  t.mock.method(Student, 'findById', () => ({ session() { return this; }, lean: async () => ({ _id: studentId, studentType: 'advising', accountStatus: 'active' }) }));
  t.mock.method(Notification, 'updateOne', async (filter, update, options) => {
    assert.equal(update.$setOnInsert.recipient, studentId);
    assert.equal(update.$setOnInsert.type, E.NOTIFICATION_TYPES.SCHEDULE_READY_FOR_REVIEW);
    assert.ok(options.session);
  });
  const session = { async withTransaction(callback) { await callback(); }, async endSession() {} };
  const recorded = { session };
  const schedule = {
    _id: scheduleId,
    student: { _id: studentId, fullName: 'Advising Student', studentType: E.STUDENT_TYPES.ADVISING },
    studentId: '64-1000',
    term: termId,
    kind: E.SCHEDULE_KINDS.ADVISING,
    state: E.SCHEDULE_STATES.DRAFT,
    revision: 1,
    credit: { standardAllowance: 20, approvedExtraHours: 0 },
    validation: { isComplete: false, issues: [] },
    items: [completeItem()],
    async save(options) { assert.equal(options.session, session); recorded.saved = true; },
    ...scheduleOverrides,
  };
  recorded.schedule = schedule;
  const scheduleQuery = {
    populate() { return this; },
    then(resolve, reject) { return Promise.resolve(schedule).then(resolve, reject); },
  };
  const emptyFind = () => ({ select() { return this; }, session() { return this; }, lean: async () => [] });

  t.mock.method(mongoose, 'startSession', async () => session);
  t.mock.method(Schedule, 'findById', () => scheduleQuery);
  t.mock.method(CourseAttempt, 'find', emptyFind);
  t.mock.method(MandatoryCourseRemovalRequest, 'find', emptyFind);
  t.mock.method(CourseOffering, 'find', emptyFind);
  t.mock.method(ScheduleActivity, 'create', async (documents, options) => {
    recorded.activity = documents[0];
    assert.equal(options.session, session);
  });
  t.mock.method(WorkflowService, 'recomputeForTerm', async (students, term, activeSession) => {
    recorded.recomputed = { students, term, activeSession };
  });
  return recorded;
}

test('Req 80 validates afresh, then records the transition, activity and workflow together', async (t) => {
  // The stored result says "not complete" (e.g. reset by a reopen, Req 82); the fresh one decides.
  const recorded = setUp(t);
  const response = await markReadyForStudentReview(scheduleId, advisor);

  assert.equal(recorded.schedule.state, E.SCHEDULE_STATES.READY_FOR_REVIEW);
  assert.ok(recorded.schedule.readyForReviewAt instanceof Date);
  assert.equal(recorded.schedule.validation.isComplete, true, 'the fresh result is stored on the schedule');
  assert.ok(recorded.schedule.validation.checkedAt instanceof Date);
  assert.equal(recorded.activity.action, E.SCHEDULE_ACTIVITY_ACTIONS.READY_FOR_REVIEW);
  assert.equal(String(recorded.activity.student), studentId);
  assert.deepEqual(recorded.recomputed, { students: [studentId], term: termId, activeSession: recorded.session });
  assert.equal(response.state, E.SCHEDULE_STATES.READY_FOR_REVIEW);
});

test('Req 80 ignores a stale "complete" result and lists the live problems', async (t) => {
  const item = completeItem();
  item.sections.lab = null;
  const recorded = setUp(t, {
    validation: { checkedAt: new Date(), isComplete: true, issues: [] },
    items: [item],
  });

  await assert.rejects(markReadyForStudentReview(scheduleId, advisor), (error) => {
    assert.equal(error.status, 409);
    assert.match(error.details.join(' '), /CSEN 501 needs a lab slot/);
    return true;
  });
  assert.equal(recorded.schedule.state, E.SCHEDULE_STATES.DRAFT);
  assert.equal(recorded.saved, undefined);
});

test('Req 80 refuses a schedule with no live courses', async (t) => {
  setUp(t, { items: [{ ...completeItem(), state: E.SCHEDULE_ITEM_STATES.REVOKED }] });
  await assert.rejects(markReadyForStudentReview(scheduleId, advisor), (error) => {
    assert.equal(error.status, 409);
    assert.deepEqual(error.details, ['Assign the required courses before marking this schedule ready.']);
    return true;
  });
});

test('Req 11/12: an Advisor removed from the advising system cannot mark a schedule ready', async (t) => {
  const recorded = setUp(t);
  await assert.rejects(
    markReadyForStudentReview(scheduleId, { ...advisor, advising: { isMember: false } }),
    (error) => error.status === 403,
  );
  assert.equal(recorded.schedule.state, E.SCHEDULE_STATES.DRAFT);
});
