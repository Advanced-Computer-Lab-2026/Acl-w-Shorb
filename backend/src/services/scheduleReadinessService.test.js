import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { Schedule, ScheduleActivity } from '../models/index.js';
import { WorkflowService } from './workflowService.js';
import { markReadyForStudentReview, readinessProblems } from './scheduleReadinessService.js';

const course = { code: 'CSEN 501', requiredComponents: ['lecture', 'tutorial', 'lab'] };
const complete = {
  validation: { checkedAt: new Date(), isComplete: true, issues: [] },
  items: [{ course, courseCode: course.code, state: E.SCHEDULE_ITEM_STATES.ACTIVE, sections: { lecture: 'l1', tutorial: 't1', lab: 'b1' } }],
};

test('Req 80 accepts a completed schedule with a clean validation result', () => {
  assert.deepEqual(readinessProblems(complete), []);
});

test('Req 80 requires a current completion result and every required component', () => {
  const problems = readinessProblems({
    ...complete,
    validation: { isComplete: false, issues: [] },
    items: [{ ...complete.items[0], sections: { lecture: 'l1', tutorial: null, lab: 'b1' } }],
  });
  assert.match(problems.join(' '), /Validate the schedule/);
  assert.match(problems.join(' '), /required tutorial slot/);
});

test('Req 80 returns all blocking validation messages and ignores advisory issues', () => {
  const problems = readinessProblems({
    ...complete,
    validation: {
      checkedAt: new Date(),
      isComplete: false,
      issues: [
        { blocking: true, message: 'Mandatory course MATH 501 is missing.' },
        { blocking: false, message: 'Preference could not be met.' },
      ],
    },
  });
  assert.deepEqual(problems, ['Mandatory course MATH 501 is missing.']);
});

test('Req 80 does not count revoked items as assigned courses', () => {
  const problems = readinessProblems({
    ...complete,
    items: [{ ...complete.items[0], state: E.SCHEDULE_ITEM_STATES.REVOKED }],
  });
  assert.deepEqual(problems, ['Assign the required courses before marking this schedule ready.']);
});

test('Req 80 records the transition, activity, and derived workflow together', async (t) => {
  const scheduleId = '000000000000000000000080';
  const studentId = '000000000000000000000081';
  const termId = '000000000000000000000082';
  const actorId = '000000000000000000000083';
  const session = {
    async withTransaction(callback) { await callback(); },
    async endSession() {},
  };
  const schedule = {
    _id: scheduleId,
    student: { _id: studentId, fullName: 'Advising Student', studentType: E.STUDENT_TYPES.ADVISING },
    studentId: '64-1000',
    term: termId,
    kind: E.SCHEDULE_KINDS.ADVISING,
    state: E.SCHEDULE_STATES.DRAFT,
    revision: 1,
    validation: complete.validation,
    items: complete.items,
    async save(options) { assert.equal(options.session, session); },
  };
  const query = {
    populate() { return this; },
    then(resolve, reject) { return Promise.resolve(schedule).then(resolve, reject); },
  };
  let activity;
  let recomputed;

  t.mock.method(mongoose, 'startSession', async () => session);
  t.mock.method(Schedule, 'findById', (id, projection, options) => {
    assert.equal(id, scheduleId);
    assert.equal(projection, null);
    assert.equal(options.session, session);
    return query;
  });
  t.mock.method(ScheduleActivity, 'create', async (documents, options) => {
    activity = documents[0];
    assert.equal(options.session, session);
  });
  t.mock.method(WorkflowService, 'recomputeForTerm', async (students, term, activeSession) => {
    recomputed = { students, term, activeSession };
  });

  const response = await markReadyForStudentReview(scheduleId, {
    _id: actorId,
    fullName: 'Omar Advisor',
    email: 'omar.advisor@guc.edu.eg',
    role: E.ROLES.ADVISOR,
  });

  assert.equal(schedule.state, E.SCHEDULE_STATES.READY_FOR_REVIEW);
  assert.ok(schedule.readyForReviewAt instanceof Date);
  assert.equal(activity.action, E.SCHEDULE_ACTIVITY_ACTIONS.READY_FOR_REVIEW);
  assert.equal(String(activity.student), studentId);
  assert.deepEqual(recomputed, { students: [studentId], term: termId, activeSession: session });
  assert.equal(response.state, E.SCHEDULE_STATES.READY_FOR_REVIEW);
});
