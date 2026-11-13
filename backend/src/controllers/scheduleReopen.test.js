// Req 82 — PATCH /api/schedule/:scheduleId/reopen.
import 'dotenv/config';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

import app from '../app.js';
import * as E from '../constants/index.js';
import { Schedule, ScheduleActivity, Student } from '../models/index.js';
import {
  RUN, api, tokenFor, connectDb, disconnectDb, cleanupFixtures,
  startTestServer, stopTestServer, makeStudent, makeStaff, ensureCurrentTerm, makeSchedule,
} from './swapRequestTestUtils.js';

let advisor;
let coordinator;
let administrator;
let term;
let sequence = 600;

before(async () => {
  await connectDb();
  await startTestServer(app);
  advisor = await makeStaff({ name: `Reopen Advisor ${RUN}`, email: `reopen-advisor-${RUN}@guc.edu.eg`, role: E.ROLES.ADVISOR });
  coordinator = await makeStaff({ name: `Reopen Coordinator ${RUN}`, email: `reopen-coordinator-${RUN}@guc.edu.eg`, role: E.ROLES.COORDINATOR });
  administrator = await makeStaff({ name: `Reopen Admin ${RUN}`, email: `reopen-admin-${RUN}@guc.edu.eg`, role: E.ROLES.ADMINISTRATOR });
  term = await ensureCurrentTerm();
});

after(async () => {
  await cleanupFixtures();
  await stopTestServer();
  await disconnectDb();
});

async function processedAdvisingSchedule() {
  sequence += 1;
  const student = await makeStudent(sequence, { studentType: E.STUDENT_TYPES.ADVISING });
  const schedule = await makeSchedule(student, term, {
    kind: E.SCHEDULE_KINDS.ADVISING,
    state: E.SCHEDULE_STATES.PROCESSED,
    items: [],
  });
  await Schedule.updateOne({ _id: schedule._id }, {
    $set: {
      processedAt: new Date(),
      validation: { checkedAt: new Date(), isComplete: true, issues: [] },
    },
  });
  return { student, schedule };
}

const reopen = (schedule, actor, reason) => api(`/schedule/${schedule._id}/reopen`, {
  token: tokenFor(actor), method: 'PATCH', json: { reason },
});

test('Advisor reopens a processed advising schedule with a required reason', async () => {
  const { student, schedule } = await processedAdvisingSchedule();
  const response = await reopen(schedule, advisor, '  The tutorial assignment needs correction.  ');

  assert.equal(response.status, 200, response.raw);
  assert.equal(response.body.schedule.state, E.SCHEDULE_STATES.DRAFT);
  assert.equal(response.body.schedule.revision, 2);

  const updated = await Schedule.findById(schedule._id).lean();
  assert.equal(updated.state, E.SCHEDULE_STATES.DRAFT);
  assert.equal(updated.validation.isComplete, false);
  assert.equal(updated.validation.checkedAt, undefined);
  assert.equal(updated.lastReopenReason, 'The tutorial assignment needs correction.');
  assert.equal(String(updated.lastReopenedBy.user), String(advisor._id));

  const activity = await ScheduleActivity.findOne({ schedule: schedule._id, action: E.SCHEDULE_ACTIVITY_ACTIONS.REOPENED }).lean();
  assert.equal(activity.reason, 'The tutorial assignment needs correction.');
  assert.equal(activity.scheduleRevision, 2);
  assert.equal(String(activity.actor.user), String(advisor._id));

  const refreshedStudent = await Student.findById(student._id).lean();
  assert.equal(refreshedStudent.workflow.status, E.WORKFLOW_STATUS.REOPENED);
  assert.equal(refreshedStudent.workflow.blockingStep, E.BLOCKING_STEPS.BUILD_DRAFT);

  const studentView = await api('/schedule', { token: tokenFor(student) });
  assert.equal(studentView.status, 404, 'the reopened draft must be hidden from the student');
});

test('Coordinator can reopen a processed advising schedule', async () => {
  const { schedule } = await processedAdvisingSchedule();
  const response = await reopen(schedule, coordinator, 'Coordinator review is required.');
  assert.equal(response.status, 200, response.raw);
});

test('a reopening reason is required', async () => {
  const { schedule } = await processedAdvisingSchedule();
  const response = await reopen(schedule, advisor, '   ');
  assert.equal(response.status, 400, response.raw);
  assert.equal((await Schedule.findById(schedule._id).lean()).state, E.SCHEDULE_STATES.PROCESSED);
});

test('only a processed schedule can be reopened', async () => {
  sequence += 1;
  const student = await makeStudent(sequence, { studentType: E.STUDENT_TYPES.ADVISING });
  const schedule = await makeSchedule(student, term, {
    kind: E.SCHEDULE_KINDS.ADVISING, state: E.SCHEDULE_STATES.DRAFT, items: [],
  });
  const response = await reopen(schedule, advisor, 'Try to reopen a draft.');
  assert.equal(response.status, 409, response.raw);
});

test('standard schedules cannot be reopened', async () => {
  sequence += 1;
  const student = await makeStudent(sequence);
  const schedule = await makeSchedule(student, term, {
    kind: E.SCHEDULE_KINDS.STANDARD, state: E.SCHEDULE_STATES.PROCESSED, items: [],
  });
  const response = await reopen(schedule, advisor, 'This is not an advising schedule.');
  assert.equal(response.status, 409, response.raw);
});

test('Administrators and unauthenticated users cannot reopen schedules', async () => {
  const { schedule } = await processedAdvisingSchedule();
  assert.equal((await reopen(schedule, administrator, 'Admin attempt.')).status, 403);
  assert.equal((await api(`/schedule/${schedule._id}/reopen`, {
    method: 'PATCH', json: { reason: 'Anonymous attempt.' },
  })).status, 401);
});
