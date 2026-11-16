// Req 123 — GET /api/schedule-activity and /api/schedule-activity/:studentId.
import 'dotenv/config';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

import app from '../app.js';
import * as E from '../constants/index.js';
import { ScheduleActivity } from '../models/index.js';
import {
  api, tokenFor, connectDb, disconnectDb, cleanupFixtures,
  startTestServer, stopTestServer, ensureCurrentTerm, makeSchedule, makeStaff, makeStudent, RUN,
} from './swapRequestTestUtils.js';

let term;
let coordinator;
let normalStudent;
let advisingStudent;
let advisingSchedule;
let normalSchedule;
let sequence = 900;

before(async () => {
  await connectDb();
  await startTestServer(app);
  term = await ensureCurrentTerm();
  coordinator = await makeStaff({
    name: `History Coordinator ${RUN}`,
    email: `history-coordinator-${RUN}@guc.edu.eg`,
    role: E.ROLES.COORDINATOR,
  });
  normalStudent = await makeStudent(sequence += 1);
  advisingStudent = await makeStudent(sequence += 1, { studentType: E.STUDENT_TYPES.ADVISING });
  normalSchedule = await makeSchedule(normalStudent, term);
  advisingSchedule = await makeSchedule(advisingStudent, term, { kind: E.SCHEDULE_KINDS.ADVISING });

  await ScheduleActivity.create([
    {
      student: advisingStudent._id,
      studentId: advisingStudent.studentId,
      schedule: advisingSchedule._id,
      term: term._id,
      scheduleRevision: 1,
      action: E.SCHEDULE_ACTIVITY_ACTIONS.PROCESSED,
      actor: { fullName: coordinator.fullName, email: coordinator.email, role: coordinator.role, user: coordinator._id },
      at: new Date('2026-01-02T10:00:00.000Z'),
    },
    {
      student: advisingStudent._id,
      studentId: advisingStudent.studentId,
      schedule: advisingSchedule._id,
      term: term._id,
      scheduleRevision: 2,
      action: E.SCHEDULE_ACTIVITY_ACTIONS.REOPENED,
      actor: { fullName: coordinator.fullName, email: coordinator.email, role: coordinator.role, user: coordinator._id },
      reason: 'Correct the tutorial assignment.',
      at: new Date('2026-01-03T10:00:00.000Z'),
    },
    {
      student: advisingStudent._id,
      studentId: advisingStudent.studentId,
      schedule: advisingSchedule._id,
      term: term._id,
      scheduleRevision: 2,
      action: E.SCHEDULE_ACTIVITY_ACTIONS.CREATED,
      actor: { fullName: coordinator.fullName, email: coordinator.email, role: coordinator.role, user: coordinator._id },
      at: new Date('2026-01-01T10:00:00.000Z'),
    },
    {
      student: normalStudent._id,
      studentId: normalStudent.studentId,
      schedule: normalSchedule._id,
      term: term._id,
      scheduleRevision: 1,
      action: E.SCHEDULE_ACTIVITY_ACTIONS.PROCESSED,
      actor: { fullName: coordinator.fullName, email: coordinator.email, role: coordinator.role, user: coordinator._id },
      at: new Date('2026-01-04T10:00:00.000Z'),
    },
  ]);
});

after(async () => {
  await ScheduleActivity.deleteMany({ schedule: { $in: [advisingSchedule?._id, normalSchedule?._id].filter(Boolean) } })
    .setOptions({ allowMutation: true });
  await cleanupFixtures();
  await stopTestServer();
  await disconnectDb();
});

test('Req 123 returns processing and reopening history for one advising student', async () => {
  const response = await api(`/schedule-activity/${advisingStudent._id}`, {
    token: tokenFor(coordinator),
  });

  assert.equal(response.status, 200, response.raw);
  assert.deepEqual(response.body.activities.map((activity) => activity.action), ['reopened', 'processed']);
  assert.deepEqual(response.body.activities[0], {
    id: response.body.activities[0].id,
    studentId: advisingStudent.studentId,
    action: 'reopened',
    scheduleVersion: 2,
    staff: {
      fullName: coordinator.fullName,
      email: coordinator.email,
      role: coordinator.role,
    },
    occurredAt: '2026-01-03T10:00:00.000Z',
    reopeningReason: 'Correct the tutorial assignment.',
  });
});

test('Req 123 global history includes only advising students', async () => {
  const response = await api('/schedule-activity', { token: tokenFor(coordinator) });

  assert.equal(response.status, 200, response.raw);
  assert.ok(response.body.activities.length >= 2);
  assert.equal(
    response.body.activities.filter((activity) => activity.studentId === advisingStudent.studentId).length,
    2,
  );
  assert.ok(!response.body.activities.some((activity) => activity.studentId === normalStudent.studentId));
});

test('Req 123 restricts history to Coordinators and Administrators', async () => {
  const response = await api('/schedule-activity', { token: tokenFor(advisingStudent) });
  assert.equal(response.status, 403, response.raw);
});

test('Req 123 rejects a normal student history request', async () => {
  const response = await api(`/schedule-activity/${normalStudent._id}`, { token: tokenFor(coordinator) });
  assert.equal(response.status, 409, response.raw);
});

test('Req 124 filters history by action and inclusive date range', async () => {
  const response = await api(`/schedule-activity/${advisingStudent._id}?action=reopened&from=2026-01-03&to=2026-01-03`, {
    token: tokenFor(coordinator),
  });

  assert.equal(response.status, 200, response.raw);
  assert.equal(response.body.activities.length, 1);
  assert.equal(response.body.activities[0].action, E.SCHEDULE_ACTIVITY_ACTIONS.REOPENED);
});

test('Req 124 rejects invalid filters', async () => {
  const invalidAction = await api('/schedule-activity?action=created', { token: tokenFor(coordinator) });
  const invalidRange = await api('/schedule-activity?from=2026-02-01&to=2026-01-01', { token: tokenFor(coordinator) });

  assert.equal(invalidAction.status, 400, invalidAction.raw);
  assert.equal(invalidRange.status, 400, invalidRange.raw);
});

test('Req 125 searches by student ID or staff identity', async () => {
  const byStudent = await api(`/schedule-activity?search=${encodeURIComponent(advisingStudent.studentId)}`, {
    token: tokenFor(coordinator),
  });
  const byStaff = await api(`/schedule-activity?search=${encodeURIComponent(coordinator.email)}`, {
    token: tokenFor(coordinator),
  });

  assert.equal(byStudent.status, 200, byStudent.raw);
  assert.equal(byStaff.status, 200, byStaff.raw);
  assert.ok(byStudent.body.activities.some((activity) => activity.studentId === advisingStudent.studentId));
  assert.ok(byStaff.body.activities.some((activity) => activity.staff.email === coordinator.email));
});

test('Req 125 rejects an excessively long search', async () => {
  const response = await api(`/schedule-activity?search=${'x'.repeat(101)}`, { token: tokenFor(coordinator) });
  assert.equal(response.status, 400, response.raw);
});

test('Req 126 exports the filtered history as CSV', async () => {
  const response = await api(`/schedule-activity/export?action=reopened&search=${encodeURIComponent(advisingStudent.studentId)}`, {
    token: tokenFor(coordinator),
  });

  assert.equal(response.status, 200, response.raw);
  assert.match(response.raw, /"Student ID","Action","Schedule Version"/);
  assert.match(response.raw, new RegExp(advisingStudent.studentId));
  assert.match(response.raw, /Correct the tutorial assignment\./);
  assert.equal(response.raw.split('\r\n').length, 2);
});
