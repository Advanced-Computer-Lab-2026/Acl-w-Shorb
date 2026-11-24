import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  CourseAttempt,
  CourseOffering,
  ExtraHoursRequest,
  MandatoryCourseRemovalRequest,
  Schedule,
  ScheduleActivity,
  SlotChangeRequest,
} from '../models/index.js';
import { WorkflowService } from './workflowService.js';
import { Student, Notification } from '../models/index.js';
import { liveProcessingProblems, processAdvisingSchedule } from './scheduleProcessingService.js';

const termIdForItems = '000000000000000000000083';
const meeting = (day) => ({ day, startMinute: 510, endMinute: 600, room: 'C7.01' });
const section = (id, type, day) => ({ _id: id, type, groupNumber: 1, label: `${type} 1`, meetings: [meeting(day)], capacity: 30, assignedCount: 30 });
const course = { _id: 'course-1', code: 'CSEN 501', contactHours: { lecture: 2, tutorial: 2, lab: 2 }, prerequisites: [] };
const complete = {
  validation: { isComplete: false, issues: [] },
  credit: { standardAllowance: 20, approvedExtraHours: 0 },
  // Full sections (30/30) that include this student's own seat are not over capacity.
  items: [{
    course,
    courseCode: course.code,
    creditHours: 6,
    state: E.SCHEDULE_ITEM_STATES.ACTIVE,
    offering: { _id: 'offering-1', term: termIdForItems, status: E.PUBLICATION_STATUS.PUBLISHED },
    sections: { lecture: section('l1', 'lecture', 'SUN'), tutorial: section('t1', 'tutorial', 'MON'), lab: section('b1', 'lab', 'TUE') },
  }],
};
const emptyFind = () => ({ select() { return this; }, session() { return this; }, lean: async () => [] });

test('Req 81 reports every live processing blocker', () => {
  assert.deepEqual(liveProcessingProblems({
    pendingSlotChange: true,
    pendingApproval: true,
    unresolvedPaymentChoice: true,
  }), [
    'Resolve every pending slot-change request before processing this schedule.',
    'Resolve every required approval before processing this schedule.',
    'The student must settle approved extra hours (choose a payment option, or retry a failed payment) before this schedule can be processed.',
  ]);
});

test('Req 81 records processing and recomputes the workflow in one transaction', async (t) => {
  t.mock.method(Student, 'findById', (id) => ({ session() { return this; }, lean: async () => ({ _id: id?._id || id, studentType: 'advising', accountStatus: 'active' }) }));
  t.mock.method(Notification, 'updateOne', async (filter, update, options) => {
    assert.equal(update.$setOnInsert.type, E.NOTIFICATION_TYPES.SCHEDULE_PROCESSED);
    assert.ok(options.session);
  });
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
    credit: complete.credit,
    validation: complete.validation,
    items: complete.items,
    async save(options) { assert.equal(options.session, session); },
  };
  const scheduleQuery = { populate() { return this; }, then(resolve, reject) { return Promise.resolve(schedule).then(resolve, reject); } };
  // Each exists() resolves only after the previous one has finished; a parallel call fails the test.
  let inFlight = 0;
  const noMatch = {
    session: async (activeSession) => {
      assert.equal(activeSession, session);
      inFlight += 1;
      assert.equal(inFlight, 1, 'transaction queries must not run concurrently');
      await new Promise((resolve) => { setImmediate(resolve); });
      inFlight -= 1;
      return null;
    },
  };
  let activity;
  let recomputed;
  let slotFilter;
  let mandatoryFilter;
  const extraHoursFilters = [];

  t.mock.method(mongoose, 'startSession', async () => session);
  t.mock.method(Schedule, 'findById', () => scheduleQuery);
  t.mock.method(CourseAttempt, 'find', emptyFind);
  t.mock.method(MandatoryCourseRemovalRequest, 'find', emptyFind);
  t.mock.method(CourseOffering, 'find', emptyFind);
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
    advising: { isMember: true },
  });

  assert.equal(schedule.state, E.SCHEDULE_STATES.PROCESSED);
  assert.equal(schedule.validation.isComplete, true, 'processing stores the fresh validation result');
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
  assert.equal(extraHoursFilters[0]['decision.status'], E.DECISION_STATUS.PENDING);
  // R90/R93: failed or cancelled gateway attempts are still unsettled and block processing.
  assert.deepEqual(extraHoursFilters[1]['settlement.status'].$in, [
    E.SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE, E.SETTLEMENT_STATUS.FAILED, E.SETTLEMENT_STATUS.CANCELLED,
  ]);
  assert.equal(extraHoursFilters[1].revokedAt, null);
  assert.equal(response.state, E.SCHEDULE_STATES.PROCESSED);
});

test('Req 11/12: an Advisor removed from the advising system cannot process a schedule', async () => {
  await assert.rejects(
    processAdvisingSchedule('000000000000000000000081', { _id: 'x', role: E.ROLES.ADVISOR, advising: { isMember: false } }),
    (error) => error.status === 403,
  );
});
