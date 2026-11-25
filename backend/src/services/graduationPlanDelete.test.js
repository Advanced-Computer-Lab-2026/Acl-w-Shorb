// Req 105 — only my own draft plans can be deleted.
// Run from backend/:  node --test src/services/graduationPlanDelete.test.js
// Only the plans created here are deleted in `after`.
import 'dotenv/config';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { ExitExamRequest, GraduationPlan } from '../models/index.js';
import { deleteGraduationPlan } from './graduationPlanService.js';
import { connectDb, disconnectDb } from '../controllers/swapRequestTestUtils.js';

const oid = () => new mongoose.Types.ObjectId();
const advisor = { _id: oid(), role: E.ROLES.ADVISOR, fullName: 'Test Advisor', email: 'test.advisor@guc.edu.eg', advising: { isMember: true } };
const other = { _id: oid(), role: E.ROLES.ADVISOR, fullName: 'Other Advisor', email: 'other.advisor@guc.edu.eg' };
const ids = [];

const plan = async (createdBy, status) => {
  const p = await GraduationPlan.create({
    student: oid(), createdBy: { user: createdBy._id, role: E.ROLES.ADVISOR }, status,
  });
  ids.push(p._id);
  return p;
};
const exists = (p) => GraduationPlan.exists({ _id: p._id });

before(connectDb);
after(async () => {
  await GraduationPlan.deleteMany({ _id: { $in: ids } });
  await disconnectDb();
});

test('105: I can delete my own draft plan', async () => {
  const p = await plan(advisor, E.GRADUATION_PLAN_STATUS.DRAFT);
  await deleteGraduationPlan(advisor, String(p._id));
  assert.equal(await exists(p), null);
});

test('105: a submitted plan cannot be deleted and stays in the database', async () => {
  const p = await plan(advisor, E.GRADUATION_PLAN_STATUS.SUBMITTED);
  await assert.rejects(deleteGraduationPlan(advisor, String(p._id)), (e) => e.status === 409 && /submitted/.test(e.message));
  assert.ok(await exists(p));
});

test('105: an accepted plan cannot be deleted either', async () => {
  const p = await plan(advisor, E.GRADUATION_PLAN_STATUS.ACCEPTED);
  await assert.rejects(deleteGraduationPlan(advisor, String(p._id)), (e) => e.status === 409);
  assert.ok(await exists(p));
});

test('105: another advisor gets 404 and the draft stays', async () => {
  const p = await plan(advisor, E.GRADUATION_PLAN_STATUS.DRAFT);
  await assert.rejects(deleteGraduationPlan(other, String(p._id)), (e) => e.status === 404);
  assert.ok(await exists(p));
});

test('105: a missing plan is 404 and a malformed id is 400', async () => {
  await assert.rejects(deleteGraduationPlan(advisor, String(oid())), (e) => e.status === 404);
  await assert.rejects(deleteGraduationPlan(advisor, 'nope'), (e) => e.status === 400);
});

test('105: an exit-exam request linked to the deleted plan no longer points to it', async () => {
  const p = await plan(advisor, E.GRADUATION_PLAN_STATUS.DRAFT);
  const exit = await ExitExamRequest.create({
    student: p.student,
    course: oid(),
    courseCode: 'TEST 105',
    graduationPlan: p._id,
    justification: Object.values(E.EXIT_EXAM_JUSTIFICATIONS)[0],
    explanation: 'Req 105 test',
  });
  try {
    await deleteGraduationPlan(advisor, String(p._id));
    assert.equal((await ExitExamRequest.findById(exit._id)).graduationPlan, null);
  } finally {
    await ExitExamRequest.deleteOne({ _id: exit._id });
  }
});

test('105: deleting twice: the second attempt is 404', async () => {
  const p = await plan(advisor, E.GRADUATION_PLAN_STATUS.DRAFT);
  await deleteGraduationPlan(advisor, String(p._id));
  await assert.rejects(deleteGraduationPlan(advisor, String(p._id)), (e) => e.status === 404);
});
