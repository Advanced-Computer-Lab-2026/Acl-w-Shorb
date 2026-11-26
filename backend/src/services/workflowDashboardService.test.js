import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AcademicTerm, CourseAttempt, ExitExamRequest, ExtraHoursRequest, GraduationPlan,
  MandatoryCourseRemovalRequest, Schedule, SlotChangeRequest, Student, SwapRequest,
} from '../models/index.js';
import { buildWorkflowDashboard, dashboardRequestContext } from './workflowDashboardService.js';

function query(value) {
  return {
    select() { return this; },
    populate() { return this; },
    session() { return this; },
    async lean() { return value; },
    then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
  };
}

test('pending slot changes take priority over approvals and unresolved settlements', () => {
  const context = dashboardRequestContext('s', {
    slotChanges: [{ student: 's', schedule: 'schedule', status: 'pending' }],
    mandatoryRemovals: [],
    extraHours: [
      { student: 's', decision: { status: 'pending' } },
      { student: 's', decision: { status: 'approved' }, settlement: { status: 'failed' } },
    ],
    exitExams: [{ student: 's', decision: { status: 'pending' } }],
    graduationPlans: [{ student: 's', status: 'submitted' }],
  }, 'schedule');
  assert.equal(context.blockingStep, 'slot_change_decision');
  assert.deepEqual(context.requests.map(({ type, awaitingRole }) => [type, awaitingRole]), [
    ['slot_change', 'advisor_or_coordinator'],
    ['extra_hours', 'coordinator'],
    ['exit_exam', 'coordinator'],
    ['graduation_plan', 'coordinator'],
    ['extra_hours', 'student'],
  ]);
});

test('dashboard shows swap participants, completed settlements, and live processing readiness', async (t) => {
  const students = [
    { _id: 'requester', studentType: 'normal' },
    { _id: 'partner', studentType: 'normal' },
    { _id: 'processed', studentType: 'advising', assignedAdvisor: { _id: 'advisor' } },
    { _id: 'ready', studentType: 'advising' },
    { _id: 'blocked', studentType: 'advising' },
    { _id: 'new', studentType: 'advising' },
    { _id: 'expired', studentType: 'normal' },
  ];
  const ready = {
    _id: 'ready-schedule', student: 'ready', term: 'term', state: 'ready_for_review',
    credit: { standardAllowance: 18 },
    items: [{ course: { _id: 'course' }, offering: { status: 'published', term: 'term' }, state: 'assigned' }],
  };
  const blocked = { ...ready, _id: 'blocked-schedule', student: 'blocked', items: [] };
  const processed = { _id: 'processed-schedule', student: 'processed', state: 'processed' };
  const assigned = { _id: 'assigned-schedule', student: 'requester', state: 'processed' };
  t.mock.method(AcademicTerm, 'findOne', () => query({ _id: 'term' }));
  t.mock.method(Student, 'find', () => query(students));
  t.mock.method(Schedule, 'find', (filter) => query(filter._id ? [ready, blocked] : [processed, ready, blocked, assigned]));
  t.mock.method(SwapRequest, 'find', () => query([
    { _id: 'new-swap', requester: 'requester', status: 'open' },
    { _id: 'old-swap', requester: 'requester', completedBy: 'partner', status: 'completed' },
    { _id: 'expired-swap', requester: 'expired', status: 'open', expiresAt: new Date('2000-01-01') },
  ]));
  t.mock.method(CourseAttempt, 'find', () => query([]));
  for (const Model of [MandatoryCourseRemovalRequest, SlotChangeRequest, GraduationPlan]) {
    t.mock.method(Model, 'find', () => query([]));
  }
  t.mock.method(ExtraHoursRequest, 'find', () => query([
    { student: 'processed', decision: { status: 'approved' }, settlement: { status: 'paid' } },
    { student: 'ready', decision: { status: 'approved' }, settlement: { status: 'deferred_to_next_installment' } },
  ]));
  t.mock.method(ExitExamRequest, 'find', () => query([{ student: 'processed', decision: { status: 'pending' } }]));

  const dashboard = await buildWorkflowDashboard();
  const [requester, partner, processedRow, readyRow, blockedRow, newRow, expiredRow] = dashboard.data;
  assert.equal(dashboard.count, students.length);
  assert.equal(requester.hasSchedule, true);
  assert.equal(expiredRow.hasSchedule, false);
  assert.deepEqual(requester.requests.map((request) => request.status), ['open', 'completed']);
  assert.equal(requester.requestsAwaitingAction[0].awaitingRole, 'swap_partner');
  assert.equal(partner.requests[0].status, 'completed');
  assert.equal(partner.requestsAwaitingAction.length, 0);
  assert.deepEqual(dashboard.grouped.byRequestType.swap, [requester, partner]);
  assert.deepEqual(dashboard.grouped.byAdvisor.advisor, [processedRow]);
  assert.equal(dashboard.grouped.byStudentType.advising.length, 4);
  assert.equal(processedRow.workflowStatus, 'processed');
  assert.equal(processedRow.blockingStep, null);
  assert.deepEqual(processedRow.requests.map((request) => request.status), ['pending', 'paid']);
  assert.equal(readyRow.workflowStatus, 'ready_for_student_review');
  assert.equal(readyRow.requests[0].status, 'deferred_to_next_installment');
  assert.deepEqual(readyRow.processingReadiness, { ready: true, problems: [] });
  assert.equal(blockedRow.processingReadiness.ready, false);
  assert.match(blockedRow.processingReadiness.problems[0], /Assign the required courses/);
  assert.equal(newRow.workflowStatus, 'not_started');
  assert.equal(expiredRow.workflowStatus, 'swap_expired');
  assert.equal(expiredRow.requestsAwaitingAction.length, 0);
});
