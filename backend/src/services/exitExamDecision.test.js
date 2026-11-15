// Req 109 — the Coordinator approves or rejects a pending exit-exam request with a note.
// Run from backend/:  node --test src/services/exitExamDecision.test.js
// Only the requests created here are deleted in `after`.
import 'dotenv/config';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ExitExamRequest } from '../models/index.js';
import { decideExitExamRequest, listExitExamRequests } from './exitExamService.js';
import { connectDb, disconnectDb } from '../controllers/swapRequestTestUtils.js';

const oid = () => new mongoose.Types.ObjectId();
const coordinator = { _id: oid(), role: E.ROLES.COORDINATOR, fullName: 'Test Coordinator', email: 'test.coordinator@guc.edu.eg' };
const ids = [];

const request = async (status = E.DECISION_STATUS.PENDING) => {
  const r = await ExitExamRequest.create({
    student: oid(),
    course: oid(),
    courseCode: 'TEST 109',
    justification: E.EXIT_EXAM_JUSTIFICATIONS.NOT_OFFERED,
    explanation: 'Req 109 test request.',
    decision: { status },
  });
  ids.push(r._id);
  return r;
};
const stored = (r) => ExitExamRequest.findById(r._id);

before(connectDb);
after(async () => {
  await ExitExamRequest.deleteMany({ _id: { $in: ids } });
  await disconnectDb();
});

test('109: rejecting stores the decision, the note, who decided and a history entry', async () => {
  const r = await request();
  const out = await decideExitExamRequest(coordinator, String(r._id), { decision: 'rejected', note: 'Place it in the next Winter term.' });
  assert.equal(out.decision.status, E.DECISION_STATUS.REJECTED);
  const s = await stored(r);
  assert.equal(s.decision.note, 'Place it in the next Winter term.');
  assert.equal(String(s.decision.decidedBy.user), String(coordinator._id));
  assert.ok(s.decision.decidedAt);
  assert.equal(s.history.at(-1).to, E.DECISION_STATUS.REJECTED);
});

test('109: a note and a valid decision are required, and the request stays pending', async () => {
  const r = await request();
  await assert.rejects(decideExitExamRequest(coordinator, String(r._id), { decision: 'rejected' }), (e) => e.status === 400);
  await assert.rejects(decideExitExamRequest(coordinator, String(r._id), { decision: 'rejected', note: '   ' }), (e) => e.status === 400);
  await assert.rejects(decideExitExamRequest(coordinator, String(r._id), { decision: 'maybe', note: 'x' }), (e) => e.status === 400);
  await assert.rejects(decideExitExamRequest(coordinator, String(r._id), { decision: 'pending', note: 'x' }), (e) => e.status === 400);
  assert.equal((await stored(r)).decision.status, E.DECISION_STATUS.PENDING);
});

test('109: a decided request cannot be decided again', async () => {
  const r = await request(E.DECISION_STATUS.APPROVED);
  await assert.rejects(decideExitExamRequest(coordinator, String(r._id), { decision: 'rejected', note: 'Changed my mind.' }), (e) => e.status === 409);
  assert.equal((await stored(r)).decision.status, E.DECISION_STATUS.APPROVED);
  const p = await request();
  await decideExitExamRequest(coordinator, String(p._id), { decision: 'rejected', note: 'No.' });
  await assert.rejects(decideExitExamRequest(coordinator, String(p._id), { decision: 'rejected', note: 'Again.' }), (e) => e.status === 409);
});

test('109: approving needs the student to still have the course as a remaining failed course', async () => {
  const r = await request(); // its student does not exist
  await assert.rejects(decideExitExamRequest(coordinator, String(r._id), { decision: 'approved', note: 'OK.' }), (e) => e.status === 409);
  assert.equal((await stored(r)).decision.status, E.DECISION_STATUS.PENDING);
});

test('109: a missing request is 404 and a malformed id is 400', async () => {
  await assert.rejects(decideExitExamRequest(coordinator, String(oid()), { decision: 'rejected', note: 'x' }), (e) => e.status === 404);
  await assert.rejects(decideExitExamRequest(coordinator, 'nope', { decision: 'rejected', note: 'x' }), (e) => e.status === 400);
});

test('109: the list can be filtered by status', async () => {
  const pending = await request();
  const approved = await request(E.DECISION_STATUS.APPROVED);
  const has = (list, r) => list.some((x) => String(x._id) === String(r._id));
  const onlyPending = await listExitExamRequests({ status: 'pending' });
  assert.ok(has(onlyPending, pending));
  assert.equal(has(onlyPending, approved), false);
  assert.ok(has(await listExitExamRequests({}), approved));
  await assert.rejects(listExitExamRequests({ status: 'nope' }), (e) => e.status === 400);
});
