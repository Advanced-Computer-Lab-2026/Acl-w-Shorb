// Run from backend/: node --test src/services/advisingScheduleDraftService.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import {
  AcademicTerm, Schedule, ScheduleActivity, Setting, Student,
} from '../models/index.js';
import { WorkflowService } from './workflowService.js';
import { createOrResumeAdvisingDraft } from './advisingScheduleDraftService.js';

const STUDENT_ID = new mongoose.Types.ObjectId();
const TERM_ID = new mongoose.Types.ObjectId();
const STAFF_ID = new mongoose.Types.ObjectId();
const SCHEDULE_ID = new mongoose.Types.ObjectId();
const ACTOR = { _id: STAFF_ID, fullName: 'Advisor Example', email: 'advisor@guc.edu.eg', role: E.ROLES.ADVISOR, advising: { isMember: true } };

function query(result) {
  return {
    session() { return this; },
    sort() { return this; },
    select() { return this; },
    lean: async () => result,
    then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); },
  };
}

function setup(t, {
  studentType = E.STUDENT_TYPES.ADVISING, draft = null, finalizedSchedule = null, currentSemester = 5, gpa = 2.4,
} = {}) {
  const student = {
    _id: STUDENT_ID,
    studentId: '64-12345',
    fullName: 'Student Example',
    studentType,
    currentSemester,
    gpa,
    enrollmentStatus: E.ENROLLMENT_STATUS.ACTIVE,
    workflow: { term: TERM_ID },
  };
  const term = {
    _id: TERM_ID,
    name: 'Winter 2026/2027',
    termStart: new Date('2026-09-01'),
    termEnd: new Date('2027-02-01'),
    advisingDeadline: new Date('2027-01-15'),
    timezone: 'Africa/Cairo',
  };
  const session = {
    async withTransaction(callback) { await callback(); },
    async endSession() {},
  };
  const createdSchedule = {
    _id: SCHEDULE_ID,
    student: STUDENT_ID,
    term: TERM_ID,
    kind: E.SCHEDULE_KINDS.ADVISING,
    state: E.SCHEDULE_STATES.DRAFT,
    revision: 1,
  };

  t.mock.method(mongoose, 'startSession', async () => session);
  t.mock.method(Student, 'findById', () => query(student));
  t.mock.method(AcademicTerm, 'findById', () => query(term));
  t.mock.method(Schedule, 'findOne', () => query(draft));
  t.mock.method(Schedule, 'exists', () => query(finalizedSchedule));
  t.mock.method(Schedule, 'create', async () => [createdSchedule]);
  t.mock.method(Setting, 'find', () => query([])); // DEFAULT_SETTINGS apply
  t.mock.method(ScheduleActivity, 'create', async () => []);
  t.mock.method(WorkflowService, 'recomputeForTerm', async () => 1);
  return { student, term, createdSchedule };
}

test('creates and records one open draft for an actively enrolled advising student', async (t) => {
  const { createdSchedule } = setup(t);

  const result = await createOrResumeAdvisingDraft(String(STUDENT_ID), ACTOR);

  assert.equal(result.created, true);
  assert.equal(result.schedule._id, SCHEDULE_ID);
  assert.equal(result.schedule.state, E.SCHEDULE_STATES.DRAFT);
  assert.equal(Schedule.create.mock.calls.length, 1);
  assert.equal(ScheduleActivity.create.mock.calls.length, 1);
  assert.equal(WorkflowService.recomputeForTerm.mock.calls.length, 1);
  assert.equal(createdSchedule.state, E.SCHEDULE_STATES.DRAFT);
});

test('Req 59: the new draft stores the system-calculated allowance (probation rounded up)', async (t) => {
  setup(t, { currentSemester: 5, gpa: 2.4 });
  await createOrResumeAdvisingDraft(String(STUDENT_ID), ACTOR);
  assert.equal(Schedule.create.mock.calls[0].arguments[0][0].credit.standardAllowance, 30);
  t.mock.restoreAll();
  setup(t, { currentSemester: 5, gpa: 3.9 });
  await createOrResumeAdvisingDraft(String(STUDENT_ID), ACTOR);
  assert.equal(Schedule.create.mock.calls[0].arguments[0][0].credit.standardAllowance, 23, '30 - 25% = 22.5 -> 23');
});

test('removed Advisors cannot create or resume drafts', async (t) => {
  setup(t);
  await assert.rejects(createOrResumeAdvisingDraft(String(STUDENT_ID), {
    ...ACTOR, advising: { isMember: false },
  }), (error) => error.status === 403);
  assert.equal(Schedule.create.mock.callCount(), 0);
  assert.equal(Student.findById.mock.callCount(), 0);
});

test('Coordinators can create drafts without Advisor membership', async (t) => {
  setup(t);
  const result = await createOrResumeAdvisingDraft(String(STUDENT_ID), { ...ACTOR, role: E.ROLES.COORDINATOR, advising: undefined });
  assert.equal(result.created, true);
});

test('returns the existing draft rather than creating a duplicate', async (t) => {
  const draft = {
    _id: SCHEDULE_ID,
    student: STUDENT_ID,
    term: TERM_ID,
    kind: E.SCHEDULE_KINDS.ADVISING,
    state: E.SCHEDULE_STATES.DRAFT,
    revision: 1,
  };
  setup(t, { draft });

  const result = await createOrResumeAdvisingDraft(String(STUDENT_ID), ACTOR);

  assert.equal(result.created, false);
  assert.equal(result.schedule._id, SCHEDULE_ID);
  assert.equal(Schedule.create.mock.calls.length, 0);
});

test('rejects schedule creation for a normal student', async (t) => {
  setup(t, { studentType: E.STUDENT_TYPES.NORMAL });

  await assert.rejects(
    createOrResumeAdvisingDraft(String(STUDENT_ID), ACTOR),
    (error) => error.status === 403,
  );
  assert.equal(Schedule.create.mock.calls.length, 0);
});

test('rejects a new draft after the advising deadline', async (t) => {
  const { term } = setup(t);
  term.advisingDeadline = new Date('2000-01-01');

  await assert.rejects(
    createOrResumeAdvisingDraft(String(STUDENT_ID), ACTOR),
    (error) => error.status === 403,
  );
  assert.equal(Schedule.create.mock.calls.length, 0);
});

test('requires an explicit reopen before creating a draft alongside a finalized schedule', async (t) => {
  setup(t, { finalizedSchedule: { _id: SCHEDULE_ID } });

  await assert.rejects(
    createOrResumeAdvisingDraft(String(STUDENT_ID), ACTOR),
    (error) => error.status === 409,
  );
  assert.equal(Schedule.create.mock.calls.length, 0);
});
