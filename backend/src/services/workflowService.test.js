// Run from backend/: node --test src/services/workflowService.test.js   (no database needed)
import test from 'node:test';
import assert from 'node:assert/strict';
import { WorkflowService } from './workflowService.js';
import { Student } from '../models/User.js';

test('Req 40, 50, 52: a submitted slot change moves the advising student to Change Request Pending', async (t) => {
  let call;
  t.mock.method(Student, 'updateOne', async (filter, update) => { call = { filter, update }; });
  const at = new Date('2026-10-10T10:00:00Z');
  await WorkflowService.markSlotChangePending('s1', 't1', at);
  assert.deepEqual(call.filter, { _id: 's1', studentType: 'advising' });
  assert.deepEqual(call.update.$set, {
    'workflow.term': 't1',
    'workflow.status': 'change_request_pending',
    'workflow.blockingStep': 'slot_change_decision',
    'workflow.updatedAt': at,
  });
  // $addToSet keeps other pending types and never duplicates slot_change.
  assert.deepEqual(call.update.$addToSet, { 'workflow.pendingRequestTypes': 'slot_change' });
});

test('an advising student with no workflow is computed as Not Started, waiting on the draft', () => {
  assert.deepEqual(WorkflowService.calculateStatus({ studentType: 'advising', workflow: {} }), {
    status: 'not_started', blockingStep: 'advisor_build_draft',
  });
  assert.deepEqual(WorkflowService.calculateStatus({ studentType: 'advising', workflow: { status: 'draft', blockingStep: 'advisor_build_draft' } }), {
    status: 'draft', blockingStep: 'advisor_build_draft',
  });
});

test('Req 6: a normal student never placed in a group has no status, not "Schedule Assigned"', () => {
  assert.deepEqual(WorkflowService.calculateStatus({ studentType: 'normal', workflow: {} }), { status: null, blockingStep: null });
  assert.deepEqual(WorkflowService.calculateStatus({ studentType: 'normal' }), { status: null, blockingStep: null });
  assert.deepEqual(WorkflowService.calculateStatus({ studentType: 'normal', workflow: { status: 'swap_request_open', blockingStep: 'swap_partner' } }), {
    status: 'swap_request_open', blockingStep: 'swap_partner',
  });
});
