// Run from backend/: node --test src/services/workflowService.test.js   (no database needed)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../constants/index.js';
import { deriveWorkflow } from './workflowService.js';

const TERM = 'term-1';
const normal = { _id: 'n1', studentType: E.STUDENT_TYPES.NORMAL };
const advising = { _id: 'a1', studentType: E.STUDENT_TYPES.ADVISING };
const schedule = (state, extra = {}) => ({ state, ...extra });
const statusOf = (student, data) => {
  const w = deriveWorkflow(student, TERM, data);
  return [w.status, w.blockingStep, w.pendingRequestTypes.join(',')].join('|');
};

test('normal students: schedule, swaps, or nothing yet', () => {
  assert.equal(statusOf(normal, {}), '||');
  assert.equal(statusOf(normal, { schedule: schedule(E.SCHEDULE_STATES.PROCESSED) }), 'schedule_assigned||');
  const open = { requester: 'n1', status: E.SWAP_STATUS.OPEN, createdAt: '2026-10-01' };
  assert.equal(statusOf(normal, { schedule: schedule('processed'), swaps: [open] }), 'swap_request_open|swap_partner|swap');
  const withdrawn = { requester: 'n1', status: E.SWAP_STATUS.WITHDRAWN, withdrawnAt: '2026-10-02' };
  const completed = { requester: 'x', completedBy: 'n1', status: E.SWAP_STATUS.COMPLETED, completedAt: '2026-10-03' };
  assert.equal(statusOf(normal, { schedule: schedule('processed'), swaps: [withdrawn, completed] }), 'swap_completed||');
  assert.equal(statusOf(normal, { schedule: schedule('processed'), swaps: [withdrawn] }), 'swap_withdrawn||');
});

test('advising students: not started, draft, reopened, review, change pending, processed', () => {
  assert.equal(statusOf(advising, {}), 'not_started|advisor_build_draft|');
  assert.equal(statusOf(advising, { schedule: schedule(E.SCHEDULE_STATES.DRAFT) }), 'draft|advisor_build_draft|');
  assert.equal(statusOf(advising, { schedule: schedule('draft', { lastReopenedAt: new Date() }) }), 'reopened|advisor_build_draft|');
  assert.equal(statusOf(advising, { schedule: schedule(E.SCHEDULE_STATES.READY_FOR_REVIEW) }), 'ready_for_student_review|student_review|');
  assert.equal(statusOf(advising, { schedule: schedule('ready_for_review'), pendingSlotChange: true }), 'change_request_pending|slot_change_decision|slot_change');
  assert.equal(statusOf(advising, { schedule: schedule(E.SCHEDULE_STATES.PROCESSED) }), 'processed||');
});

test('the workflow is stamped with the term and time', () => {
  const now = new Date('2026-10-10T10:00:00Z');
  const w = deriveWorkflow(advising, TERM, {}, now);
  assert.equal(w.term, TERM);
  assert.equal(w.updatedAt, now);
});
