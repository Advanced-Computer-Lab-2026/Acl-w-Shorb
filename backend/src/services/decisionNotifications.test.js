import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { GraduationPlan, Notification, Schedule, SlotChangeRequest, Student } from '../models/index.js';
import { decidePlan } from './graduationPlanReviewService.js';
import { rejectSlotChange } from './slotChangeDecisionService.js';
import { WorkflowService } from './workflowService.js';

const studentId = '000000000000000000000001';
const advisorId = '000000000000000000000002';
const entityId = '000000000000000000000003';
const coordinator = { _id: '000000000000000000000004', role: 'coordinator', fullName: 'Coordinator' };
const student = { _id: studentId, studentType: 'advising', accountStatus: 'active', fullName: 'Student', studentId: '64-12345' };
const query = (value) => ({ populate() { return this; }, session() { return this; }, lean: async () => value,
  then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); } });

function setup(t) {
  const session = { withTransaction: async (work) => work(), endSession: async () => {} };
  t.mock.method(mongoose, 'startSession', async () => session);
  t.mock.method(Student, 'findById', () => query(student));
  const rows = new Map();
  t.mock.method(Notification, 'updateOne', async (filter, update, options) => {
    assert.equal(options.session, session);
    if (!rows.has(filter.dedupeKey)) rows.set(filter.dedupeKey, update.$setOnInsert);
  });
  return { session, rows };
}

test('graduation rejection and subsequent acceptance each notify the student and creating Advisor', async (t) => {
  const { session, rows } = setup(t);
  let historyLength = 2;
  t.mock.method(GraduationPlan, 'findOneAndUpdate', async (filter, update, options) => {
    assert.equal(filter.status, 'submitted');
    assert.equal(options.session, session);
    const saved = { _id: entityId, student: studentId, studentSnapshot: student, createdBy: { user: advisorId },
      terms: [], status: update.$set.status, decision: { status: update.$set['decision.status'] },
      history: Array.from({ length: historyLength }, () => ({})) };
    saved.toObject = () => saved;
    return saved;
  });
  const flags = t.mock.method(Student, 'updateOne', async () => {});
  await decidePlan(coordinator, entityId, { decision: 'rejected', note: 'Revise the Spring courses.' });
  const rejected = [...rows.values()].find((row) => row.recipient === studentId);
  assert.match(rejected.message, /rejected.*Revise the Spring courses/);
  assert.equal(rejected.link, null, 'private drafts are not linked to students');
  assert.equal(flags.mock.callCount(), 0);
  historyLength = 4;
  await decidePlan(coordinator, entityId, { decision: 'approved', note: 'The revised plan is valid.' });
  assert.equal(rows.size, 4, 'a resubmitted plan produces a distinct decision for each recipient');
  const accepted = [...rows.values()].find((row) => row.recipient === studentId && row.link);
  assert.equal(accepted.link, '/student/graduation-plan');
  assert.match(accepted.message, /accepted.*revised plan is valid/);
  assert.equal(flags.mock.callCount(), 1);
  assert.ok([...rows.values()].filter((row) => row.recipient === advisorId).every((row) => row.link === `/advisor/graduation-plans/${entityId}`));
});

test('slot rejection uses a single deduplicated student notification within the decision transaction', async (t) => {
  const { session, rows } = setup(t);
  t.mock.method(SlotChangeRequest, 'findById', () => query({ _id: entityId, student, schedule: entityId,
    term: entityId, status: 'pending', componentType: 'tutorial', courseCode: 'CSEN 701' }));
  t.mock.method(Schedule, 'findById', () => query(null));
  t.mock.method(SlotChangeRequest, 'updateOne', async (filter, update, options) => {
    assert.equal(filter.status, 'pending'); assert.equal(options.session, session); return { modifiedCount: 1 };
  });
  t.mock.method(WorkflowService, 'recomputeForTerm', async () => {});
  await rejectSlotChange(entityId, coordinator, { responseNote: 'No suitable alternative.' });
  await rejectSlotChange(entityId, coordinator, { responseNote: 'No suitable alternative.' });
  assert.equal(rows.size, 1, 'replaying the same notification cannot create a duplicate');
  const [note] = rows.values();
  assert.equal(note.recipient, studentId);
  assert.equal(note.type, 'slot_change_decided');
  assert.match(note.message, /CSEN 701.*rejected.*No suitable alternative/);
  assert.equal(note.link, '/student/slot-changes/new?tab=history');
  assert.equal(note.email, undefined, 'these decisions remain in-app only');
});

test('an already decided slot request emits no notification', async (t) => {
  const { rows } = setup(t);
  t.mock.method(SlotChangeRequest, 'findById', () => query({ _id: entityId, student, status: 'approved' }));
  t.mock.method(Schedule, 'findById', () => query(null));
  await assert.rejects(rejectSlotChange(entityId, coordinator), { status: 409 });
  assert.equal(rows.size, 0);
});
