import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  ExtraHoursRequest,
  MandatoryCourseRemovalRequest,
  Schedule,
  ScheduleActivity,
  SlotChangeRequest,
} from '../models/index.js';
import { WorkflowService } from './workflowService.js';
import {
  liveProcessingProblems,
  processAdvisingSchedule,
  processingProblems,
} from './scheduleProcessingService.js';

const course = { code: 'CSEN 501', requiredComponents: ['lecture', 'tutorial', 'lab'] };
const complete = {
  validation: { checkedAt: new Date(), isComplete: true, issues: [] },
  items: [{ course, courseCode: course.code, state: E.SCHEDULE_ITEM_STATES.ACTIVE, sections: { lecture: 'l1', tutorial: 't1', lab: 'b1' } }],
};

test('Req 81 accepts a complete schedule with a clean validation result', () => {
  assert.deepEqual(processingProblems(complete), []);
});

test('Req 81 requires validation, completion, and every required component', () => {
  const problems = processingProblems({
    ...complete,
    validation: { isComplete: false, issues: [] },
    items: [{ ...complete.items[0], sections: { lecture: 'l1', tutorial: null, lab: 'b1' } }],
  });
  assert.match(problems.join(' '), /Validate the schedule/);
  assert.match(problems.join(' '), /required tutorial slot/);
});

test('Req 81 reports every live processing blocker', () => {
  assert.deepEqual(liveProcessingProblems({
    pendingSlotChange: true,
    pendingApproval: true,
    unresolvedPaymentChoice: true,
  }), [
    'Resolve every pending slot-change request before processing this schedule.',
    'Resolve every required approval before processing this schedule.',
    'The student must choose how to settle approved extra hours before this schedule can be processed.',
  ]);
});

test('Req 81 records processing and recomputes the workflow in one transaction', async (t) => {
  const scheduleId = '000000000000000000000081';
  const studentId = '000000000000000000000082';
  const termId = '000000000000000000000083';
  const actorId = '000000000000000000000084';
  const session = { async withTransaction(callback) { await callback(); }, async endSession() {} };
  const schedule = {
    _id: scheduleId,
    student: { _id: studentId, fullName: 'Advising Student', studentType: E.STUDENT_TYPES.ADVISING },
    studentId: '64-1000',
    term: termId,
    kind: E.SCHEDULE_KINDS.ADVISING,
    state: E.SCHEDULE_STATES.READY_FOR_REVIEW,
    revision: 1,
    validation: complete.validation,
    items: complete.items,
    async save(options) { assert.equal(options.session, session); },
  };
  const scheduleQuery = { populate() { return this; }, then(resolve, reject) { return Promise.resolve(schedule).then(resolve, reject); } };
  const noMatch = { session: async (activeSession) => { assert.equal(activeSession, session); return null; } };
  let activity;
  let recomputed;
  let slotFilter;
  let mandatoryFilter;
  const extraHoursFilters = [];

  t.mock.method(mongoose, 'startSession', async () => session);
  t.mock.method(Schedule, 'findById', () => scheduleQuery);
  t.mock.method(SlotChangeRequest, 'exists', (filter) => { slotFilter = filter; return noMatch; });
  t.mock.method(MandatoryCourseRemovalRequest, 'exists', (filter) => { mandatoryFilter = filter; return noMatch; });
  t.mock.method(ExtraHoursRequest, 'exists', (filter) => { extraHoursFilters.push(filter); return noMatch; });
  t.mock.method(ScheduleActivity, 'create', async (documents, options) => {
    activity = documents[0];
    assert.equal(options.session, session);
  });
  t.mock.method(WorkflowService, 'recomputeForTerm', async (students, term, activeSession) => {
    recomputed = { students, term, activeSession };
  });

  const response = await processAdvisingSchedule(scheduleId, {
    _id: actorId,
    fullName: 'Omar Advisor',
    email: 'omar.advisor@guc.edu.eg',
    role: E.ROLES.ADVISOR,
  });

  assert.equal(schedule.state, E.SCHEDULE_STATES.PROCESSED);
  assert.ok(schedule.processedAt instanceof Date);
  assert.equal(activity.action, E.SCHEDULE_ACTIVITY_ACTIONS.PROCESSED);
  assert.equal(String(activity.student), studentId);
  assert.deepEqual(recomputed, { students: [studentId], term: termId, activeSession: session });
  assert.deepEqual(slotFilter, { schedule: scheduleId, status: E.SLOT_CHANGE_STATUS.PENDING });
  assert.deepEqual(mandatoryFilter, {
    student: studentId,
    term: termId,
    'decision.status': E.DECISION_STATUS.PENDING,
  });
  assert.deepEqual(extraHoursFilters.map((filter) => Object.keys(filter)[2]), ['decision.status', 'settlement.status']);
  assert.equal(response.state, E.SCHEDULE_STATES.PROCESSED);
});
