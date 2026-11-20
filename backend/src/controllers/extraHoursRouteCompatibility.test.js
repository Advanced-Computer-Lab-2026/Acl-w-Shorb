// Package 17 request review and package 18 settlement must share a namespace safely.
// HTTP routes and authentication are real; database operations are mocked.
import { after, afterEach, before, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import app from '../app.js';
import * as E from '../constants/index.js';
import { ExtraHoursRequest, User } from '../models/index.js';

const studentId = new mongoose.Types.ObjectId();
const requestId = new mongoose.Types.ObjectId();
const advisorId = new mongoose.Types.ObjectId();
const pendingRequest = {
  _id: requestId, student: studentId,
  decision: { status: E.DECISION_STATUS.PENDING },
  history: [{ to: E.DECISION_STATUS.PENDING }],
};
let server;
let base;
let user;
const previousSecret = process.env.JWT_SECRET;

before(async () => {
  process.env.JWT_SECRET = 'extra-hours-route-compatibility-test-only';
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api/extra-hours-requests`;
});
beforeEach(() => {
  user = { _id: studentId, role: E.ROLES.STUDENT, studentType: E.STUDENT_TYPES.ADVISING, isActive: true, tokenVersion: 0 };
  mock.method(User, 'findById', () => ({ select: async () => user }));
});
afterEach(() => mock.restoreAll());
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

async function get(path) {
  const token = jwt.sign({ id: String(user._id), tokenVersion: 0 }, process.env.JWT_SECRET);
  const response = await fetch(`${base}${path}`, { headers: { cookie: `token=${token}` } });
  return { status: response.status, body: await response.json() };
}

test('package 17 keeps pending student request details and history at /:id', async () => {
  mock.method(ExtraHoursRequest, 'findOne', (filter) => {
    assert.deepEqual(filter, { _id: String(requestId), student: studentId });
    return { lean: async () => pendingRequest };
  });
  const result = await get(`/${requestId}`);
  assert.equal(result.status, 200);
  assert.equal(result.body._id, String(requestId));
  assert.equal(result.body.history[0].to, E.DECISION_STATUS.PENDING);
});

test('package 17 advisors and coordinators can still review request details', async () => {
  for (const role of [E.ROLES.ADVISOR, E.ROLES.COORDINATOR]) {
    user = { ...user, _id: advisorId, role, advising: { isMember: true } };
    const find = mock.method(ExtraHoursRequest, 'findOne', (filter) => {
      assert.deepEqual(filter, {
        _id: String(requestId),
        ...(role === E.ROLES.ADVISOR ? { 'requestedBy.user': advisorId } : {}),
      });
      return { lean: async () => pendingRequest };
    });
    assert.equal((await get(`/${requestId}`)).status, 200);
    find.mock.restore();
  }
});

test('package 17 list keeps its paginated response instead of the approved-only array', async () => {
  mock.method(ExtraHoursRequest, 'find', (filter) => {
    assert.deepEqual(filter, { student: studentId });
    const query = { sort: () => query, skip: () => query, limit: () => query, lean: async () => [pendingRequest] };
    return query;
  });
  mock.method(ExtraHoursRequest, 'countDocuments', async () => 1);
  const result = await get('');
  assert.equal(result.status, 200);
  assert.equal(result.body.total, 1);
  assert.equal(result.body.requests[0]._id, String(requestId));
});

test('package 18 approved list reaches its controller before the generic package 17 detail route', async () => {
  mock.method(ExtraHoursRequest, 'find', (filter) => {
    assert.deepEqual(filter, { student: studentId, 'decision.status': E.DECISION_STATUS.APPROVED });
    const query = { select: () => query, populate: () => query, sort: () => query, lean: async () => [] };
    return query;
  });
  const result = await get('/mine');
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, []);
});

test('package 18 approved detail keeps its own response shape at /mine/:id', async () => {
  mock.method(ExtraHoursRequest, 'findOne', (filter) => {
    assert.deepEqual(filter, { student: studentId, 'decision.status': E.DECISION_STATUS.APPROVED, _id: String(requestId) });
    const query = {
      select: () => query, populate: () => query,
      lean: async () => ({ ...pendingRequest, courses: [], totalCost: 1600, currency: 'EGP' }),
    };
    return query;
  });
  const result = await get(`/mine/${requestId}`);
  assert.equal(result.status, 200);
  assert.equal(result.body.id, String(requestId));
  assert.equal(result.body.totalCost, 1600);
  assert.equal(result.body.history, undefined);
});
