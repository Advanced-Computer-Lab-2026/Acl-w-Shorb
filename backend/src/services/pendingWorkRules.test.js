import test from 'node:test';
import assert from 'node:assert/strict';
import { pendingStudentRow, groupPendingRows } from './pendingWorkRules.js';
const student = { _id: 's', studentId: '64-12345', fullName: 'Sara', studentType: 'advising', workflow: { status: 'processed' } };
const row = (facts, type = 'advising') => pendingStudentRow({ ...student, studentType: type }, 'term', facts, new Date('2026-11-10'));

test('dashboard derives not-started, review, processed and reopened states instead of trusting cached status', () => {
  assert.equal(row({}).status, 'not_started');
  assert.equal(row({ schedules: [{ state: 'ready_for_review' }] }).status, 'ready_for_student_review');
  assert.equal(row({ schedules: [{ state: 'processed' }] }).status, 'processed');
  assert.equal(row({ schedules: [{ state: 'draft', lastReopenedAt: new Date() }] }).status, 'reopened');
});
test('pending approvals and payment failures remain actionable; deferral differs from payment', () => {
  assert.equal(row({ removals: [{ _id: 'r', decision: { status: 'pending' } }] }).blockingStep, 'mandatory_removal_decision');
  const extra = { _id: 'x', decision: { status: 'approved' }, settlement: { status: 'failed' } };
  assert.equal(row({ extraHours: [extra] }).status, 'awaiting_payment_choice');
  extra.settlement.status = 'deferred_to_next_installment';
  const deferred = row({ schedules: [{ state: 'ready_for_review' }], extraHours: [extra] });
  assert.equal(deferred.status, 'deferred_to_next_installment');
  assert.equal(deferred.requests.length, 0);
  const awaitingChoice = row({ extraHours: [{ decision: { status: 'approved' }, settlement: { status: 'not_applicable' } }] });
  assert.equal(awaitingChoice.requests[0].status, 'awaiting_payment_choice');
});
test('private plans are hidden while submitted plans and pending exit exams are actionable', () => {
  const result = row({ plans: [{ _id: 'private', status: 'draft' }, { _id: 'submitted', status: 'submitted' }], exitExams: [{ _id: 'exam', decision: { status: 'pending' } }] });
  assert.deepEqual(result.requests.map((r) => r.id), ['exam', 'submitted']);
});
test('normal-student swaps are expired at read time and completed swaps stay visible', () => {
  assert.equal(row({ swaps: [{ requester: 's', status: 'open', expiresAt: '2026-11-01' }] }, 'normal').status, 'swap_expired');
  const completed = row({ swaps: [{ requester: 'other', completedBy: 's', status: 'completed', completedAt: '2026-11-09' }] }, 'normal');
  assert.equal(completed.status, 'swap_completed');
  assert.equal(completed.swaps[0].role, 'completer');
});
test('request grouping counts each student once per type, including students with no requests', () => {
  const rows = [row({ slotChanges: [{ _id: 'a', status: 'pending' }, { _id: 'b', status: 'pending' }] }), row({})];
  const groups = groupPendingRows(rows, 'requestType');
  assert.deepEqual(groups.find((g) => g.key === 'slot_change'), { key: 'slot_change', label: 'slot_change', students: 1, requests: 2 });
  assert.equal(groups.find((g) => g.key === 'none').students, 1);
});
