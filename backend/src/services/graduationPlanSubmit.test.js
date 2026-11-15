// Req 107 — only my own draft can be submitted, and a refused submit changes nothing.
// Run from backend/:  node --test src/services/graduationPlanSubmit.test.js
// The completeness rules are covered by the 103 validator tests; these cover the guards.
// Only the plans created here are deleted in `after`.
import 'dotenv/config';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import * as E from '../constants/index.js';
import { GraduationPlan } from '../models/index.js';
import { submitGraduationPlan } from './graduationPlanService.js';
import { connectDb, disconnectDb } from '../controllers/swapRequestTestUtils.js';

const oid = () => new mongoose.Types.ObjectId();
const advisor = { _id: oid(), role: E.ROLES.ADVISOR, fullName: 'Test Advisor', email: 'test.advisor@guc.edu.eg' };
const other = { _id: oid(), role: E.ROLES.ADVISOR, fullName: 'Other Advisor', email: 'other.advisor@guc.edu.eg' };
const ids = [];

const plan = async (createdBy, status) => {
  const p = await GraduationPlan.create({
    student: oid(), createdBy: { user: createdBy._id, role: E.ROLES.ADVISOR }, status,
  });
  ids.push(p._id);
  return p;
};

before(connectDb);
after(async () => {
  await GraduationPlan.deleteMany({ _id: { $in: ids } });
  await disconnectDb();
});

test('107: an already submitted plan cannot be submitted again', async () => {
  const p = await plan(advisor, E.GRADUATION_PLAN_STATUS.SUBMITTED);
  await assert.rejects(submitGraduationPlan(advisor, String(p._id)), (e) => e.status === 409 && /submitted/.test(e.message));
});

test('107: an accepted plan cannot be submitted', async () => {
  const p = await plan(advisor, E.GRADUATION_PLAN_STATUS.ACCEPTED);
  await assert.rejects(submitGraduationPlan(advisor, String(p._id)), (e) => e.status === 409);
});

test('107: another advisor gets 404 and the draft stays a draft', async () => {
  const p = await plan(advisor, E.GRADUATION_PLAN_STATUS.DRAFT);
  await assert.rejects(submitGraduationPlan(other, String(p._id)), (e) => e.status === 404);
  assert.equal((await GraduationPlan.findById(p._id)).status, E.GRADUATION_PLAN_STATUS.DRAFT);
});

test('107: a missing plan is 404 and a malformed id is 400', async () => {
  await assert.rejects(submitGraduationPlan(advisor, String(oid())), (e) => e.status === 404);
  await assert.rejects(submitGraduationPlan(advisor, 'nope'), (e) => e.status === 400);
});

test('107: a refused submit leaves the draft unchanged', async () => {
  const p = await plan(advisor, E.GRADUATION_PLAN_STATUS.DRAFT); // its student does not exist
  await assert.rejects(submitGraduationPlan(advisor, String(p._id)), (e) => e.status === 404);
  const stored = await GraduationPlan.findById(p._id);
  assert.equal(stored.status, E.GRADUATION_PLAN_STATUS.DRAFT);
  assert.equal(stored.submittedAt, undefined);
});
