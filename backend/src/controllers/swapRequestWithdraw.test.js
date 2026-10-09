// Req 39 — PATCH /api/swap-requests/:id/withdraw.
// Run from the backend/ folder:  node --test src/controllers/swapRequestWithdraw.test.js
// Fixtures are created in `before` and deleted (only those) in `after`; collections are never wiped.
// Shared helpers (connect, HTTP, fixture builders) live in swapRequestTestUtils.js — test-only.
import 'dotenv/config';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

import app from '../app.js';
import * as E from '../constants/index.js';
import { SwapRequest } from '../models/index.js';
import {
  RUN, api, tokenFor, inHours, connectDb, disconnectDb, cleanupFixtures,
  startTestServer, stopTestServer,
  ensureCurrentTerm, makeGroup, makeStudent, makeStaff, makeSchedule, makeRequest,
} from './swapRequestTestUtils.js';

// Disjoint from the random signatures built by swapRequestController.test.js, and
// all schedules below are DRAFT — parallel runs can never look eligible to it.
const SIG = 'WXW 801|WXW 802';

const fx = {};

async function requestFor(student, schedule, group, over = {}) {
  return makeRequest({
    term: fx.T1._id,
    requester: student._id,
    requesterStudentId: student.studentId,
    requesterSchedule: schedule._id,
    currentGroup: group._id,
    desiredGroups: [fx.gA._id],
    courseSignature: SIG,
    expiresAt: inHours(24),
    ...over,
  });
}

before(async () => {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is not set — run these tests from the backend/ folder with a backend/.env.');
  }
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not set (see backend/.env.example).');
  await connectDb();

  fx.T1 = await ensureCurrentTerm();
  // i ranges 101+ keep groupNumbers disjoint from swapRequestController.test.js (i = 1..8).
  fx.gA = await makeGroup(fx.T1, 101);
  fx.gB = await makeGroup(fx.T1, 102);

  // One student per scenario: the one-open-per-student index allows only one OPEN
  // request per (student, term), and tests 2 covers three decided statuses.
  fx.s1 = await makeStudent(1); // withdraws its own open request (tests 1, 6, 7)
  fx.s2 = await makeStudent(2); // owner of the request s1 may NOT touch (test 3)
  fx.s3 = await makeStudent(3); // completed request (test 2)
  fx.s4 = await makeStudent(4); // already withdrawn request (test 2)
  fx.s5 = await makeStudent(5); // stale open request -> expired (test 2)
  fx.s6 = await makeStudent(6, { studentType: E.STUDENT_TYPES.ADVISING });
  fx.advisor = await makeStaff({
    name: `Swap Advisor ${RUN}`,
    email: `swapadv${RUN}@guc.edu.eg`,
    role: E.ROLES.ADVISOR,
  });

  fx.sc1 = await makeSchedule(fx.s1, fx.T1, { state: E.SCHEDULE_STATES.DRAFT, standardGroup: fx.gA });
  fx.sc2 = await makeSchedule(fx.s2, fx.T1, { state: E.SCHEDULE_STATES.DRAFT, standardGroup: fx.gB });
  fx.sc3 = await makeSchedule(fx.s3, fx.T1, { state: E.SCHEDULE_STATES.DRAFT, standardGroup: fx.gA });
  fx.sc4 = await makeSchedule(fx.s4, fx.T1, { state: E.SCHEDULE_STATES.DRAFT, standardGroup: fx.gB });
  fx.sc5 = await makeSchedule(fx.s5, fx.T1, { state: E.SCHEDULE_STATES.DRAFT, standardGroup: fx.gA });

  fx.reqOpen = await requestFor(fx.s1, fx.sc1, fx.gA);
  fx.reqOther = await requestFor(fx.s2, fx.sc2, fx.gB);
  fx.reqCompleted = await requestFor(fx.s3, fx.sc3, fx.gA, {
    status: E.SWAP_STATUS.COMPLETED, completedAt: inHours(-1),
  });
  fx.reqWithdrawn = await requestFor(fx.s4, fx.sc4, fx.gB, {
    status: E.SWAP_STATUS.WITHDRAWN, withdrawnAt: inHours(-1),
  });
  fx.reqExpired = await requestFor(fx.s5, fx.sc5, fx.gA, { expiresAt: inHours(-1) });

  await startTestServer(app);
});

after(async () => {
  await cleanupFixtures();
  await stopTestServer();
  await disconnectDb();
});

test('39: withdraw own open request -> 200 with the summary, persisted withdrawnAt', async () => {
  const { status, body, raw } = await api(`/swap-requests/${fx.reqOpen._id}/withdraw`, {
    token: tokenFor(fx.s1),
    method: 'PATCH',
  });
  assert.equal(status, 200);
  assert.equal(String(body.requestId), String(fx.reqOpen._id));
  assert.equal(body.status, E.SWAP_STATUS.WITHDRAWN);
  assert.equal(body.role, 'submitter');
  assert.equal(String(body.currentGroup._id), String(fx.gA._id));

  // No identity fields in the summary (own or anyone else's).
  assert.ok(!raw.includes('requester'), 'a requester* field name leaked');
  assert.ok(!raw.includes('studentId'), 'a studentId field name leaked');

  const persisted = await SwapRequest.findById(fx.reqOpen._id);
  assert.equal(persisted.status, E.SWAP_STATUS.WITHDRAWN);
  assert.ok(persisted.withdrawnAt instanceof Date);
});

test('39: completed, withdrawn and expired requests are rejected with 409', async () => {
  const completed = await api(`/swap-requests/${fx.reqCompleted._id}/withdraw`, {
    token: tokenFor(fx.s3), method: 'PATCH',
  });
  assert.equal(completed.status, 409);
  assert.match(completed.body.message, /completed/i);

  const withdrawn = await api(`/swap-requests/${fx.reqWithdrawn._id}/withdraw`, {
    token: tokenFor(fx.s4), method: 'PATCH',
  });
  assert.equal(withdrawn.status, 409);
  assert.match(withdrawn.body.message, /withdrawn/i);

  const expired = await api(`/swap-requests/${fx.reqExpired._id}/withdraw`, {
    token: tokenFor(fx.s5), method: 'PATCH',
  });
  assert.equal(expired.status, 409);
  assert.match(expired.body.message, /expired/i);

  // Lazy expiry ran first: the stale open request is now persisted as expired.
  const persisted = await SwapRequest.findById(fx.reqExpired._id);
  assert.equal(persisted.status, E.SWAP_STATUS.EXPIRED);
  assert.ok(persisted.expiredAt instanceof Date);
});

test("39: someone else's request -> 404 and it stays open", async () => {
  const { status, body } = await api(`/swap-requests/${fx.reqOther._id}/withdraw`, {
    token: tokenFor(fx.s1),
    method: 'PATCH',
  });
  assert.equal(status, 404);
  assert.equal(body.message, 'Swap request not found.');

  const untouched = await SwapRequest.findById(fx.reqOther._id);
  assert.equal(untouched.status, E.SWAP_STATUS.OPEN);
  assert.ok(!untouched.withdrawnAt);
});

test('39: invalid id -> 400', async () => {
  const { status, body } = await api('/swap-requests/not-a-valid-id/withdraw', {
    token: tokenFor(fx.s1),
    method: 'PATCH',
  });
  assert.equal(status, 400);
  assert.ok(body.message);
});

test('guards: advising student and staff advisor get 403', async () => {
  const advising = await api(`/swap-requests/${fx.reqOpen._id}/withdraw`, {
    token: tokenFor(fx.s6),
    method: 'PATCH',
  });
  assert.equal(advising.status, 403);
  assert.ok(advising.body.message);

  const advisor = await api(`/swap-requests/${fx.reqOpen._id}/withdraw`, {
    token: tokenFor(fx.advisor),
    method: 'PATCH',
  });
  assert.equal(advisor.status, 403);
  assert.ok(advisor.body.message);
});

test('39: withdrawing twice -> the second attempt is 409', async () => {
  const again = await api(`/swap-requests/${fx.reqOpen._id}/withdraw`, {
    token: tokenFor(fx.s1),
    method: 'PATCH',
  });
  assert.equal(again.status, 409);
  assert.match(again.body.message, /withdrawn/i);
});

test('39: after withdrawal the student can have a new open request', async () => {
  // Creating a second OPEN request only succeeds if the first really left `open`.
  const replacement = await requestFor(fx.s1, fx.sc1, fx.gA);
  assert.equal(String(replacement.requester), String(fx.s1._id));

  const open = await api('/swap-requests/mine?status=open', { token: tokenFor(fx.s1) });
  assert.equal(open.status, 200);
  assert.equal(open.body.length, 1);
  assert.equal(String(open.body[0].requestId), String(replacement._id));
});
